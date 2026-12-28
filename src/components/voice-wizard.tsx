import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, Pencil, Plus, RotateCcw, SkipForward, Undo2, X } from "lucide-react";
import { BigButton, ErrorBox } from "@/components/big-ui";
import { ListenButton } from "@/components/listen-button";
import { isSpeechSupported, speak, stopSpeaking, useSpeech } from "@/lib/use-speech";
import { useWizardOpen } from "@/lib/voice-here";
import { setPendingSpeech, takePendingSpeech } from "@/lib/voice-pending";
import { normalize } from "@/lib/voice-parser";
import { parseCommand } from "@/lib/voice-tools";
import {
  isOptional,
  mentioned,
  parseFor,
  reviewSpeech,
  showValue,
  type Values,
  type WizardStep,
  type WizardValue,
} from "@/lib/voice-review";

export type { WizardStep, WizardValue, Values } from "@/lib/voice-review";

/**
 * ASSISTENTE POR VOZ (Premissa nº 2 do Cuidar+).
 * A pessoa fala tudo de uma vez → o app preenche → pergunta SÓ o obrigatório que faltou →
 * mostra e fala UM resumo → a pessoa diz "sim" (salva), corrige falando, ou cancela.
 * Tudo também funciona tocando. Custo zero: só a voz do próprio celular.
 */

type Phase = "open" | "ask" | "review";
/** Opções à vista; o resto abre com um toque (dá para falar qualquer uma). */
const FIRST = 12;

export function VoiceWizard({
  title,
  example,
  steps,
  extract,
  onHear,
  onValue,
  onFinish,
  onClose,
}: {
  title: string;
  /** Frase de exemplo, falada quando a pessoa ainda não disse nada. */
  example?: string;
  steps: WizardStep[];
  /** Tira de uma frase todos os campos que ela trouxer. */
  extract?: (text: string) => Values;
  /** Frase que muda o rumo: `end` fala e fecha; `warn` avisa e continua. */
  onHear?: (text: string) => { end?: string; warn?: string } | undefined;
  onValue: (id: string, v: WizardValue) => void;
  /** Salva. Devolve a frase de erro quando não deu certo. */
  onFinish: () => string | void | Promise<string | void>;
  onClose: () => void;
}) {
  useWizardOpen();
  const navigate = useNavigate();
  const [values, setValues] = useState<Values>(() =>
    Object.fromEntries(
      steps.flatMap((s) =>
        s.initial === undefined || s.initial === "" ? [] : [[s.id, s.initial]],
      ),
    ),
  );
  const [phase, setPhase] = useState<Phase>("open");
  const [askId, setAskId] = useState<string | null>(null);
  const [heard, setHeard] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [guessed, setGuessed] = useState<string[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [allOptions, setAllOptions] = useState(false);
  const [saving, setSaving] = useState(false);
  const [typed, setTyped] = useState("");

  // Tudo o que as respostas de voz precisam ler fica aqui, sempre atualizado.
  const now = useRef({ values, phase, askId });
  const props = useRef({ steps, extract, onHear, onValue, onFinish, onClose });
  props.current = { steps, extract, onHear, onValue, onFinish, onClose };
  const half = useRef(""); // resposta que veio pela metade
  const history = useRef<string[]>([]);
  const quiet = useRef(0);
  const guess = useRef(new Set<string>()); // campos supostos pelo app
  const busy = useRef(false);
  const warned = useRef("");

  const go = (p: Phase, id: string | null = null) => {
    now.current = { ...now.current, phase: p, askId: id };
    setPhase(p);
    setAskId(id);
    setPicked([]);
    setTyped("");
    half.current = "";
  };
  const applies = (s: WizardStep) => (s.when ? s.when(now.current.values) : true);
  const has = (s: WizardStep) => {
    const v = now.current.values[s.id];
    return v !== undefined && v !== "" && !(Array.isArray(v) && !v.length);
  };
  const stepOf = (id: string | null) => props.current.steps.find((s) => s.id === id);

  const listenRef = useRef<() => void>(() => undefined);
  const say = (text: string, listen = true) =>
    speak(text, listen ? () => listenRef.current() : undefined);

  /** Guarda os valores válidos. Devolve o primeiro problema. */
  const put = (vals: Values): string | undefined => {
    let problem: string | undefined;
    const next = { ...now.current.values };
    for (const [id, v] of Object.entries(vals)) {
      const s = stepOf(id);
      const bad = v === "" ? undefined : s?.check?.(v);
      if (bad) {
        problem ??= bad;
        continue;
      }
      next[id] = v;
      guess.current.delete(id);
      props.current.onValue(id, v);
    }
    now.current = { ...now.current, values: next };
    setValues(next);
    setGuessed([...guess.current]);
    return problem;
  };

  /** Supõe o que não foi dito. A pessoa vê a sugestão no resumo e pode mudar. */
  const suppose = () => {
    for (const s of props.current.steps) {
      if (!s.assume || !applies(s) || has(s)) continue;
      const v = s.assume(now.current.values);
      if (v === undefined) continue;
      put({ [s.id]: v });
      guess.current.add(s.id);
    }
    setGuessed([...guess.current]);
  };

  const summary = () =>
    props.current.steps
      .filter((s) => applies(s) && has(s))
      .map(
        (s) =>
          `${s.label}: ${showValue(s, now.current.values[s.id] ?? "")}${guess.current.has(s.id) ? ", sugestão minha" : ""}`,
      )
      .join(". ");

  const ask = (s: WizardStep, before = "") => {
    go("ask", s.id);
    history.current.push(s.id);
    say(`${before} ${s.ask}`.trim());
  };
  const review = (before = "") => {
    go("review");
    const w = warned.current;
    warned.current = "";
    say(
      `${before} ${w} Confira. ${summary()}. Posso salvar? Diga sim, ou fale o que quer mudar.`.trim(),
    );
  };
  /** Falta algo obrigatório? Pergunta. Senão, mostra o resumo. */
  const next = (before = "") => {
    suppose();
    const s = props.current.steps.find(
      (x) => !isOptional(x, now.current.values) && applies(x) && !has(x),
    );
    if (s) ask(s, before);
    else review(before);
  };

  const cancel = (sayIt = true) => {
    close();
    if (sayIt) say("Tudo bem, não salvei.", false);
    props.current.onClose();
  };

  const finish = async () => {
    if (busy.current) return;
    const missing = props.current.steps.find(
      (x) => !isOptional(x, now.current.values) && applies(x) && !has(x),
    );
    if (missing) return ask(missing, "Falta uma informação.");
    busy.current = true;
    setSaving(true);
    close();
    const problem = await Promise.resolve(props.current.onFinish()).catch(
      () => "Não consegui salvar. Tente de novo.",
    );
    busy.current = false;
    setSaving(false);
    if (problem) {
      setHint(problem);
      go("review");
      say(`${problem} O que você quer mudar?`);
    } else say("Pronto, salvei.", false);
  };

  /** Resposta a uma pergunta (falada, digitada ou tocada). */
  const answer = (s: WizardStep, v: WizardValue, others: Values = {}) => {
    const extra = Object.fromEntries(
      Object.entries(others).filter(([id]) => {
        const o = stepOf(id);
        return id !== s.id && !(o ? has(o) : id in now.current.values);
      }),
    );
    const problem = put({ [s.id]: v });
    if (problem) {
      setHint(problem);
      return ask(s, problem);
    }
    put(extra);
    setHint(null);
    next();
  };

  /** Pedido de socorro e avisos da tela valem em qualquer pergunta. Devolve true se encerrou. */
  const special = (text: string) => {
    if (/\b(socorro|passando mal|emergencia)\b/.test(normalize(text))) {
      close();
      setPendingSpeech(text);
      props.current.onClose();
      void navigate({ to: "/sos" });
      return true;
    }
    const h = props.current.onHear?.(text);
    if (h?.warn) setHint((warned.current = h.warn));
    if (!h?.end) return false;
    close();
    say(h.end, false);
    props.current.onClose();
    return true;
  };

  const handleText = (text: string, alts: string[] = []) => {
    if (busy.current) return;
    quiet.current = 0;
    setHeard(text);
    setHint(null);
    if (special(text)) return;
    const { phase: ph, askId: id } = now.current;
    const { extract: ex, steps: all } = props.current;
    const tries = [text, ...alts];
    const cmd = parseCommand(text);

    if (ph === "review") {
      let r = reviewSpeech(text, all.filter(applies), now.current.values, ex);
      if (r.do === "unknown")
        for (const a of alts) {
          r = reviewSpeech(a, all.filter(applies), now.current.values, ex);
          if (r.do === "set") break;
          r = { do: "unknown" };
        }
      if (r.do === "save") return void finish();
      if (r.do === "cancel") return cancel();
      if (r.do === "read") return review();
      if (r.do === "edit")
        return say("O que você quer mudar? Fale o nome do campo e o valor certo.");
      if (r.do === "ask") {
        const s = stepOf(r.id);
        return s ? ask(s) : undefined;
      }
      if (r.do === "set") {
        const problem = put(r.values);
        if (problem) setHint(problem);
        return next(problem ?? "Mudei.");
      }
      setHint("Não entendi. Diga sim para salvar, ou fale o que quer mudar.");
      return say(
        "Não entendi. Diga sim para salvar, cancelar para sair, ou fale o que quer mudar.",
      );
    }

    if (cmd === "cancelar") return cancel();

    if (ph === "open") {
      if (cmd === "repetir") return open();
      if (cmd === "pular" || cmd === "pronto") return next();
      for (const t of tries) {
        const got = ex?.(t) ?? {};
        if (Object.keys(got).length) {
          put(got);
          return next();
        }
      }
      // Sem campo reconhecido: vale como resposta da primeira pergunta quando for escolha.
      const first = all.find((x) => !isOptional(x, now.current.values) && applies(x) && !has(x));
      if (first && first.kind !== "text") {
        const v = parseFor(first, text);
        if (v !== undefined) return answer(first, v);
      }
      const m = mentioned(text, all.filter(applies));
      return m && !has(m) ? ask(m) : next("Vamos por partes.");
    }

    const s = stepOf(id);
    if (!s) return next();
    if (cmd === "voltar") {
      history.current.pop();
      const p = stepOf(history.current.pop() ?? null);
      return p ? ask(p) : ask(s);
    }
    if (cmd === "repetir") return ask(s);
    if (cmd === "pular" || cmd === "pronto") {
      // "Nenhum" pode ser uma resposta de verdade (ex.: sim ou não).
      if (s.kind !== "yesno" && isOptional(s, now.current.values)) return next();
      if (s.kind !== "yesno") return ask(s, "Essa resposta é importante.");
    }
    // Primeiro a fala nova; depois junta com a metade anterior; depois as alternativas do celular.
    const joined = half.current ? [`${half.current} ${text}`] : [];
    let problem: string | undefined;
    // "Sim" não é nome nem dose: foi resposta a outra coisa.
    if (
      s.kind === "text" &&
      /^(sim|nao|isso|certo|esta certo|ta certo|ok|aham)$/.test(normalize(text))
    )
      return ask(s, "Não entendi.");
    for (const t of [...(s.kind === "text" ? joined : []), text, ...joined, ...alts]) {
      const others = ex?.(t) ?? {};
      const v = s.id in others ? others[s.id] : parseFor(s, t);
      if (v === undefined) continue;
      const bad = s.check?.(v);
      if (bad) {
        problem ??= bad;
        continue;
      }
      return answer(s, v, others);
    }
    // Falou de outro campo ("glicose 110" quando a pergunta era a pressão).
    const elsewhere = ex?.(text) ?? {};
    if (!problem && Object.keys(elsewhere).some((k) => k !== s.id)) {
      put(elsewhere);
      return next();
    }
    const keep = `${half.current} ${text}`.trim();
    const msg = problem ?? "Não entendi.";
    ask(s, msg);
    history.current.pop();
    half.current = keep.split(" ").length < 25 ? keep : "";
    setHint(`${msg} Fale de novo${s.options ? " ou toque numa opção" : " ou digite"}.`);
  };

  const {
    supported,
    state,
    error,
    partial,
    start,
    cancel: closeMic,
  } = useSpeech(handleText, () => {
    // Silêncio: repete uma vez e depois espera o toque, sem ficar falando sozinho.
    if (++quiet.current > 1) {
      setHint("Não ouvi nada. Toque em RESPONDER FALANDO quando quiser.");
      return;
    }
    const { phase: ph, askId: id } = now.current;
    if (ph === "review") say("Posso salvar? Diga sim, ou fale o que quer mudar.");
    else if (ph === "ask") say(stepOf(id)?.ask ?? "");
    else open();
  });
  listenRef.current = () => {
    if (isSpeechSupported()) start();
  };
  const close = () => {
    closeMic();
    stopSpeaking();
  };
  const openText = `Pode falar tudo de uma vez.${example ? ` Por exemplo: ${example}` : ""}`;
  const open = () => {
    go("open");
    say(openText);
  };

  // Começa pela frase que a pessoa já disse; sem ela, convida a falar.
  const begun = useRef(false);
  useEffect(() => {
    if (begun.current) return;
    begun.current = true;
    const said = takePendingSpeech();
    const got = said ? (props.current.extract?.(said) ?? {}) : {};
    if (said && special(said)) return;
    const m = said ? mentioned(said, props.current.steps.filter(applies)) : undefined;
    if (said && Object.keys(got).length) {
      setHeard(said);
      put(got);
      next();
    } else if (m && !has(m)) ask(m);
    else if (props.current.extract) open();
    else next();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => () => stopSpeaking(), []);

  const listening = state === "listening";
  const step = stepOf(askId);
  const shown = steps.filter((s) => (s.when ? s.when(values) : true));
  const filled = shown.filter((s) => {
    const v = values[s.id];
    return v !== undefined && v !== "" && !(Array.isArray(v) && !v.length);
  });
  const chip = (on: boolean) =>
    `press min-h-14 min-w-0 break-words rounded-2xl border-2 px-2 text-lg font-bold leading-tight ${on ? "mod-solid mod-edge" : "bg-card"}`;
  const touch = (s: WizardStep) => {
    close();
    setHint(null);
    if (s.kind === "multi" && Array.isArray(values[s.id])) {
      ask(s);
      setPicked(values[s.id] as string[]);
    } else ask(s);
  };

  return (
    <section
      aria-label={`Assistente por voz: ${title}`}
      aria-live="polite"
      className="mb-6 space-y-4 rounded-3xl border-4 mod-edge bg-card p-4 shadow-lg"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-lg font-bold text-muted-foreground">
          {phase === "review" ? "Confira antes de salvar" : title}
        </p>
        <button
          type="button"
          onClick={() => cancel(false)}
          className="press flex min-h-12 items-center gap-1 rounded-xl border-2 px-3 text-base font-bold"
        >
          <X className="size-5" aria-hidden /> Sair
        </button>
      </div>

      {phase !== "review" ? (
        <p className="text-2xl font-bold leading-snug">
          {phase === "open" ? openText : (step?.ask ?? "")}
        </p>
      ) : null}

      {heard ? <p className="text-lg">Ouvi: “{heard}”</p> : null}
      {hint ? <ErrorBox>{hint}</ErrorBox> : null}
      {!supported ? (
        <p className="rounded-xl border-2 p-3 text-lg">
          Este celular não ouve a voz aqui. Toque nas opções ou use o microfone do teclado.
        </p>
      ) : null}
      {error ? <ErrorBox>{error}</ErrorBox> : null}

      {phase === "review" ? (
        <>
          <ul className="space-y-2" aria-label="Resumo">
            {filled.map((s) => (
              <li
                key={s.id}
                className="mod-tint flex items-center justify-between gap-2 rounded-2xl p-3 letrao:flex-wrap"
              >
                <span className="min-w-0 letrao:w-full">
                  <span className="block text-base font-bold text-muted-foreground">
                    {s.label}
                    {guessed.includes(s.id) ? " · sugestão" : ""}
                  </span>
                  <span className="block break-words text-xl font-bold">
                    {showValue(s, values[s.id] ?? "")}
                  </span>
                </span>
                <button
                  type="button"
                  aria-label={`Editar ${s.label}`}
                  onClick={() => touch(s)}
                  className="press flex min-h-14 shrink-0 items-center gap-1 rounded-xl border-2 bg-card px-3 text-base font-bold"
                >
                  <Pencil className="size-5" aria-hidden /> Editar
                </button>
              </li>
            ))}
          </ul>
          {shown.length > filled.length ? (
            <div className="flex flex-wrap gap-2">
              {shown
                .filter((s) => !filled.includes(s))
                .map((s) => (
                  <button
                    type="button"
                    key={s.id}
                    onClick={() => touch(s)}
                    className="press flex min-h-12 items-center gap-1 rounded-full border-2 border-dashed px-4 text-base font-bold"
                  >
                    <Plus className="size-5" aria-hidden /> {s.label}
                  </button>
                ))}
            </div>
          ) : null}
          <BigButton variant="secondary" disabled={saving} onClick={() => void finish()}>
            <Check aria-hidden /> {saving ? "SALVANDO…" : "SIM, SALVAR"}
          </BigButton>
        </>
      ) : null}

      {phase === "ask" && step && (step.kind === "choice" || step.kind === "yesno") ? (
        <div className="grid grid-cols-2 gap-2 letrao:grid-cols-1">
          {(step.kind === "yesno"
            ? [
                { value: "sim", label: "Sim" },
                { value: "nao", label: "Não" },
              ]
            : (step.options ?? [])
          ).map((o) => (
            <button
              type="button"
              key={o.value}
              className={chip(false)}
              onClick={() => {
                close();
                answer(step, step.kind === "yesno" ? o.value === "sim" : o.value);
              }}
            >
              {o.label}
            </button>
          ))}
        </div>
      ) : null}

      {phase === "ask" && step?.kind === "multi" ? (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2 letrao:grid-cols-1">
            {(step.options ?? []).slice(0, allOptions ? undefined : FIRST).map((o) => (
              <button
                type="button"
                key={o.value}
                aria-pressed={picked.includes(o.value)}
                className={`${chip(picked.includes(o.value))} ${o.label.length > 12 ? "!text-base" : ""}`}
                onClick={() =>
                  setPicked(
                    picked.includes(o.value)
                      ? picked.filter((x) => x !== o.value)
                      : [...picked, o.value],
                  )
                }
              >
                {o.label}
              </button>
            ))}
          </div>
          {!allOptions && (step.options?.length ?? 0) > FIRST ? (
            <button
              type="button"
              className={`${chip(false)} w-full border-dashed`}
              onClick={() => setAllOptions(true)}
            >
              Ver mais ({(step.options?.length ?? 0) - FIRST})
            </button>
          ) : null}
          {picked.length ? (
            <BigButton
              variant="secondary"
              onClick={() => {
                close();
                answer(step, picked);
              }}
            >
              <Check aria-hidden /> Pronto ({picked.length})
            </BigButton>
          ) : null}
        </div>
      ) : null}

      {supported ? (
        <ListenButton
          listening={listening}
          partial={partial}
          label={
            phase === "review" ? "Mudar falando" : phase === "open" ? "Falar" : "Responder falando"
          }
          onStart={start}
        />
      ) : null}

      {phase !== "review" &&
      (phase === "open" || (step?.kind !== "choice" && step?.kind !== "yesno")) ? (
        <form
          className="grid grid-cols-[1fr_auto] gap-2"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            const t = typed.trim();
            if (!t) return;
            close();
            setTyped("");
            handleText(t);
          }}
        >
          <input
            aria-label="Escrever a resposta"
            placeholder="Ou escreva aqui"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onFocus={close}
            className="min-h-14 w-full min-w-0 rounded-xl border-2 border-input bg-card px-4 text-lg"
          />
          <button type="submit" className={chip(false)}>
            OK
          </button>
        </form>
      ) : null}

      {phase === "ask" && step ? (
        <div className="grid grid-cols-3 gap-2">
          <button type="button" className={chip(false)} onClick={() => handleText("repetir")}>
            <RotateCcw className="mx-auto size-6" aria-hidden /> Repetir
          </button>
          <button type="button" className={chip(false)} onClick={() => handleText("voltar")}>
            <Undo2 className="mx-auto size-6" aria-hidden /> Voltar
          </button>
          <button
            type="button"
            className={chip(false)}
            onClick={() => next()}
            disabled={!isOptional(step, values) && !has(step)}
          >
            <SkipForward className="mx-auto size-6" aria-hidden /> Pular
          </button>
        </div>
      ) : null}

      {phase === "review" ? (
        <BigButton variant="outline" onClick={() => cancel()}>
          <X aria-hidden /> NÃO SALVAR
        </BigButton>
      ) : null}
    </section>
  );
}
