import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Mic, MicOff, RotateCcw, SkipForward, Undo2, X } from "lucide-react";
import { BigButton, ErrorBox } from "@/components/big-ui";
import { speak, stopSpeaking, useSpeech } from "@/lib/use-speech";
import {
  parseChoice,
  parseCommand,
  parseMulti,
  parseNumber,
  parseTimes,
  parseYesNo,
  type Option,
} from "@/lib/voice-tools";

/**
 * ASSISTENTE GUIADO POR VOZ (Premissa nº 2 do Cuidar+).
 * Pergunta em voz alta → ouve → preenche o campo na tela → confirma ("Está certo?") →
 * passa para o próximo, até salvar. Tudo também funciona tocando nos botões.
 * Comandos que valem sempre: "voltar", "repetir", "pular", "cancelar", "pronto".
 * Custo zero: só a voz do próprio celular (Web Speech API).
 */

export type WizardValue = string | number | string[] | boolean;

export type WizardStep = {
  id: string;
  /** Pergunta falada e mostrada na tela. */
  ask: string;
  kind: "text" | "number" | "choice" | "multi" | "times" | "yesno";
  options?: Option[];
  optional?: boolean;
  /** Valor em palavras, para confirmar ("Entendi: ..."). */
  show?: (v: WizardValue) => string;
  /** Quando devolve false, a pergunta é pulada (ex.: depende de outra resposta). */
  when?: () => boolean;
  /** Validação extra do valor entendido; devolve a frase de erro. */
  check?: (v: WizardValue) => string | undefined;
};

type Phase = "ask" | "confirm" | "final";

function defaultShow(step: WizardStep, v: WizardValue): string {
  const label = (x: string) => step.options?.find((o) => o.value === x)?.label ?? x;
  if (Array.isArray(v)) {
    const items = v.map((x) => (step.kind === "times" ? x.replace(":", "h") : label(x)));
    return items.length > 1
      ? `${items.slice(0, -1).join(", ")} e ${items.at(-1)}`
      : (items[0] ?? "");
  }
  if (typeof v === "boolean") return v ? "sim" : "não";
  if (typeof v === "number") return String(v).replace(".", ",");
  return label(v);
}

function parseFor(step: WizardStep, text: string): WizardValue | undefined {
  switch (step.kind) {
    case "number":
      return parseNumber(text);
    case "choice":
      return parseChoice(text, step.options ?? []);
    case "multi": {
      const v = parseMulti(text, step.options ?? []);
      return v.length ? v : undefined;
    }
    case "times": {
      const v = parseTimes(text);
      return v.length ? v : undefined;
    }
    case "yesno":
      return parseYesNo(text);
    default: {
      const t = text.trim();
      return t ? t.charAt(0).toUpperCase() + t.slice(1) : undefined;
    }
  }
}

export function VoiceWizard({
  title,
  steps,
  onValue,
  onFinish,
  onClose,
  finishAsk = "Pronto. Posso salvar?",
}: {
  title: string;
  steps: WizardStep[];
  onValue: (id: string, v: WizardValue) => void;
  onFinish: () => void | Promise<void>;
  onClose: () => void;
  finishAsk?: string;
}) {
  const [idx, setIdx] = useState(0);
  const [phase, setPhase] = useState<Phase>("ask");
  const [heard, setHeard] = useState<string | null>(null);
  const [value, setValue] = useState<WizardValue | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const st = useRef({ idx, phase, value });
  st.current = { idx, phase, value };
  const stepsRef = useRef(steps);
  stepsRef.current = steps;

  const visible = (i: number) => {
    const s = stepsRef.current[i];
    return !!s && (s.when ? s.when() : true);
  };
  const step = steps[idx];
  const total = steps.filter((_, i) => visible(i)).length;
  const number = steps.slice(0, idx + 1).filter((_, i) => visible(i)).length;

  // `listen` é definido depois; a ref evita dependência circular.
  const listenRef = useRef<() => void>(() => undefined);
  const say = useCallback((text: string, thenListen = true) => {
    speak(text, thenListen ? () => listenRef.current() : undefined);
  }, []);

  const goTo = useCallback(
    (i: number) => {
      setHeard(null);
      setValue(null);
      setHint(null);
      setPicked([]);
      if (i >= stepsRef.current.length) {
        setPhase("final");
        say(finishAsk);
        return;
      }
      setIdx(i);
      setPhase("ask");
      say(stepsRef.current[i]?.ask ?? "");
    },
    [finishAsk, say],
  );
  const nextFrom = useCallback(
    (i: number) => {
      let n = i + 1;
      while (n < stepsRef.current.length && !visible(n)) n++;
      goTo(n);
    },
    [goTo],
  );
  const prevFrom = (i: number) => {
    let p = i - 1;
    while (p > 0 && !visible(p)) p--;
    goTo(Math.max(0, p));
  };

  const accept = (s: WizardStep, v: WizardValue) => {
    const problem = s.check?.(v);
    if (problem) {
      setHint(problem);
      say(`${problem} ${s.ask}`);
      return;
    }
    onValue(s.id, v);
    setValue(v);
    setPhase("confirm");
    say(`Entendi: ${(s.show ?? ((x) => defaultShow(s, x)))(v)}. Está certo?`);
  };

  const finish = async () => {
    stopSpeaking();
    await onFinish();
  };

  const handleText = (text: string) => {
    setHeard(text);
    const { idx: i, phase: ph } = st.current;
    const s = stepsRef.current[i];
    const cmd = parseCommand(text);
    if (cmd === "cancelar") return close();
    if (ph === "final") {
      const yes = parseYesNo(text) ?? (cmd === "pronto" ? true : undefined);
      if (yes === true) return void finish();
      if (yes === false) {
        say("Tudo bem. Você pode corrigir tocando na tela.", false);
        return onClose();
      }
      if (cmd === "voltar") return prevFrom(stepsRef.current.length);
      return say(finishAsk);
    }
    if (!s) return;
    if (cmd === "voltar") return prevFrom(i);
    if (cmd === "repetir") return say(s.ask);
    if (cmd === "pular" || (cmd === "pronto" && ph === "ask")) {
      if (s.optional) return nextFrom(i);
      return say(`Essa resposta é importante. ${s.ask}`);
    }
    if (ph === "confirm") {
      const yes = parseYesNo(text);
      if (yes === true || cmd === "pronto") return nextFrom(i);
      if (yes === false) {
        setPhase("ask");
        return say(`Vamos de novo. ${s.ask}`);
      }
      // A pessoa já respondeu de novo sem dizer "não": tenta entender como nova resposta.
    }
    const v = parseFor(s, text);
    if (v === undefined) {
      setPhase("ask");
      setHint("Não entendi. Fale de novo ou toque numa opção.");
      return say(`Não entendi. ${s.ask}`);
    }
    accept(s, v);
  };

  const { supported, state, error, start, stop } = useSpeech(handleText);
  listenRef.current = () => {
    if (supported) start();
  };

  const close = () => {
    stop();
    stopSpeaking();
    onClose();
  };

  // Começa pela primeira pergunta.
  useEffect(() => {
    const first = stepsRef.current.findIndex((_, i) => visible(i));
    goTo(first < 0 ? stepsRef.current.length : first);
    return () => stopSpeaking();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const listening = state === "listening";
  const chip = (on: boolean) =>
    `press min-h-14 rounded-2xl border-2 px-3 text-lg font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;

  return (
    <section
      aria-label={`Assistente por voz: ${title}`}
      aria-live="polite"
      className="mb-6 space-y-4 rounded-3xl border-4 mod-edge bg-card p-4 shadow-lg"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-base font-bold text-muted-foreground">
          {phase === "final" ? "Último passo" : `Pergunta ${number} de ${total}`}
        </p>
        <button
          onClick={close}
          className="press flex min-h-12 items-center gap-1 rounded-xl border-2 px-3 text-base font-bold"
        >
          <X className="size-5" aria-hidden /> Sair
        </button>
      </div>

      <p className="text-2xl font-bold leading-snug">
        {phase === "final" ? finishAsk : (step?.ask ?? "")}
      </p>

      {heard ? <p className="text-lg">Ouvi: “{heard}”</p> : null}
      {hint ? <ErrorBox>{hint}</ErrorBox> : null}
      {!supported ? (
        <p className="rounded-xl border-2 p-3 text-lg">
          Este celular não ouve a voz aqui. Responda tocando nas opções.
        </p>
      ) : null}
      {error ? <ErrorBox>{error}</ErrorBox> : null}

      {phase === "confirm" && step && value !== null ? (
        <div className="space-y-3">
          <p className="mod-tint rounded-2xl p-3 text-2xl font-bold">
            {(step.show ?? ((x) => defaultShow(step, x)))(value)}
          </p>
          <p className="text-xl">Está certo?</p>
          <div className="grid grid-cols-2 gap-3">
            <BigButton variant="secondary" onClick={() => nextFrom(idx)}>
              <Check aria-hidden /> SIM
            </BigButton>
            <BigButton
              variant="outline"
              onClick={() => {
                setPhase("ask");
                say(`Vamos de novo. ${step.ask}`);
              }}
            >
              <X aria-hidden /> NÃO
            </BigButton>
          </div>
        </div>
      ) : null}

      {phase === "final" ? (
        <div className="grid grid-cols-2 gap-3">
          <BigButton variant="secondary" onClick={() => void finish()}>
            <Check aria-hidden /> SALVAR
          </BigButton>
          <BigButton variant="outline" onClick={close}>
            Corrigir na tela
          </BigButton>
        </div>
      ) : null}

      {phase === "ask" && step && (step.kind === "choice" || step.kind === "yesno") ? (
        <div className="grid grid-cols-2 gap-2">
          {(step.kind === "yesno"
            ? [
                { value: "sim", label: "Sim" },
                { value: "nao", label: "Não" },
              ]
            : (step.options ?? [])
          ).map((o) => (
            <button
              key={o.value}
              className={chip(false)}
              onClick={() => accept(step, step.kind === "yesno" ? o.value === "sim" : o.value)}
            >
              {o.label}
            </button>
          ))}
        </div>
      ) : null}

      {phase === "ask" && step?.kind === "multi" ? (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            {(step.options ?? []).map((o) => (
              <button
                key={o.value}
                aria-pressed={picked.includes(o.value)}
                className={chip(picked.includes(o.value))}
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
          {picked.length ? (
            <BigButton variant="secondary" onClick={() => accept(step, picked)}>
              <Check aria-hidden /> Pronto ({picked.length})
            </BigButton>
          ) : null}
        </div>
      ) : null}

      {phase !== "confirm" && supported ? (
        <BigButton
          variant={listening ? "danger" : "primary"}
          className="min-h-16 text-xl"
          aria-pressed={listening}
          onClick={() => (listening ? stop() : start())}
        >
          {listening ? <MicOff aria-hidden /> : <Mic aria-hidden />}
          {listening ? "Estou ouvindo… fale agora" : "Responder falando"}
        </BigButton>
      ) : null}

      {phase === "ask" ? (
        <div className="grid grid-cols-3 gap-2">
          <button className={chip(false)} onClick={() => say(step?.ask ?? "")}>
            <RotateCcw className="mx-auto size-6" aria-hidden /> Repetir
          </button>
          <button className={chip(false)} onClick={() => prevFrom(idx)} disabled={number <= 1}>
            <Undo2 className="mx-auto size-6" aria-hidden /> Voltar
          </button>
          <button
            className={chip(false)}
            onClick={() =>
              step?.optional ? nextFrom(idx) : say(`Essa resposta é importante. ${step?.ask ?? ""}`)
            }
          >
            <SkipForward className="mx-auto size-6" aria-hidden /> Pular
          </button>
        </div>
      ) : null}
    </section>
  );
}
