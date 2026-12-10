import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import {
  HeartPulse,
  Check,
  Trash2,
  RefreshCw,
  Plus,
  Minus,
  Mic,
  MapPin,
  Clock,
  Siren,
  Smile,
  Activity,
  History,
} from "lucide-react";
import { BigButton, ErrorBox, Screen, Success, bigBtn } from "@/components/big-ui";
import { ModuleTabs, ReportTabLabel, tabCls } from "@/components/module-tabs";
import { AreaReport } from "@/components/area-report";
import { DataState } from "@/components/data-state";
import { VoiceWizard, type WizardStep } from "@/components/voice-wizard";
import { isMissing, useList, useSave } from "@/lib/db";
import { logEvent } from "@/lib/logger";
import {
  isNativeApp,
  mergeReadings,
  readFromPhone,
  VITAL_LABEL,
  writeToPhone,
  type VitalKind,
  type VitalReading,
} from "@/lib/native-health";

export const Route = createFileRoute("/_authenticated/como-estou")({
  validateSearch: z.object({
    v: z.enum(["sentir", "medir", "historico", "relatorio"]).optional(),
    /** 1 = abrir já com o assistente guiado por voz. */
    voz: z.number().optional(),
  }),
  head: () => ({ meta: [{ title: "Como estou — Cuidar+" }] }),
  component: ComoEstou,
});

// Lista de sintomas (vários podem ser marcados no mesmo registro).
const SYMPTOMS: { k: string; e: string; aliases?: string[] }[] = [
  { k: "Dor de estômago", e: "🫃", aliases: ["dor no estomago", "estomago", "azia", "queimacao"] },
  { k: "Dor de barriga", e: "🤢", aliases: ["dor na barriga", "barriga", "colica", "diarreia"] },
  { k: "Dor lombar", e: "🧍", aliases: ["dor na lombar", "lombar", "dor no fim das costas"] },
  { k: "Dor nas costas", e: "🔙", aliases: ["dor na costa", "costas", "costa"] },
  { k: "Dor de cabeça", e: "🤕", aliases: ["dor na cabeca", "cabeca", "enxaqueca"] },
  { k: "Dor no peito", e: "💔", aliases: ["peito", "aperto no peito"] },
  { k: "Dor no joelho", e: "🦵", aliases: ["joelho", "joelhos"] },
  { k: "Dor nas pernas", e: "🦿", aliases: ["dor na perna", "pernas", "perna", "caimbra"] },
  { k: "Tontura", e: "😵", aliases: ["tonto", "tonta", "zonzo", "zonza", "vertigem"] },
  { k: "Enjoo", e: "🤮", aliases: ["enjoado", "enjoada", "nausea", "vomito", "vomitei"] },
  { k: "Cansaço", e: "😴", aliases: ["cansado", "cansada", "fraqueza", "fraco", "fraca"] },
  { k: "Falta de ar", e: "😮‍💨", aliases: ["sem ar", "respirar mal", "falta ar"] },
  { k: "Febre", e: "🤒", aliases: ["febril", "quente"] },
  { k: "Tosse", e: "😷", aliases: ["tossindo"] },
  { k: "Tristeza", e: "😢", aliases: ["triste", "desanimado", "desanimada"] },
  { k: "Dormi mal", e: "🌙", aliases: ["nao dormi", "insonia", "sono ruim"] },
  { k: "Estou bem", e: "😊", aliases: ["bem", "tudo bem", "otimo", "otima", "nada"] },
];
const WELL = "Estou bem";
/** Sintomas que podem ser grave: mostrar atalho para o SOS. */
const ALERT = ["Dor no peito", "Falta de ar"];
const REGIONS = ["Cabeça", "Peito", "Barriga", "Costas", "Braços", "Pernas", "Pés", "Corpo todo"];
const FACTORS = ["Comi diferente", "Dormi mal", "Fiz esforço", "Fiquei nervoso", "Esqueci remédio"];
const FACES = ["😀", "🙂", "🙂", "😐", "😐", "😕", "😟", "😣", "😖", "😫"];
const WHEN = [
  { value: "0", label: "Agora", min: 0, aliases: ["agora", "agorinha", "neste momento"] },
  { value: "60", label: "Há 1 hora", min: 60, aliases: ["uma hora", "1 hora"] },
  {
    value: "180",
    label: "Há 3 horas",
    min: 180,
    aliases: ["tres horas", "3 horas", "hoje cedo", "de manha"],
  },
  { value: "720", label: "Ontem", min: 24 * 60, aliases: ["ontem", "ontem a noite"] },
];

type SymptomRow = {
  id: string;
  symptom: string;
  intensity: number | null;
  body_region: string | null;
  factors: string[];
  logged_at: string;
  entry_id?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  accuracy_m?: number | null;
};
type VitalRow = VitalReading & { id: string };

function ComoEstou() {
  const s = Route.useSearch();
  const v = s.v ?? "sentir";
  const [wizardOpen, setWizardOpen] = useState(v === "sentir" && s.voz === 1);
  return (
    <Screen
      title="Como estou"
      back
      mod="como"
      icon={HeartPulse}
      voice={!wizardOpen}
      tabs={
        <ModuleTabs label="Partes de Como estou">
          {(
            [
              ["sentir", "Sentindo", Smile],
              ["medir", "Medições", Activity],
              ["historico", "Histórico", History],
            ] as const
          ).map(([k, t, I]) => (
            <Link
              key={k}
              to="/como-estou"
              search={{ v: k }}
              aria-current={v === k ? "page" : undefined}
              className={tabCls(v === k)}
            >
              <I aria-hidden /> {t}
            </Link>
          ))}
          <Link
            to="/como-estou"
            search={{ v: "relatorio" }}
            aria-current={v === "relatorio" ? "page" : undefined}
            className={tabCls(v === "relatorio")}
          >
            <ReportTabLabel />
          </Link>
        </ModuleTabs>
      }
    >
      {v === "sentir" ? (
        <Sentir voz={s.voz === 1} onWizard={setWizardOpen} />
      ) : v === "medir" ? (
        <Medir />
      ) : v === "relatorio" ? (
        <AreaReport area="como" />
      ) : (
        <Historico />
      )}
    </Screen>
  );
}

// ---------- Localização (latitude/longitude) — grátis, do próprio celular ----------

type Geo =
  | { st: "idle" | "asking" | "denied" | "unavailable" }
  | { st: "ok"; lat: number; lon: number; acc: number };

function useGeo() {
  const [geo, setGeo] = useState<Geo>({ st: "idle" });
  const ask = () => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGeo({ st: "unavailable" });
      return;
    }
    setGeo({ st: "asking" });
    navigator.geolocation.getCurrentPosition(
      (p) =>
        setGeo({
          st: "ok",
          lat: Number(p.coords.latitude.toFixed(6)),
          lon: Number(p.coords.longitude.toFixed(6)),
          acc: Math.round(p.coords.accuracy),
        }),
      (e) => setGeo({ st: e.code === e.PERMISSION_DENIED ? "denied" : "unavailable" }),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 5 * 60000 },
    );
  };
  return { geo, ask };
}

const pad = (n: number) => String(n).padStart(2, "0");
const toLocalInput = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const fmtWhen = (d: Date) =>
  d.toLocaleString("pt-BR", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

type Pick = { int: number };

function Sentir({ voz, onWizard }: { voz: boolean; onWizard: (open: boolean) => void }) {
  const { upsert } = useSave("symptom_logs");
  const [sel, setSel] = useState<Record<string, Pick>>({});
  const [region, setRegion] = useState<string | null>(null);
  const [factors, setFactors] = useState<string[]>([]);
  const [when, setWhen] = useState<Date>(() => new Date());
  const [whenTouched, setWhenTouched] = useState(false);
  const [ok, setOk] = useState<string | null>(null);
  const [err, setErr] = useState(false);
  const [wizard, setWizardState] = useState(voz);
  const { geo, ask } = useGeo();
  const selRef = useRef(sel);
  selRef.current = sel;

  const setWizard = (open: boolean) => {
    setWizardState(open);
    onWizard(open);
  };
  useEffect(() => {
    if (voz) setWizard(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voz]);

  const names = Object.keys(sel);
  const onlyWell = names.length === 1 && names[0] === WELL;
  const hasAlert = names.some((n) => ALERT.includes(n));

  // Pede a localização na primeira escolha (sem travar o registro se negar).
  useEffect(() => {
    if (names.length && geo.st === "idle") ask();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [names.length]);

  const toggle = (k: string) => {
    setSel((cur) => {
      if (cur[k]) {
        const { [k]: _, ...rest } = cur;
        return rest;
      }
      // "Estou bem" não combina com sintomas.
      if (k === WELL) return { [WELL]: { int: 0 } };
      const { [WELL]: _w, ...rest } = cur;
      return { ...rest, [k]: { int: 5 } };
    });
  };
  const setInt = (k: string, int: number) =>
    setSel((cur) => (cur[k] ? { ...cur, [k]: { int: Math.min(10, Math.max(1, int)) } } : cur));

  const reset = () => {
    setSel({});
    setRegion(null);
    setFactors([]);
    setWhen(new Date());
    setWhenTouched(false);
  };

  const salvar = async () => {
    const chosen = Object.entries(selRef.current);
    if (!chosen.length) return;
    setErr(false);
    const entry = crypto.randomUUID();
    const at = (whenTouched ? when : new Date()).toISOString();
    const base = chosen.map(([symptom, p]) => ({
      id: crypto.randomUUID(),
      symptom,
      intensity: symptom === WELL ? null : p.int,
      body_region: region,
      factors,
      logged_at: at,
    }));
    const geoCols =
      geo.st === "ok" ? { latitude: geo.lat, longitude: geo.lon, accuracy_m: geo.acc } : {};
    try {
      try {
        await upsert.mutateAsync({
          onConflict: "id",
          rows: base.map((r) => ({ ...r, entry_id: entry, ...geoCols })),
        });
      } catch (e) {
        // Banco ainda sem as colunas novas (docs/sintomas-multiplos-localizacao.sql):
        // salva os sintomas mesmo assim, sem local nem agrupamento.
        if (isMissing(e) || /column|entry_id|latitude/i.test(String((e as Error)?.message)))
          await upsert.mutateAsync({ onConflict: "id", rows: base });
        else throw e;
      }
      void logEvent("info", "Ação: registro em Como estou");
      setOk(
        chosen.length > 1
          ? `Anotado! ${chosen.length} sintomas em ${fmtWhen(new Date(at))}.`
          : `Anotado em ${fmtWhen(new Date(at))}. Obrigado por contar.`,
      );
      reset();
    } catch {
      setErr(true);
    }
  };

  const options = SYMPTOMS.map((s) => ({ value: s.k, label: s.k, aliases: s.aliases ?? [] }));
  const steps: WizardStep[] = [
    {
      id: "sintomas",
      kind: "multi",
      ask: "O que você está sentindo? Pode falar mais de um. Por exemplo: dor nas costas e tontura.",
      options,
    },
    {
      id: "forca",
      kind: "number",
      ask: "De um a dez, quanto está forte?",
      when: () => !(Object.keys(selRef.current).length === 1 && selRef.current[WELL]),
      show: (v) => `${v} de 10`,
      check: (v) =>
        typeof v === "number" && v >= 1 && v <= 10 ? undefined : "Fale um número de um a dez.",
    },
    {
      id: "onde",
      kind: "choice",
      optional: true,
      ask: "Em que parte do corpo? Se não precisar, diga pular.",
      when: () => !selRef.current[WELL],
      options: REGIONS.map((r) => ({ value: r, label: r })),
    },
    {
      id: "quando",
      kind: "choice",
      ask: "Começou agora, há uma hora, há três horas, ou ontem?",
      options: WHEN.map((w) => ({ value: w.value, label: w.label, aliases: w.aliases })),
    },
  ];
  const onValue = (id: string, v: unknown) => {
    if (id === "sintomas" && Array.isArray(v)) {
      const list = v.map(String);
      const only = list.includes(WELL) && list.length > 1 ? list.filter((x) => x !== WELL) : list;
      const next: Record<string, Pick> = {};
      for (const k of only) next[k] = { int: k === WELL ? 0 : 5 };
      selRef.current = next;
      setSel(next);
    }
    if (id === "forca" && typeof v === "number") {
      const next: Record<string, Pick> = {};
      for (const k of Object.keys(selRef.current)) next[k] = { int: k === WELL ? 0 : v };
      selRef.current = next;
      setSel(next);
    }
    if (id === "onde") setRegion(String(v));
    if (id === "quando") {
      const w = WHEN.find((x) => x.value === v);
      setWhen(new Date(Date.now() - (w?.min ?? 0) * 60000));
      setWhenTouched(true);
    }
  };

  const chip = (on: boolean) =>
    `press min-h-16 rounded-2xl border-2 p-2 text-lg font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;

  if (ok)
    return (
      <div className="space-y-4">
        <Success>{ok}</Success>
        <BigButton variant="outline" onClick={() => setOk(null)}>
          Anotar outra coisa
        </BigButton>
      </div>
    );

  return (
    <div className="space-y-6">
      {wizard ? (
        <VoiceWizard
          title="Como estou"
          steps={steps}
          finishAsk="Posso anotar?"
          onValue={onValue}
          onFinish={async () => {
            await salvar();
            setWizard(false);
          }}
          onClose={() => setWizard(false)}
        />
      ) : (
        <BigButton className="min-h-16 text-xl" onClick={() => setWizard(true)}>
          <Mic aria-hidden /> Contar falando
        </BigButton>
      )}

      <section className="space-y-2">
        <h2 className="text-2xl font-bold">O que você sente?</h2>
        <p className="text-lg">Pode tocar em mais de um.</p>
        <div className="grid grid-cols-2 gap-2">
          {SYMPTOMS.map((s) => (
            <button
              key={s.k}
              aria-pressed={!!sel[s.k]}
              className={chip(!!sel[s.k])}
              onClick={() => toggle(s.k)}
            >
              <span className="mr-1 text-2xl" aria-hidden>
                {s.e}
              </span>
              {s.k}
              {sel[s.k] ? " ✓" : ""}
            </button>
          ))}
        </div>
      </section>

      {hasAlert ? (
        <div className="space-y-2 rounded-2xl border-4 border-destructive p-4">
          <p className="text-xl font-bold">
            Dor no peito ou falta de ar fortes ou de repente podem ser graves.
          </p>
          <Link to="/sos" className={bigBtn("danger")}>
            <Siren aria-hidden /> Pedir ajuda (SOS)
          </Link>
        </div>
      ) : null}

      {names.length && !onlyWell ? (
        <section className="space-y-3">
          <h2 className="text-2xl font-bold">Quanto está forte?</h2>
          {names
            .filter((k) => k !== WELL)
            .map((k) => {
              const int = sel[k]?.int ?? 5;
              return (
                <div key={k} className="space-y-2 rounded-2xl border-2 bg-card p-3">
                  <p className="text-xl font-bold">{k}</p>
                  <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3">
                    <BigButton
                      variant="outline"
                      aria-label={`Menos ${k}`}
                      onClick={() => setInt(k, int - 1)}
                    >
                      <Minus aria-hidden />
                    </BigButton>
                    <p className="text-center">
                      <span className="block text-5xl" aria-hidden>
                        {FACES[int - 1]}
                      </span>
                      <span className="text-2xl font-bold">{int} de 10</span>
                    </p>
                    <BigButton
                      variant="outline"
                      aria-label={`Mais ${k}`}
                      onClick={() => setInt(k, int + 1)}
                    >
                      <Plus aria-hidden />
                    </BigButton>
                  </div>
                </div>
              );
            })}
        </section>
      ) : null}

      {names.length && !onlyWell ? (
        <>
          <section className="space-y-2">
            <h2 className="text-2xl font-bold">Onde? (se quiser)</h2>
            <div className="grid grid-cols-2 gap-2">
              {REGIONS.map((r) => (
                <button
                  key={r}
                  aria-pressed={region === r}
                  className={chip(region === r)}
                  onClick={() => setRegion(region === r ? null : r)}
                >
                  {r}
                </button>
              ))}
            </div>
          </section>
          <section className="space-y-2">
            <h2 className="text-2xl font-bold">Aconteceu algo? (se quiser)</h2>
            <div className="grid gap-2">
              {FACTORS.map((f) => (
                <button
                  key={f}
                  aria-pressed={factors.includes(f)}
                  className={chip(factors.includes(f))}
                  onClick={() =>
                    setFactors(
                      factors.includes(f) ? factors.filter((x) => x !== f) : [...factors, f],
                    )
                  }
                >
                  {f}
                </button>
              ))}
            </div>
          </section>
        </>
      ) : null}

      {names.length ? (
        <section className="space-y-2">
          <h2 className="flex items-center gap-2 text-2xl font-bold">
            <Clock className="size-7" aria-hidden /> Quando?
          </h2>
          <div className="grid grid-cols-2 gap-2">
            {WHEN.map((w) => {
              const on = whenTouched
                ? Math.abs(Date.now() - w.min * 60000 - when.getTime()) < 90000
                : w.min === 0;
              return (
                <button
                  key={w.value}
                  aria-pressed={on}
                  className={chip(on)}
                  onClick={() => {
                    setWhen(new Date(Date.now() - w.min * 60000));
                    setWhenTouched(w.min !== 0);
                  }}
                >
                  {w.label}
                </button>
              );
            })}
          </div>
          <label className="block text-lg font-bold">
            Outro dia e hora (familiar pode ajustar)
            <input
              type="datetime-local"
              className="mt-1 min-h-14 w-full rounded-xl border-2 bg-card px-3 text-lg"
              value={toLocalInput(whenTouched ? when : new Date())}
              max={toLocalInput(new Date())}
              onChange={(e) => {
                const d = new Date(e.target.value);
                if (!Number.isNaN(d.getTime())) {
                  setWhen(d);
                  setWhenTouched(true);
                }
              }}
            />
          </label>
          <p className="flex items-center gap-2 text-lg">
            <MapPin className="size-6 shrink-0" aria-hidden />
            {geo.st === "ok"
              ? "Local anotado junto."
              : geo.st === "asking"
                ? "Pegando o local…"
                : geo.st === "denied"
                  ? "Sem local (permissão negada). Tudo bem, salva assim mesmo."
                  : geo.st === "unavailable"
                    ? "Não consegui pegar o local. Tudo bem, salva assim mesmo."
                    : "O local será anotado junto, se você permitir."}
          </p>
        </section>
      ) : null}

      {err ? <ErrorBox>Não consegui salvar. Tente de novo.</ErrorBox> : null}
      {names.length ? (
        <BigButton variant="secondary" loading={upsert.isPending} onClick={() => void salvar()}>
          <Check aria-hidden /> Salvar {names.length > 1 ? `${names.length} sintomas` : ""}
        </BigButton>
      ) : null}
      <p className="text-base text-muted-foreground">
        Isto não é diagnóstico. Leve suas anotações para conversar com o médico.
      </p>
    </div>
  );
}

const VITAL_FORM: { k: VitalKind; unit: string; step: number; start: number; start2?: number }[] = [
  { k: "pressao", unit: "mmHg", step: 1, start: 120, start2: 80 },
  { k: "glicemia", unit: "mg/dL", step: 1, start: 100 },
  { k: "batimentos", unit: "bpm", step: 1, start: 75 },
  { k: "saturacao", unit: "%", step: 1, start: 97 },
  { k: "temperatura", unit: "°C", step: 0.1, start: 36.5 },
  { k: "peso", unit: "kg", step: 0.1, start: 70 },
];

function Medir() {
  const { save, upsert } = useSave("vital_signs");
  const list = useList<VitalRow>("vital_signs", { order: "medido_em", limit: 500 });
  const [kind, setKind] = useState<(typeof VITAL_FORM)[number] | null>(null);
  const [val, setVal] = useState("");
  const [val2, setVal2] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  const salvar = async () => {
    if (!kind) return;
    const valor = Number(val.replace(",", "."));
    const valor2 = kind.k === "pressao" ? Number(val2.replace(",", ".")) : undefined;
    if (!valor || (kind.k === "pressao" && !valor2))
      return setMsg({ ok: false, t: "Digite o valor que apareceu no aparelho." });
    const r: VitalReading = {
      tipo: kind.k,
      valor,
      ...(valor2 ? { valor2 } : {}),
      unidade: kind.unit,
      medido_em: new Date().toISOString(),
      origem: "manual",
    };
    try {
      await save.mutateAsync(r);
      if (isNativeApp()) await writeToPhone(r).catch(() => undefined);
      void logEvent("info", "Ação: medição registrada");
      setMsg({ ok: true, t: "Medição anotada!" });
      setKind(null);
      setVal("");
      setVal2("");
    } catch {
      setMsg({ ok: false, t: "Não consegui salvar. Tente de novo." });
    }
  };
  const sync = async () => {
    try {
      const incoming = await readFromPhone(30);
      const novos = mergeReadings(list.data ?? [], incoming).filter((r) => !("id" in r));
      if (novos.length)
        await upsert.mutateAsync({ onConflict: "owner_id,origem,id_externo", rows: novos });
      setMsg({ ok: true, t: `${novos.length} medição(ões) trazida(s) do celular.` });
    } catch {
      setMsg({ ok: false, t: "Conecte a saúde do celular em Ajustes primeiro." });
    }
  };

  const input = "min-h-16 w-full rounded-xl border-2 bg-card px-4 text-center text-4xl font-bold";
  return (
    <div className="space-y-5">
      {msg ? msg.ok ? <Success>{msg.t}</Success> : <ErrorBox>{msg.t}</ErrorBox> : null}
      {!kind ? (
        <>
          <h2 className="text-2xl font-bold">O que você mediu?</h2>
          <div className="grid grid-cols-2 gap-2">
            {VITAL_FORM.map((f) => (
              <button
                key={f.k}
                className="press min-h-20 rounded-2xl border-2 bg-card text-xl font-bold"
                onClick={() => {
                  setKind(f);
                  setVal(String(f.start));
                  setVal2(f.start2 ? String(f.start2) : "");
                }}
              >
                {VITAL_LABEL[f.k]}
              </button>
            ))}
          </div>
          {isNativeApp() ? (
            <BigButton variant="outline" onClick={() => void sync()}>
              <RefreshCw aria-hidden /> Trazer medições do celular
            </BigButton>
          ) : null}
        </>
      ) : (
        <div className="space-y-4">
          <h2 className="text-2xl font-bold">
            {VITAL_LABEL[kind.k]} ({kind.unit})
          </h2>
          {kind.k === "pressao" ? (
            <div className="grid grid-cols-2 gap-3">
              <label className="text-lg font-bold">
                Máxima
                <input
                  className={input}
                  inputMode="numeric"
                  value={val}
                  onChange={(e) => setVal(e.target.value)}
                />
              </label>
              <label className="text-lg font-bold">
                Mínima
                <input
                  className={input}
                  inputMode="numeric"
                  value={val2}
                  onChange={(e) => setVal2(e.target.value)}
                />
              </label>
            </div>
          ) : (
            <input
              aria-label={VITAL_LABEL[kind.k]}
              className={input}
              inputMode="decimal"
              value={val}
              onChange={(e) => setVal(e.target.value)}
            />
          )}
          <BigButton variant="secondary" loading={save.isPending} onClick={() => void salvar()}>
            <Check aria-hidden /> Salvar
          </BigButton>
          <BigButton variant="outline" onClick={() => setKind(null)}>
            Voltar
          </BigButton>
        </div>
      )}
      <DataState q={list}>
        <ul className="space-y-2">
          {(list.data ?? []).slice(0, 8).map((r) => (
            <li key={r.id} className="rounded-xl border-2 bg-card p-3 text-lg">
              <b>{VITAL_LABEL[r.tipo]}:</b> {r.valor}
              {r.valor2 != null ? `/${r.valor2}` : ""} {r.unidade}
              <span className="block text-base text-muted-foreground">
                {new Date(r.medido_em).toLocaleString("pt-BR", {
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
                {r.origem !== "manual" ? " · do celular" : ""}
              </span>
            </li>
          ))}
        </ul>
      </DataState>
    </div>
  );
}

/** Junta as linhas do mesmo registro (entry_id) — um cartão por vez que a pessoa anotou. */
function groupEntries(rows: SymptomRow[]) {
  const map = new Map<string, SymptomRow[]>();
  for (const r of rows) {
    const k = r.entry_id ?? r.id;
    map.set(k, [...(map.get(k) ?? []), r]);
  }
  return [...map.entries()]
    .map(([key, items]) => ({ key, items, at: items[0]?.logged_at ?? "" }))
    .sort((a, b) => b.at.localeCompare(a.at));
}

function Historico() {
  const sym = useList<SymptomRow>("symptom_logs", { order: "logged_at", limit: 200 });
  const { remove } = useSave("symptom_logs");
  const since = Date.now() - 30 * 86400000;
  const rows = sym.data ?? [];
  const recent = rows.filter((s) => new Date(s.logged_at).getTime() > since);
  const counts = recent.reduce<Record<string, number>>(
    (a, s) => ({ ...a, [s.symptom]: (a[s.symptom] ?? 0) + 1 }),
    {},
  );
  const top = Object.entries(counts)
    .filter(([k]) => k !== WELL)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);
  const entries = groupEntries(rows);
  return (
    <DataState q={sym}>
      <div className="space-y-4">
        {top.length ? (
          <section className="mod-tint rounded-2xl border-2 mod-edge p-4">
            <h2 className="text-xl font-bold">Para conversar com o médico</h2>
            <ul className="mt-2 list-disc pl-6 text-lg">
              {top.map(([k, n]) => (
                <li key={k}>
                  {k}: {n} vez(es) nos últimos 30 dias
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <p className="text-xl">Nenhuma anotação ainda.</p>
        )}
        <ul className="space-y-3">
          {entries.map(({ key, items, at }) => {
            const g = items.find((i) => i.latitude != null && i.longitude != null);
            return (
              <li key={key} className="space-y-2 rounded-2xl border-2 bg-card p-3 text-lg">
                <p className="text-base font-bold text-muted-foreground first-letter:uppercase">
                  {fmtWhen(new Date(at))}
                </p>
                <ul className="space-y-1">
                  {items.map((s) => (
                    <li key={s.id}>
                      <b>{s.symptom}</b>
                      {s.intensity ? ` — ${s.intensity}/10` : ""}
                    </li>
                  ))}
                </ul>
                {items[0]?.body_region ? <p>Onde: {items[0].body_region}</p> : null}
                {items[0]?.factors?.length ? <p>{items[0].factors.join(", ")}</p> : null}
                <div className="grid grid-cols-2 gap-2">
                  {g ? (
                    <a
                      href={`https://www.google.com/maps?q=${g.latitude},${g.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                      className="press flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 font-bold"
                    >
                      <MapPin className="size-6" aria-hidden /> Ver no mapa
                    </a>
                  ) : (
                    <span />
                  )}
                  <button
                    aria-label="Apagar esta anotação"
                    className="press flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 font-bold"
                    onClick={() => {
                      if (!confirm("Apagar esta anotação?")) return;
                      for (const s of items) void remove.mutateAsync(s.id);
                    }}
                  >
                    <Trash2 className="size-6" aria-hidden /> Apagar
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        <Link to="/como-estou" search={{ v: "sentir" }} className={bigBtn("primary")}>
          Anotar como estou
        </Link>
      </div>
    </DataState>
  );
}
