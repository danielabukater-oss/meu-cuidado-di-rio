import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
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
  ChevronDown,
  ChevronUp,
  Pencil,
  Filter,
  X,
} from "lucide-react";
import { BigButton, ErrorBox, Screen, Success, bigBtn } from "@/components/big-ui";
import { ModuleTabs, ReportTabLabel, tabCls } from "@/components/module-tabs";
import { ReportView } from "@/components/area-report";
import { DataState } from "@/components/data-state";
import { VoiceWizard, type WizardStep } from "@/components/voice-wizard";
import { isMissing, useList, useSave } from "@/lib/db";
import { logEvent } from "@/lib/logger";
import { addDays, dayKey } from "@/lib/med-schedule";
import { brDate } from "@/lib/med-doses";
import type { VitalRep } from "@/lib/reports";
import {
  NOT_DIAGNOSIS,
  WELL,
  countBy,
  editPlan,
  entryRows,
  filterRows,
  groupByDay,
  groupEntries,
  intensityLabel,
  pairKey,
  pairsOf,
  symptomReport,
  type Entry,
  type IntRange,
  type SymFilters,
  type SymRow,
} from "@/lib/symptom-report";
import { AGO, hhmm, resolveWhen, whenFromDate, whenText, type When } from "@/lib/symptom-when";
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
  { k: WELL, e: "😊", aliases: ["bem", "tudo bem", "otimo", "otima", "nada"] },
];
const SYM_NAMES = SYMPTOMS.map((s) => s.k);
/** Sintomas que podem ser grave: mostrar atalho para o SOS. */
const ALERT = ["Dor no peito", "Falta de ar"];
const REGIONS = ["Cabeça", "Peito", "Barriga", "Costas", "Braços", "Pernas", "Pés", "Corpo todo"];
const FACTORS = [
  "Fiquei nervoso",
  "Dormi mal",
  "Fiz esforço",
  "Comi diferente",
  "Esqueci remédio",
  "Calor ou frio",
];
/** Rosto para 0 a 10. */
const FACES = ["😀", "🙂", "🙂", "🙂", "😐", "😐", "😕", "😟", "😣", "😖", "😫"];

type SymptomRow = SymRow & { id: string };
type VitalRow = VitalReading & { id: string };

const chipCls = (on: boolean) =>
  `press flex min-h-16 items-center justify-center gap-1 rounded-2xl border-2 p-2 text-lg font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;
const smallChip = (on: boolean) =>
  `press flex min-h-14 items-center justify-center gap-1 rounded-xl border-2 px-2 text-lg font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;
const inputCls = "min-h-14 w-full rounded-xl border-2 border-input bg-card px-3 text-lg";
const toggleIn = (xs: string[], x: string) =>
  xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x];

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
              ["sentir", "Se sentindo", Smile],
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
        <Relatorio />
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

// ---------- Se sentindo: anotar (novo) ou editar um registro ----------

type Draft = {
  syms: string[];
  regions: string[];
  factors: string[];
  /** Intensidade por par sintoma × região (pairKey). */
  ints: Record<string, number>;
  /** Intensidade usada nos pares ainda não ajustados. */
  def: number;
  note: string;
  when: When;
};

const emptyDraft = (): Draft => ({
  syms: [],
  regions: [],
  factors: [],
  ints: {},
  def: 5,
  note: "",
  when: { mode: "ago", min: 0 },
});

function draftFrom(e: Entry, now: Date): Draft {
  const ints: Record<string, number> = {};
  for (const i of e.items)
    if (i.intensity != null)
      ints[pairKey({ symptom: i.symptom, region: i.body_region ?? null })] = i.intensity;
  return {
    syms: e.symptoms,
    regions: e.regions,
    factors: e.factors,
    ints,
    def: e.max ?? 5,
    note: e.note,
    when: whenFromDate(new Date(e.at), now),
  };
}

function Sentir({ voz, onWizard }: { voz: boolean; onWizard: (open: boolean) => void }) {
  const [ok, setOk] = useState<string | null>(null);
  const [wizard, setWizardState] = useState(voz);
  const setWizard = (open: boolean) => {
    setWizardState(open);
    onWizard(open);
  };
  useEffect(() => {
    if (voz) setWizard(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voz]);

  if (ok)
    return (
      <div className="space-y-4">
        <Success>{ok}</Success>
        <BigButton variant="outline" onClick={() => setOk(null)}>
          Anotar outra coisa
        </BigButton>
        <Link to="/como-estou" search={{ v: "historico" }} className={bigBtn("outline")}>
          <History aria-hidden /> Ver o histórico
        </Link>
      </div>
    );
  return <SymptomForm wizard={wizard} setWizard={setWizard} onDone={setOk} />;
}

/** Formulário de "Se sentindo". Sem `initial` cria um registro; com `initial` edita aquele. */
function SymptomForm({
  initial,
  wizard = false,
  setWizard,
  onDone,
  onCancel,
}: {
  initial?: Entry;
  wizard?: boolean;
  setWizard?: (open: boolean) => void;
  onDone: (msg: string) => void;
  onCancel?: () => void;
}) {
  const { upsert, remove } = useSave("symptom_logs");
  const [d, setD] = useState<Draft>(() =>
    initial ? draftFrom(initial, new Date()) : emptyDraft(),
  );
  const dRef = useRef(d);
  const patch = (p: Partial<Draft> | ((x: Draft) => Partial<Draft>)) => {
    const next = { ...dRef.current, ...(typeof p === "function" ? p(dRef.current) : p) };
    dRef.current = next;
    setD(next);
  };
  const [err, setErr] = useState(false);
  const [busy, setBusy] = useState(false);
  const { geo, ask } = useGeo();

  const onlyWell = d.syms.length === 1 && d.syms[0] === WELL;
  const hasAlert = d.syms.some((n) => ALERT.includes(n));
  const real = d.syms.filter((s) => s !== WELL);
  const pairs = pairsOf(real, d.regions);
  const intOf = (k: string, dr: Draft = d) => dr.ints[k] ?? dr.def;

  // Pede a localização na primeira escolha de um registro novo (sem travar se negar).
  useEffect(() => {
    if (!initial && d.syms.length && geo.st === "idle") ask();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.syms.length]);

  const toggleSym = (k: string) =>
    patch((x) => {
      if (x.syms.includes(k)) return { syms: x.syms.filter((s) => s !== k) };
      // "Estou bem" não combina com sintomas.
      if (k === WELL) return { syms: [WELL], regions: [] };
      return { syms: [...x.syms.filter((s) => s !== WELL), k] };
    });
  const setInt = (k: string, n: number) =>
    patch((x) => ({ ints: { ...x.ints, [k]: Math.min(10, Math.max(0, n)) } }));
  const setAll = (n: number) => {
    const v = Math.min(10, Math.max(0, n));
    patch({ def: v, ints: {} });
  };

  const salvar = async () => {
    const cur = dRef.current;
    if (!cur.syms.length) return;
    setErr(false);
    setBusy(true);
    const old = initial?.items ?? [];
    const realNow = cur.syms.filter((s) => s !== WELL);
    const picks = [
      ...(cur.syms.includes(WELL) ? [{ symptom: WELL, region: null, intensity: null }] : []),
      ...pairsOf(realNow, cur.regions).map((p) => ({ ...p, intensity: intOf(pairKey(p), cur) })),
    ];
    // Reaproveita o id da linha antiga do mesmo sintoma × região (editar não duplica).
    const ids = picks.map(
      (p) =>
        old.find((o) => o.symptom === p.symptom && (o.body_region ?? null) === p.region)?.id ??
        crypto.randomUUID(),
    );
    let n = 0;
    const oldGeo = old.find((o) => o.latitude != null && o.longitude != null);
    const geoCols = oldGeo
      ? {
          latitude: oldGeo.latitude ?? null,
          longitude: oldGeo.longitude ?? null,
          accuracy_m: oldGeo.accuracy_m ?? null,
        }
      : geo.st === "ok"
        ? { latitude: geo.lat, longitude: geo.lon, accuracy_m: geo.acc }
        : {};
    const at = resolveWhen(cur.when, new Date());
    const rows = entryRows(
      old.find((o) => o.entry_id)?.entry_id ?? crypto.randomUUID(),
      picks,
      { factors: cur.factors, note: cur.note, logged_at: at.toISOString() },
      () => ids[n++] ?? crypto.randomUUID(),
      geoCols,
    );
    const plan = editPlan(old, rows);
    try {
      try {
        await upsert.mutateAsync({ onConflict: "id", rows: plan.upsert });
      } catch (e) {
        // Banco ainda sem as colunas novas: salva mesmo assim, sem local nem agrupamento.
        if (isMissing(e) || /column|entry_id|latitude/i.test(String((e as Error)?.message)))
          await upsert.mutateAsync({
            onConflict: "id",
            rows: plan.upsert.map(
              ({ entry_id: _e, latitude: _la, longitude: _lo, accuracy_m: _a, ...r }) => r,
            ),
          });
        else throw e;
      }
      for (const id of plan.remove) await remove.mutateAsync(id);
      void logEvent(
        "info",
        initial ? "Ação: registro editado em Como estou" : "Ação: registro em Como estou",
      );
      onDone(
        initial
          ? `Registro corrigido (${whenText(at)}).`
          : picks.length > 1
            ? `Anotado! ${cur.syms.length} sintoma(s) em ${whenText(at)}.`
            : `Anotado em ${whenText(at)}. Obrigado por contar.`,
      );
      if (!initial) patch(emptyDraft());
    } catch {
      setErr(true);
    } finally {
      setBusy(false);
    }
  };

  // Assistente por voz (só para anotar um registro novo).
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
      ask: "De zero a dez, quanto está forte?",
      when: () => !(dRef.current.syms.length === 1 && dRef.current.syms[0] === WELL),
      show: (v) => `${v} de 10`,
      check: (v) =>
        typeof v === "number" && v >= 0 && v <= 10 ? undefined : "Fale um número de zero a dez.",
    },
    {
      id: "onde",
      kind: "multi",
      optional: true,
      ask: "Em que parte do corpo? Pode falar mais de uma. Se não precisar, diga pular.",
      when: () => !dRef.current.syms.includes(WELL),
      options: REGIONS.map((r) => ({ value: r, label: r })),
    },
    {
      id: "quando",
      kind: "choice",
      ask: "Começou agora, há quinze minutos, meia hora, uma, duas ou três horas, ou ontem?",
      options: [
        ...AGO.map((w) => ({ value: `ago:${w.min}`, label: w.label, aliases: [...w.aliases] })),
        { value: "ontem", label: "Ontem", aliases: ["ontem", "ontem a noite"] },
      ],
    },
  ];
  const onValue = (id: string, v: unknown) => {
    if (id === "sintomas" && Array.isArray(v)) {
      const list = v.map(String);
      patch({
        syms: list.includes(WELL) && list.length > 1 ? list.filter((x) => x !== WELL) : list,
        ints: {},
      });
    }
    if (id === "forca" && typeof v === "number") setAll(v);
    if (id === "onde") patch({ regions: Array.isArray(v) ? v.map(String) : v ? [String(v)] : [] });
    if (id === "quando") {
      const s = String(v);
      patch({
        when: s.startsWith("ago:")
          ? { mode: "ago", min: Number(s.slice(4)) }
          : { mode: "day", day: "ontem", time: hhmm(new Date()) },
      });
    }
  };

  const symChips = [...SYM_NAMES, ...d.syms.filter((s) => !SYM_NAMES.includes(s))];
  const regChips = [...REGIONS, ...d.regions.filter((s) => !REGIONS.includes(s))];
  const facChips = [...FACTORS, ...d.factors.filter((s) => !FACTORS.includes(s))];
  const at = resolveWhen(d.when, new Date());

  return (
    <div className="space-y-6">
      {initial ? (
        <h2 className="text-2xl font-bold">Corrigir o registro</h2>
      ) : wizard && setWizard ? (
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
      ) : setWizard ? (
        <BigButton className="min-h-16 text-xl" onClick={() => setWizard(true)}>
          <Mic aria-hidden /> Contar falando
        </BigButton>
      ) : null}

      <section className="space-y-2">
        <h2 className="text-2xl font-bold">O que você sente?</h2>
        <p className="text-lg">Pode tocar em mais de um.</p>
        <div className="grid grid-cols-2 gap-2">
          {symChips.map((k) => {
            const e = SYMPTOMS.find((s) => s.k === k)?.e;
            const on = d.syms.includes(k);
            return (
              <button
                key={k}
                type="button"
                aria-pressed={on}
                className={chipCls(on)}
                onClick={() => toggleSym(k)}
              >
                {e ? (
                  <span className="mr-1 text-2xl" aria-hidden>
                    {e}
                  </span>
                ) : null}
                {k}
                {on ? " ✓" : ""}
              </button>
            );
          })}
        </div>
        <OtherInput
          label="Outro sintoma"
          placeholder="Ex.: coceira, formigamento"
          onAdd={(t) =>
            patch((x) => ({ syms: [...x.syms.filter((s) => s !== WELL && s !== t), t] }))
          }
        />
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

      {real.length ? (
        <section className="space-y-2">
          <h2 className="text-2xl font-bold">Onde? (se quiser)</h2>
          <p className="text-lg">Pode tocar em mais de um.</p>
          <div className="grid grid-cols-2 gap-2">
            {regChips.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={d.regions.includes(r)}
                className={chipCls(d.regions.includes(r))}
                onClick={() => patch((x) => ({ regions: toggleIn(x.regions, r) }))}
              >
                {r}
              </button>
            ))}
          </div>
          <OtherInput
            label="Outro lugar"
            placeholder="Ex.: ombro, mão"
            onAdd={(t) => patch((x) => ({ regions: [...x.regions.filter((s) => s !== t), t] }))}
          />
        </section>
      ) : null}

      {pairs.length ? (
        <section className="space-y-3">
          <h2 className="text-2xl font-bold">Quanto está forte? (0 a 10)</h2>
          {pairs.length > 1 ? (
            <div className="space-y-2 rounded-2xl border-2 bg-card p-3">
              <p className="text-lg font-bold">Igual para todos</p>
              <IntStepper value={d.def} name="todos" onChange={setAll} />
            </div>
          ) : null}
          {pairs.map((p) => {
            const k = pairKey(p);
            const name = p.region ? `${p.symptom} — ${p.region}` : p.symptom;
            return (
              <div key={k} className="space-y-2 rounded-2xl border-2 bg-card p-3">
                <p className="text-xl font-bold">{name}</p>
                <IntStepper value={intOf(k)} name={name} onChange={(n) => setInt(k, n)} />
              </div>
            );
          })}
        </section>
      ) : null}

      {real.length && !onlyWell ? (
        <section className="space-y-2">
          <h2 className="text-2xl font-bold">Aconteceu algo? (se quiser)</h2>
          <p className="text-lg">Pode tocar em mais de um.</p>
          <div className="grid grid-cols-2 gap-2">
            {facChips.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={d.factors.includes(f)}
                className={chipCls(d.factors.includes(f))}
                onClick={() => patch((x) => ({ factors: toggleIn(x.factors, f) }))}
              >
                {f}
              </button>
            ))}
          </div>
          <OtherInput
            label="Outra situação"
            placeholder="Ex.: discussão, viagem"
            onAdd={(t) => patch((x) => ({ factors: [...x.factors.filter((s) => s !== t), t] }))}
          />
        </section>
      ) : null}

      {d.syms.length ? (
        <WhenPicker when={d.when} onChange={(w) => patch({ when: w })} at={at} />
      ) : null}

      {d.syms.length ? (
        <label className="block space-y-1 text-lg font-bold">
          Observação (se quiser)
          <textarea
            className="min-h-24 w-full rounded-xl border-2 border-input bg-card p-3 text-lg font-normal"
            value={d.note}
            maxLength={500}
            onChange={(e) => patch({ note: e.target.value })}
          />
        </label>
      ) : null}

      {d.syms.length && !initial ? (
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
      ) : null}

      {err ? <ErrorBox>Não consegui salvar. Tente de novo.</ErrorBox> : null}
      {d.syms.length ? (
        <BigButton variant="secondary" loading={busy} onClick={() => void salvar()}>
          <Check aria-hidden />{" "}
          {initial
            ? "Salvar correção"
            : `Salvar${d.syms.length > 1 ? ` ${d.syms.length} sintomas` : ""}`}
        </BigButton>
      ) : null}
      {onCancel ? (
        <BigButton variant="outline" onClick={onCancel}>
          Voltar sem mudar
        </BigButton>
      ) : null}
      <p className="text-base text-muted-foreground">
        Isto não é diagnóstico. Leve suas anotações para conversar com o médico.
      </p>
    </div>
  );
}

function IntStepper({
  value,
  name,
  onChange,
}: {
  value: number;
  name: string;
  onChange: (n: number) => void;
}) {
  return (
    <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3">
      <BigButton
        variant="outline"
        aria-label={`Menos forte: ${name}`}
        disabled={value <= 0}
        onClick={() => onChange(value - 1)}
      >
        <Minus aria-hidden />
      </BigButton>
      <p className="text-center" aria-live="polite">
        <span className="block text-5xl" aria-hidden>
          {FACES[value] ?? FACES[5]}
        </span>
        <span className="text-2xl font-bold">{value} de 10</span>
        <span className="block text-lg">{intensityLabel(value)}</span>
      </p>
      <BigButton
        variant="outline"
        aria-label={`Mais forte: ${name}`}
        disabled={value >= 10}
        onClick={() => onChange(value + 1)}
      >
        <Plus aria-hidden />
      </BigButton>
    </div>
  );
}

/** Botão "Outro" que abre um campo para escrever e acrescentar à lista. */
function OtherInput({
  label,
  placeholder,
  onAdd,
}: {
  label: string;
  placeholder: string;
  onAdd: (t: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [t, setT] = useState("");
  if (!open)
    return (
      <button type="button" className={chipCls(false) + " w-full"} onClick={() => setOpen(true)}>
        <Plus className="size-6" aria-hidden /> Outro
      </button>
    );
  const add = () => {
    const v = t.trim().replace(/\s+/g, " ");
    if (!v) return;
    onAdd(v.charAt(0).toUpperCase() + v.slice(1));
    setT("");
    setOpen(false);
  };
  return (
    <div className="space-y-2 rounded-2xl border-2 bg-card p-3">
      <label className="block text-lg font-bold">
        {label}
        <input
          className={inputCls}
          value={t}
          maxLength={60}
          placeholder={placeholder}
          autoFocus
          onChange={(e) => setT(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <BigButton variant="secondary" disabled={!t.trim()} onClick={add}>
          <Check aria-hidden /> Acrescentar
        </BigButton>
        <BigButton variant="outline" onClick={() => setOpen(false)}>
          <X aria-hidden /> Cancelar
        </BigButton>
      </div>
    </div>
  );
}

function WhenPicker({ when, onChange, at }: { when: When; onChange: (w: When) => void; at: Date }) {
  const now = new Date();
  const today = dayKey(now);
  const dayMode = when.mode === "day" ? when : null;
  const custom = dayMode && dayMode.day !== "hoje" && dayMode.day !== "ontem";
  const setDay = (day: string) => onChange({ mode: "day", day, time: dayMode?.time ?? hhmm(now) });
  return (
    <section className="space-y-3">
      <h2 className="flex items-center gap-2 text-2xl font-bold">
        <Clock className="size-7" aria-hidden /> Quando?
      </h2>
      <div role="group" aria-label="Há quanto tempo" className="grid grid-cols-3 gap-2">
        {AGO.map((w) => {
          const on = when.mode === "ago" && when.min === w.min;
          return (
            <button
              key={w.min}
              type="button"
              aria-pressed={on}
              className={smallChip(on)}
              onClick={() => onChange({ mode: "ago", min: w.min })}
            >
              {w.label}
            </button>
          );
        })}
      </div>
      <div role="group" aria-label="Dia" className="grid grid-cols-3 gap-2">
        <button
          type="button"
          aria-pressed={dayMode?.day === "hoje"}
          className={smallChip(dayMode?.day === "hoje")}
          onClick={() => setDay("hoje")}
        >
          Hoje
        </button>
        <button
          type="button"
          aria-pressed={dayMode?.day === "ontem"}
          className={smallChip(dayMode?.day === "ontem")}
          onClick={() => setDay("ontem")}
        >
          Ontem
        </button>
        <button
          type="button"
          aria-pressed={!!custom}
          className={smallChip(!!custom)}
          onClick={() => setDay(custom ? dayMode.day : addDays(today, -2))}
        >
          Outro dia
        </button>
      </div>
      {dayMode ? (
        <div className="grid grid-cols-2 gap-2">
          {custom ? (
            <label className="text-lg font-bold">
              Dia
              <input
                type="date"
                className={inputCls}
                value={dayMode.day}
                max={today}
                onChange={(e) => e.target.value && setDay(e.target.value)}
              />
            </label>
          ) : null}
          <label className={`text-lg font-bold ${custom ? "" : "col-span-2"}`}>
            Hora
            <input
              type="time"
              className={inputCls}
              value={dayMode.time}
              onChange={(e) => e.target.value && onChange({ ...dayMode, time: e.target.value })}
            />
          </label>
        </div>
      ) : null}
      <p className="text-xl font-bold">Vai ficar: {whenText(at)}</p>
    </section>
  );
}

// ---------- Histórico: cartões por dia (como no Histórico dos remédios) ----------

const HIST_PERIODS = [
  { days: 7, label: "7 dias" },
  { days: 30, label: "30 dias" },
  { days: 90, label: "3 meses" },
];

function Historico() {
  const today = dayKey(new Date());
  const [days, setDays] = useState(30);
  const from = addDays(today, -(days - 1));
  const sym = useList<SymptomRow>("symptom_logs", {
    order: "logged_at",
    all: true,
    filters: [{ col: "logged_at", op: "gte", val: `${from}T00:00` }],
  });
  const { remove } = useSave("symptom_logs");
  const [openDays, setOpenDays] = useState<Record<string, boolean>>({});
  const [editing, setEditing] = useState<Entry | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const rows = useMemo(
    () => (sym.data ?? []).filter((r) => dayKey(new Date(r.logged_at)) >= from),
    [sym.data, from],
  );
  const groups = groupByDay(groupEntries(rows), today);
  const top = countBy(rows, (r) => r.symptom).slice(0, 3);
  const isOpen = (k: string, i: number) => openDays[k] ?? i === 0;

  if (editing)
    return (
      <SymptomForm
        initial={editing}
        onDone={(t) => {
          setEditing(null);
          setMsg(t);
        }}
        onCancel={() => setEditing(null)}
      />
    );

  return (
    <DataState q={sym}>
      <div className="space-y-4">
        <div role="group" aria-label="Período" className="grid grid-cols-3 gap-2">
          {HIST_PERIODS.map((p) => (
            <button
              key={p.days}
              type="button"
              aria-pressed={p.days === days}
              className={smallChip(p.days === days)}
              onClick={() => setDays(p.days)}
            >
              {p.label}
            </button>
          ))}
        </div>
        {msg ? <Success>{msg}</Success> : null}
        {top.length ? (
          <section className="mod-tint rounded-2xl border-2 mod-edge p-4">
            <h2 className="text-xl font-bold">Para conversar com o médico</h2>
            <ul className="mt-2 list-disc pl-6 text-lg">
              {top.map((t) => (
                <li key={t.label}>
                  {t.label}: {t.n} vez(es) de {brDate(from).slice(0, 5)} até hoje
                  {t.avg ? `, média ${String(t.avg).replace(".", ",")}/10` : ""}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {groups.length === 0 ? <p className="text-xl">Nenhuma anotação neste período.</p> : null}
        {groups.map((day, i) => {
          const open = isOpen(day.date, i);
          return (
            <section key={day.date} className="rounded-2xl border-2 bg-card">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpenDays({ ...openDays, [day.date]: !open })}
                className="press flex w-full items-center gap-3 p-4 text-left"
              >
                <span className="min-w-0 flex-1 space-y-1">
                  <span className="block text-xl font-bold">{day.title}</span>
                  <span className="block text-lg">
                    {day.entries.length} registro(s)
                    {day.max != null ? ` · mais forte ${day.max}/10` : ""}
                  </span>
                </span>
                {open ? (
                  <ChevronUp className="size-8 shrink-0" aria-hidden />
                ) : (
                  <ChevronDown className="size-8 shrink-0" aria-hidden />
                )}
              </button>
              {open ? (
                <ul className="space-y-2 px-3 pb-3">
                  {day.entries.map((e) => (
                    <EntryCard
                      key={e.key}
                      e={e}
                      onEdit={() => {
                        setMsg(null);
                        setEditing(e);
                      }}
                      onRemove={() => {
                        if (!confirm("Apagar este registro?")) return;
                        for (const s of e.items) void remove.mutateAsync(s.id);
                      }}
                    />
                  ))}
                </ul>
              ) : null}
            </section>
          );
        })}
        <Link to="/como-estou" search={{ v: "sentir" }} className={bigBtn("primary")}>
          <Smile aria-hidden /> Se sentindo
        </Link>
      </div>
    </DataState>
  );
}

function EntryCard({
  e,
  onEdit,
  onRemove,
}: {
  e: Entry;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const g = e.items.find((i) => i.latitude != null && i.longitude != null);
  const btn =
    "press flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 text-lg font-bold";
  return (
    <li className="space-y-2 rounded-xl border-2 p-3 text-lg">
      <p className="text-xl font-bold">{hhmm(new Date(e.at)).replace(":", "h")}</p>
      <ul className="space-y-1">
        {e.symptoms.map((s) => {
          const items = e.items.filter((i) => i.symptom === s);
          return (
            <li key={s}>
              <b>{s}</b>
              {items.some((i) => i.body_region || i.intensity != null) ? (
                <ul className="pl-4">
                  {items.map((i) => (
                    <li key={i.id}>
                      {i.body_region ? `${i.body_region}: ` : ""}
                      {i.intensity != null
                        ? `${i.intensity}/10 (${intensityLabel(i.intensity)})`
                        : ""}
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
      {e.factors.length ? <p>Junto com: {e.factors.join(", ")}</p> : null}
      {e.note ? <p>Observação: {e.note}</p> : null}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={btn} onClick={onEdit}>
          <Pencil className="size-6" aria-hidden /> Editar
        </button>
        <button type="button" aria-label="Apagar este registro" className={btn} onClick={onRemove}>
          <Trash2 className="size-6" aria-hidden /> Apagar
        </button>
        {g ? (
          <a
            href={`https://www.google.com/maps?q=${g.latitude},${g.longitude}`}
            target="_blank"
            rel="noreferrer"
            className={`${btn} col-span-2`}
          >
            <MapPin className="size-6" aria-hidden /> Ver no mapa
          </a>
        ) : null}
      </div>
    </li>
  );
}

// ---------- Relatório: filtros combináveis + gráficos ----------

const INT_OPTS: { v: IntRange; label: string }[] = [
  { v: "all", label: "Todas" },
  { v: "0-3", label: "Leve (0–3)" },
  { v: "4-6", label: "Moderada (4–6)" },
  { v: "7-10", label: "Forte (7–10)" },
];

function Relatorio() {
  const now = useMemo(() => new Date(), []);
  const today = dayKey(now);
  const [f, setF] = useState<SymFilters>({
    from: addDays(today, -29),
    to: today,
    symptoms: [],
    regions: [],
    factors: [],
    intensity: "all",
  });
  const [more, setMore] = useState(false);
  // Busca desde 30 dias antes do início (para a comparação 7 × 30 dias).
  const loadFrom = [f.from, addDays(today, -29)].sort()[0] ?? f.from;
  const sym = useList<SymptomRow>("symptom_logs", {
    order: "logged_at",
    all: true,
    filters: [{ col: "logged_at", op: "gte", val: `${loadFrom}T00:00` }],
  });
  const vit = useList<VitalRep & { id: string }>("vital_signs", {
    order: "medido_em",
    all: true,
    filters: [{ col: "medido_em", op: "gte", val: `${f.from}T00:00` }],
  });
  const rows = useMemo(() => sym.data ?? [], [sym.data]);
  const report = useMemo(
    () => symptomReport(rows, vit.data ?? [], f, now),
    [rows, vit.data, f, now],
  );
  const regionCounts = countBy(filterRows(rows, f), (r) => r.body_region);
  const opts = (base: string[], got: string[]) => [
    ...base,
    ...[...new Set(got)].filter((x) => x && !base.includes(x)).sort(),
  ];
  const symOpts = opts(
    SYM_NAMES.filter((s) => s !== WELL),
    rows.map((r) => r.symptom).filter((s) => s !== WELL),
  );
  const regOpts = opts(
    REGIONS,
    rows.map((r) => r.body_region ?? ""),
  );
  const facOpts = opts(
    FACTORS,
    rows.flatMap((r) => r.factors ?? []),
  );
  const n =
    (f.symptoms.length ? 1 : 0) +
    (f.regions.length ? 1 : 0) +
    (f.factors.length ? 1 : 0) +
    (f.intensity !== "all" ? 1 : 0);

  const multi = (
    title: string,
    all: string,
    list: string[],
    sel: string[],
    set: (x: string[]) => void,
  ) => (
    <fieldset className="space-y-2">
      <legend className="text-lg font-bold">{title}</legend>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          aria-pressed={!sel.length}
          className={smallChip(!sel.length)}
          onClick={() => set([])}
        >
          {all}
        </button>
        {list.map((x) => (
          <button
            key={x}
            type="button"
            aria-pressed={sel.includes(x)}
            className={smallChip(sel.includes(x))}
            onClick={() => set(toggleIn(sel, x))}
          >
            {x}
          </button>
        ))}
      </div>
    </fieldset>
  );

  const filters = (
    <section className="space-y-3 rounded-2xl border-2 bg-card p-3" aria-label="Filtros">
      <div role="group" aria-label="Período" className="grid grid-cols-3 gap-2">
        {HIST_PERIODS.map((p) => {
          const fromK = addDays(today, -(p.days - 1));
          const on = f.from === fromK && f.to === today;
          return (
            <button
              key={p.days}
              type="button"
              aria-pressed={on}
              className={smallChip(on)}
              onClick={() => setF({ ...f, from: fromK, to: today })}
            >
              {p.label}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        aria-expanded={more}
        onClick={() => setMore(!more)}
        className="press flex min-h-14 w-full items-center gap-2 rounded-xl border-2 px-3 text-left text-lg font-bold"
      >
        <Filter className="size-6" aria-hidden />
        <span className="flex-1">
          Mais filtros{n ? ` (${n} escolhido${n > 1 ? "s" : ""})` : ""}: datas, sintoma, lugar,
          força e situação
        </span>
        {more ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
      </button>
      {more ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <label className="text-lg font-bold">
              De
              <input
                type="date"
                className={inputCls}
                value={f.from}
                max={f.to}
                onChange={(e) => e.target.value && setF({ ...f, from: e.target.value })}
              />
            </label>
            <label className="text-lg font-bold">
              Até
              <input
                type="date"
                className={inputCls}
                value={f.to}
                min={f.from}
                max={today}
                onChange={(e) => e.target.value && setF({ ...f, to: e.target.value })}
              />
            </label>
          </div>
          {multi("Sintoma", "Todos", symOpts, f.symptoms, (x) => setF({ ...f, symptoms: x }))}
          {multi("Parte do corpo", "Todas", regOpts, f.regions, (x) => setF({ ...f, regions: x }))}
          <fieldset className="space-y-2">
            <legend className="text-lg font-bold">Intensidade</legend>
            <div className="grid grid-cols-2 gap-2">
              {INT_OPTS.map((o) => (
                <button
                  key={o.v}
                  type="button"
                  aria-pressed={f.intensity === o.v}
                  className={smallChip(f.intensity === o.v)}
                  onClick={() => setF({ ...f, intensity: o.v })}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </fieldset>
          {multi("Situação", "Todas", facOpts, f.factors, (x) => setF({ ...f, factors: x }))}
          {n ? (
            <BigButton
              variant="outline"
              onClick={() =>
                setF({ ...f, symptoms: [], regions: [], factors: [], intensity: "all" })
              }
            >
              <X aria-hidden /> Limpar filtros
            </BigButton>
          ) : null}
        </div>
      ) : null}
      <p className="text-base text-muted-foreground">
        Os gráficos e os arquivos usam o período e os filtros escolhidos.
      </p>
    </section>
  );

  return (
    <DataState q={{ isLoading: sym.isLoading || vit.isLoading, error: sym.error ?? vit.error }}>
      <ReportView report={report} extra={filters}>
        <BodyMap counts={regionCounts} />
        <p className="text-base text-muted-foreground">{NOT_DIAGNOSIS}</p>
      </ReportView>
    </DataState>
  );
}

// ---------- Mapa do corpo (frente e costas), mais forte = mais anotado ----------

function BodyMap({ counts }: { counts: { label: string; n: number }[] }) {
  const max = Math.max(1, ...counts.map((c) => c.n));
  const n = (r: string) => counts.find((c) => c.label === r)?.n ?? 0;
  const all = n("Corpo todo");
  const fill = (r: string) => {
    const v = n(r) + all;
    return v ? "var(--mod)" : "var(--muted)";
  };
  const op = (r: string) => {
    const v = n(r) + all;
    return v ? 0.3 + 0.7 * Math.min(1, v / (max + all)) : 1;
  };
  const part = (r: string) => ({
    fill: fill(r),
    fillOpacity: op(r),
    stroke: "currentColor",
    strokeWidth: 1.5,
  });
  const listed = counts.filter((c) => c.n > 0);
  const label = listed.length
    ? `Partes do corpo mais anotadas: ${listed.map((c) => `${c.label} ${c.n} vez(es)`).join(", ")}`
    : "Nenhuma parte do corpo anotada no período";
  const figure = (x: number, back: boolean): ReactNode => (
    <g transform={`translate(${x} 0)`}>
      <circle cx={50} cy={22} r={16} {...part("Cabeça")} />
      {back ? (
        <rect x={32} y={42} width={36} height={62} rx={8} {...part("Costas")} />
      ) : (
        <>
          <rect x={32} y={42} width={36} height={30} rx={8} {...part("Peito")} />
          <rect x={33} y={74} width={34} height={30} rx={8} {...part("Barriga")} />
        </>
      )}
      <rect x={15} y={44} width={14} height={60} rx={7} {...part("Braços")} />
      <rect x={71} y={44} width={14} height={60} rx={7} {...part("Braços")} />
      <rect x={34} y={107} width={14} height={66} rx={7} {...part("Pernas")} />
      <rect x={52} y={107} width={14} height={66} rx={7} {...part("Pernas")} />
      <ellipse cx={41} cy={181} rx={10} ry={6} {...part("Pés")} />
      <ellipse cx={59} cy={181} rx={10} ry={6} {...part("Pés")} />
      <text x={50} y={204} textAnchor="middle" fontSize={14} fontWeight="bold" fill="currentColor">
        {back ? "Costas" : "Frente"}
      </text>
    </g>
  );
  return (
    <section className="space-y-2 rounded-2xl border-2 bg-card p-3">
      <h3 className="text-xl font-bold">Mapa do corpo</h3>
      <svg viewBox="0 0 200 210" className="mx-auto h-64 w-auto" role="img" aria-label={label}>
        {figure(0, false)}
        {figure(100, true)}
      </svg>
      {listed.length ? (
        <ul className="grid grid-cols-2 gap-x-3 text-lg">
          {listed.map((c) => (
            <li key={c.label}>
              <b>{c.label}:</b> {c.n} vez(es)
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-lg text-muted-foreground">Nenhuma parte do corpo anotada no período.</p>
      )}
    </section>
  );
}

// ---------- Medições (sem mudanças) ----------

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
