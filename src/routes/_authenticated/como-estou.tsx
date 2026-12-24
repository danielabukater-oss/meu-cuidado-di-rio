import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { z } from "zod";
import {
  HeartPulse,
  Check,
  Trash2,
  RefreshCw,
  Plus,
  Mic,
  MapPin,
  Clock,
  Siren,
  History,
  ChevronDown,
  ChevronUp,
  Pencil,
  X,
  CalendarRange,
  TriangleAlert,
} from "lucide-react";
import { DeleteButton } from "@/components/delete-button";
import { BigButton, ErrorBox, Screen, Success, bigBtn } from "@/components/big-ui";
import { DataState } from "@/components/data-state";
import { VoiceWizard, type Values, type WizardStep } from "@/components/voice-wizard";
import { More, useFirst } from "@/components/compact";
import { useVoiceHere } from "@/lib/voice-here";
import { fillSymptoms, fillVitals, measuredAt, parseStrength, VITAL_RANGE } from "@/lib/voice-fill";
import { parseMeasure, parsePressure } from "@/lib/voice-tools";
import { isMissing, useList, useSave } from "@/lib/db";
import { logEvent } from "@/lib/logger";
import { useHealthProfile } from "@/lib/health-profile";
import { addDays, dayKey } from "@/lib/med-schedule";
import { dayTitle } from "@/lib/med-doses";
import {
  NOT_DIAGNOSIS,
  WELL,
  editPlan,
  entryRows,
  groupByDay,
  groupEntries,
  INT_MAX,
  INT_MIN,
  clampInt,
  intensityLabel,
  normalizeRows,
  pairKey,
  pairsOf,
  type Entry,
  type SymRow,
} from "@/lib/symptom-report";
import {
  filterSym,
  filterVit,
  historyLines,
  buildSummary,
  inPeriod,
  TONE_DOT,
  symptomKeys,
  vitalKeys,
  vitalSeries,
  VITAL_NAMES,
  type HistFilter,
  normalizePressure,
} from "@/lib/health-history";
import { HeightAsk, HistFilterBar, VitalLine } from "@/components/health-history-ui";
import { HealthTimeline } from "@/components/health-timeline";
import { usePeriod } from "@/components/period-picker";
import { healthTimeline } from "@/lib/health-timeline";
import { forgetReading, syncNow, syncSoon } from "@/lib/health-link";
import { countOf } from "@/lib/health-sync";
import { ALERT, FACTORS, REGIONS, SYMPTOMS, SYM_NAMES } from "@/lib/symptom-options";
import {
  AGO,
  DAY_PARTS,
  hhmm,
  resolveWhen,
  whenFromDate,
  whenSummary,
  whenText,
  type When,
} from "@/lib/symptom-when";
import {
  isNativeApp,
  isDaySummary,
  VITAL_LABEL,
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

/** Rosto para 0 a 5 (0 = sem dor, 5 = muito forte). */
const FACES = ["😀", "🙂", "😐", "😕", "😣", "😫"];

type SymptomRow = SymRow & { id: string };
type VitalRow = VitalReading & { id: string };

const chipCls = (on: boolean) =>
  `press flex min-h-14 items-center justify-center gap-1 rounded-2xl border-2 p-2 text-lg font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;
const smallChip = (on: boolean) =>
  `press flex min-h-14 items-center justify-center gap-1 rounded-xl border-2 px-2 text-lg font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;
const inputCls = "min-h-14 w-full rounded-xl border-2 border-input bg-card px-3 text-lg";
const toggleIn = (xs: string[], x: string) =>
  xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x];

function ComoEstou() {
  const s = Route.useSearch();
  const v = s.v ?? "sentir";
  const [wizardOpen, setWizardOpen] = useState((v === "sentir" || v === "medir") && !!s.voz);
  // O relatório agora fica na área Relatórios (barra de baixo); links antigos vão para lá.
  if (v === "relatorio") return <Navigate to="/relatorios" search={{ p: "como" }} replace />;
  return (
    <Screen title="Como estou" back mod="como" icon={HeartPulse} voice={!wizardOpen}>
      {v === "sentir" ? (
        <Sentir key={s.voz} voz={!!s.voz} onWizard={setWizardOpen} />
      ) : v === "medir" ? (
        <Medir key={s.voz} voz={!!s.voz} onWizard={setWizardOpen} />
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
  def: 3,
  note: "",
  when: { mode: "ago", min: 0 },
});

function draftFrom(e: Entry, now: Date): Draft {
  const ints: Record<string, number> = {};
  for (const i of normalizeRows(e.items))
    if (i.intensity != null)
      ints[pairKey({ symptom: i.symptom, region: i.body_region ?? null })] = i.intensity;
  return {
    syms: e.symptoms,
    regions: e.regions,
    factors: e.factors,
    ints,
    def: e.max == null ? 3 : clampInt(e.max),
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
  useVoiceHere({ to: "/como-estou", v: "sentir", open: () => setWizard(true) });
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
    patch((x) => ({ ints: { ...x.ints, [k]: clampInt(n) } }));
  const setAll = (n: number) => {
    patch({ def: clampInt(n), ints: {} });
  };

  const salvar = async (): Promise<string | undefined> => {
    const cur = dRef.current;
    if (!cur.syms.length) return "Falta dizer o que você está sentindo.";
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
      return undefined;
    } catch {
      setErr(true);
      return "Não consegui salvar. Tente de novo.";
    } finally {
      setBusy(false);
    }
  };

  // Assistente por voz (só para anotar um registro novo).
  const options = SYMPTOMS.map((s) => ({ value: s.k, label: s.k, aliases: s.aliases ?? [] }));
  const regionOptions = REGIONS.map((r) => ({ value: r, label: r }));
  const whenOptions = [
    ...AGO.map((w) => ({ value: `ago:${w.min}`, label: w.label, aliases: [...w.aliases] })),
    { value: "ontem", label: "Ontem", aliases: ["ontem", "ontem a noite"] },
  ];
  const isWell = (v: Values) => {
    const s = v["sintomas"];
    return Array.isArray(s) && s.length === 1 && s[0] === WELL;
  };
  const steps: WizardStep[] = [
    {
      id: "sintomas",
      label: "O que sente",
      words: ["sintoma", "sintomas"],
      kind: "multi",
      ask: "O que você está sentindo? Pode falar mais de um.",
      options,
    },
    {
      id: "forca",
      label: "Força",
      words: ["intensidade", "nota"],
      kind: "number",
      ask: "De zero a cinco, quanto está forte? Zero é nada, cinco é muito forte.",
      when: (v) => !isWell(v),
      // Não disse a força: supõe médio.
      assume: () => 3,
      parse: parseStrength,
      show: (v) => `${v} de 5`,
      check: (v) =>
        typeof v === "number" && v >= INT_MIN && v <= INT_MAX
          ? undefined
          : "Fale um número de zero a cinco.",
    },
    {
      id: "onde",
      label: "Parte do corpo",
      words: ["lugar", "corpo"],
      kind: "multi",
      optional: true,
      ask: "Em que parte do corpo? Pode falar mais de uma.",
      when: (v) => !isWell(v),
      options: regionOptions,
    },
    {
      id: "quando",
      label: "Quando",
      words: ["comecou"],
      kind: "choice",
      initial: "ago:0",
      ask: "Quando começou? Agora, há meia hora, há uma hora, ou ontem?",
      options: whenOptions,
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
    <div className="space-y-3">
      {initial ? (
        <h2 className="text-2xl font-bold">Corrigir o registro</h2>
      ) : wizard && setWizard ? (
        <VoiceWizard
          title="Como estou"
          example="dor nas costas forte desde ontem, e um pouco de tontura."
          steps={steps}
          extract={(t) => fillSymptoms(t, options, regionOptions, whenOptions)}
          onValue={onValue}
          onFinish={async () => {
            const problem = await salvar();
            if (!problem) setWizard(false);
            return problem;
          }}
          onClose={() => setWizard(false)}
        />
      ) : null}

      <section className="space-y-2">
        <h2 className="text-xl font-bold">
          O que você sente? <span className="text-base font-normal">Pode tocar em mais de um.</span>
        </h2>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] gap-2 letrao:grid-cols-2">
          {symChips.map((k) => {
            const e = SYMPTOMS.find((s) => s.k === k)?.e;
            const on = d.syms.includes(k);
            return (
              <button
                key={k}
                type="button"
                aria-pressed={on}
                className={`${chipCls(on)} flex-col !gap-0 !p-1 !text-base leading-tight`}
                onClick={() => toggleSym(k)}
              >
                {e ? (
                  <span className="text-xl" aria-hidden>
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

      {pairs.length ? (
        <section className="space-y-2 rounded-2xl border-2 bg-card p-3">
          <h2 className="text-2xl font-bold">Quanto está forte?</h2>
          <p className="text-lg">0 = nada · 5 = muito forte</p>
          {pairs.length > 2 ? (
            <IntRow label="Todos" value={d.def} name="todos" onChange={setAll} />
          ) : null}
          {pairs.map((p) => {
            const k = pairKey(p);
            const name = p.region ? `${p.symptom} — ${p.region}` : p.symptom;
            return (
              <IntRow
                key={k}
                label={name}
                value={intOf(k)}
                name={name}
                onChange={(n) => setInt(k, n)}
              />
            );
          })}
        </section>
      ) : null}

      {real.length ? (
        <Fold
          title="Onde?"
          summary={d.regions.length ? d.regions.join(", ") : "Toque para escolher (se quiser)"}
        >
          <div className="grid grid-cols-2 gap-2">
            {regChips.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={d.regions.includes(r)}
                className={smallChip(d.regions.includes(r))}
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
        </Fold>
      ) : null}

      {real.length && !onlyWell ? (
        <Fold
          title="Aconteceu algo?"
          summary={d.factors.length ? d.factors.join(", ") : "Toque para escolher (se quiser)"}
        >
          <div className="grid grid-cols-2 gap-2">
            {facChips.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={d.factors.includes(f)}
                className={smallChip(d.factors.includes(f))}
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
        </Fold>
      ) : null}

      {d.syms.length ? (
        <Fold title="Quando?" summary={whenText(at)}>
          <WhenPicker when={d.when} onChange={(w) => patch({ when: w })} at={at} />
        </Fold>
      ) : null}

      {d.syms.length ? (
        <Fold
          title="Observação"
          summary={
            d.note.trim()
              ? d.note.trim().slice(0, 40) + (d.note.trim().length > 40 ? "…" : "")
              : "Toque para escrever (se quiser)"
          }
        >
          <textarea
            aria-label="Observação"
            className="min-h-24 w-full rounded-xl border-2 border-input bg-card p-3 text-lg"
            value={d.note}
            maxLength={500}
            onChange={(e) => patch({ note: e.target.value })}
          />
        </Fold>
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

/**
 * Uma linha por sintoma/lugar: nome e os botões de 0 a 5 lado a lado (curta, para não
 * precisar rolar muito). O rosto e a palavra mostram o escolhido.
 */
function IntRow({
  label,
  value,
  name,
  onChange,
}: {
  label: string;
  value: number;
  name: string;
  onChange: (n: number) => void;
}) {
  const v = clampInt(value);
  const nums = Array.from({ length: INT_MAX - INT_MIN + 1 }, (_, i) => INT_MIN + i);
  return (
    <div className="space-y-1 border-t-2 pt-2 first-of-type:border-t-0">
      <p className="flex flex-wrap items-baseline justify-between gap-x-2 text-lg">
        <span className="font-bold">{label}</span>
        <span aria-live="polite">
          <span aria-hidden>{FACES[v]} </span>
          {v} — {intensityLabel(v)}
        </span>
      </p>
      <div role="group" aria-label={`Força: ${name}`} className="grid grid-cols-6 gap-1">
        {nums.map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={n === v}
            aria-label={`${n} de 5: ${name}`}
            className={`press min-h-14 rounded-xl border-2 text-2xl font-bold ${n === v ? "mod-solid mod-edge" : "bg-card"}`}
            onClick={() => onChange(n)}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Parte que abre e fecha: mostra o título e o que já foi escolhido. */
function Fold({
  title,
  summary,
  children,
  defaultOpen = false,
}: {
  title: string;
  summary: string;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="rounded-2xl border-2 bg-card">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="press flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-xl font-bold">{title}</span>
          <span className="block truncate text-base text-muted-foreground">{summary}</span>
        </span>
        {open ? (
          <ChevronUp className="size-8 shrink-0" aria-hidden />
        ) : (
          <ChevronDown className="size-8 shrink-0" aria-hidden />
        )}
      </button>
      {open ? <div className="space-y-2 px-3 pb-3">{children}</div> : null}
    </section>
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
      <div role="group" aria-label="Há quanto tempo" className="grid grid-cols-3 gap-2">
        {AGO.map((w) => {
          const on = when.mode === "ago" && when.min === w.min;
          return (
            <button
              key={w.min}
              type="button"
              aria-pressed={on}
              className={`${smallChip(on)} !min-h-12 !px-1 !text-base`}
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
          className={`${smallChip(dayMode?.day === "hoje")} !text-base`}
          onClick={() => setDay("hoje")}
        >
          Hoje
        </button>
        <button
          type="button"
          aria-pressed={dayMode?.day === "ontem"}
          className={`${smallChip(dayMode?.day === "ontem")} !text-base`}
          onClick={() => setDay("ontem")}
        >
          Ontem
        </button>
        <button
          type="button"
          aria-pressed={!!custom}
          className={`${smallChip(!!custom)} !px-1 !text-base`}
          onClick={() => setDay(custom ? dayMode.day : addDays(today, -2))}
        >
          Outro dia
        </button>
      </div>
      {dayMode ? (
        <div role="group" aria-label="Parte do dia" className="grid grid-cols-3 gap-2">
          {DAY_PARTS.map((x) => (
            <button
              key={x.time}
              type="button"
              aria-pressed={dayMode.time === x.time}
              className={`${smallChip(dayMode.time === x.time)} !px-1 !text-base`}
              onClick={() => onChange({ ...dayMode, time: x.time })}
            >
              {x.label}
            </button>
          ))}
        </div>
      ) : null}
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
            Hora certa
            <input
              type="time"
              className={inputCls}
              value={dayMode.time}
              onChange={(e) => e.target.value && onChange({ ...dayMode, time: e.target.value })}
            />
          </label>
        </div>
      ) : null}
      <p className="flex items-center gap-2 text-xl font-bold">
        <Clock className="size-6" aria-hidden /> Vai ficar: {whenText(at)}
      </p>
    </section>
  );
}

// ---------- Histórico: período e filtros no topo, resumo e linhas do mais novo ao mais antigo ----------

function Historico() {
  const today = dayKey(new Date());
  const range = usePeriod(today, 30);
  const { from, to } = range;
  const [f, setF] = useState<HistFilter>({ cat: "tudo", keys: [] });
  const [openKey, setOpenKey] = useState<string | null>(null);
  const health = useHealthProfile();
  const height = health.height;
  // Um dia de folga (fuso); o corte certo é feito pelo dia local.
  const gte = `${addDays(from, -1)}T00:00`;
  const sym = useList<SymptomRow>("symptom_logs", {
    order: "logged_at",
    all: true,
    filters: [{ col: "logged_at", op: "gte", val: gte }],
  });
  const vit = useList<VitalRow>("vital_signs", {
    order: "medido_em",
    all: true,
    filters: [{ col: "medido_em", op: "gte", val: gte }],
  });
  const { remove } = useSave("symptom_logs");
  const removeVital = useSave("vital_signs").remove;
  const [editing, setEditing] = useState<Entry | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const allSym = useMemo(
    () => inPeriod(normalizeRows(sym.data ?? []), from, to, (r) => r.logged_at),
    [sym.data, from, to],
  );
  const allVit = useMemo(
    () => inPeriod(vit.data ?? [], from, to, (r) => r.medido_em),
    [vit.data, from, to],
  );
  const vitErr = vit.error && isMissing(vit.error) ? null : vit.error;
  const symChips = symptomKeys(allSym).map((k) => ({ key: k, label: k }));
  const vitChips = vitalKeys(allVit).map((k) => ({ key: k, label: VITAL_NAMES[k] }));
  const fSym = filterSym(allSym, f);
  const fVit = filterVit(allVit, f);
  // Cada grupo com todos os detalhes: eles só aparecem ao tocar na faixa.
  const parts = (f.cat === "tudo" ? (["sentir", "medir"] as const) : [f.cat]).flatMap((cat) => {
    const x = buildSummary(fSym, fVit, { cat, keys: f.keys }, range.days, height);
    return x ? [x] : [];
  });
  const attention = parts.flatMap((x) => x.attention);
  const noted = new Set([
    ...fSym.map((r) => dayKey(new Date(r.logged_at))),
    ...fVit.map((r) => dayKey(new Date(r.medido_em))),
  ]).size;
  const chart = healthTimeline(fSym, fVit, from, to, height);
  const lines = historyLines(groupEntries(fSym), fVit, height);
  const [first, more] = useFirst(lines, 4);
  const unitOf = (k: VitalKind) => VITAL_FORM.find((x) => x.k === k)?.unit ?? "";
  // Só em Medições, para não alongar o resumo geral.
  const needHeight = !height && f.cat === "medir" && fVit.some((r) => r.tipo === "peso");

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
    <div className="space-y-4">
      <section className="space-y-3 rounded-2xl border-2 bg-card p-3">
        {range.node}
        <HistFilterBar f={f} onChange={setF} symptoms={symChips} vitals={vitChips} />
      </section>

      <DataState
        q={{ isLoading: sym.isLoading || vit.isLoading, error: sym.error ?? vitErr ?? null }}
      >
        <div className="space-y-4">
          {msg ? <Success>{msg}</Success> : null}

          {parts.length ? (
            <section
              aria-label="Resumo"
              aria-live="polite"
              className="mod-tint space-y-2 rounded-2xl p-3"
            >
              <p className="text-xl font-bold">
                Anotou em {noted} {noted === 1 ? "dia" : "dias"}
              </p>
              {attention.length ? (
                <p className="flex gap-2 text-base">
                  <TriangleAlert
                    className="mt-0.5 size-5 shrink-0 text-destructive"
                    aria-label="Atenção"
                  />
                  <span>{attention.slice(0, 4).join(" · ")}</span>
                </p>
              ) : null}
            </section>
          ) : null}

          {parts.flatMap((x) =>
            x.blocks.map((b) => (
              <HealthTimeline
                key={b.cat}
                block={b}
                rows={chart.rows}
                step={chart.step}
                detail={(k) =>
                  b.cat === "medir" ? (
                    <VitalLine
                      title={VITAL_NAMES[k as VitalKind]}
                      unit={unitOf(k as VitalKind)}
                      data={vitalSeries(fVit, k as VitalKind)}
                    />
                  ) : null
                }
              />
            )),
          )}
          {parts.length ? <p className="text-base">{NOT_DIAGNOSIS}</p> : null}

          {needHeight ? <HeightAsk onSave={(cm) => void health.saveHeight(cm)} /> : null}

          {lines.length ? (
            <More
              title="Ver dia a dia"
              sub="Para ler, corrigir ou apagar"
              icon={<CalendarRange className="size-7 shrink-0" aria-hidden />}
            >
              <ul className="space-y-2" aria-label="Registros do mais novo ao mais antigo">
                {first.map((l) => {
                  const open = openKey === l.key;
                  const value = l.kind === "medir" ? l.a.value : "";
                  return (
                    <li key={l.key} className="rounded-xl border-2 bg-card">
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => setOpenKey(open ? null : l.key)}
                        className="press flex min-h-16 w-full items-center gap-3 px-3 py-2 text-left"
                      >
                        <span className="w-14 shrink-0 text-center leading-tight">
                          <span className="block text-lg font-bold">{l.day}</span>
                          <span className="block text-sm">
                            {hhmm(new Date(l.at)).replace(":", "h")}
                          </span>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-lg font-bold">
                            {l.title}
                            {value ? ` — ${value}` : ""}
                          </span>
                          {l.a.eval ? (
                            <span className="flex items-center gap-1.5 text-base">
                              {l.a.tone ? (
                                <span
                                  aria-hidden
                                  className={`size-3 shrink-0 rounded-full ${TONE_DOT[l.a.tone]}`}
                                />
                              ) : null}
                              {l.a.eval}
                            </span>
                          ) : null}
                        </span>
                        {open ? (
                          <ChevronUp className="size-7 shrink-0" aria-hidden />
                        ) : (
                          <ChevronDown className="size-7 shrink-0" aria-hidden />
                        )}
                      </button>
                      {open ? (
                        l.kind === "sentir" ? (
                          <ul className="px-2 pb-2">
                            <EntryCard
                              e={l.entry}
                              onEdit={() => {
                                setMsg(null);
                                setEditing(l.entry);
                              }}
                              onRemove={() => {
                                if (!confirm("Apagar este registro?")) return;
                                for (const s of l.entry.items) void remove.mutateAsync(s.id);
                              }}
                            />
                          </ul>
                        ) : (
                          <div className="space-y-1 border-t-2 p-3 text-lg">
                            <p>
                              {new Date(l.at).toLocaleString("pt-BR", {
                                weekday: "long",
                                day: "numeric",
                                month: "long",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </p>
                            <p>
                              {l.vital.origem === "manual" ? "Anotado no app" : "Veio do celular"}
                            </p>
                            {l.vital.tipo === "peso" && height ? (
                              <p>
                                Altura usada no IMC: {String(height / 100).replace(".", ",")} m ·{" "}
                                <button
                                  type="button"
                                  className="font-bold underline"
                                  onClick={() => void health.saveHeight(null)}
                                >
                                  mudar
                                </button>
                              </p>
                            ) : null}
                            {l.a.tone ? (
                              <p className="text-base text-muted-foreground">
                                Avaliação do app só como referência. Converse com seu médico.
                              </p>
                            ) : null}
                            <DeleteButton
                              what="esta medição"
                              onDelete={async () => {
                                await removeVital.mutateAsync(l.vital.id);
                                forgetReading(l.vital);
                              }}
                            />
                          </div>
                        )
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              {more}
            </More>
          ) : (
            <p className="text-xl">Nenhuma anotação neste período.</p>
          )}
        </div>
      </DataState>
    </div>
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
                        ? `${i.intensity}/5 (${intensityLabel(i.intensity)})`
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

// ---------- Medições ----------

const VITAL_WORDS: Partial<Record<VitalKind, string[]>> = {
  pressao: ["pressao"],
  glicemia: ["glicose", "acucar", "diabete"],
  batimentos: ["batimento", "coracao", "pulso"],
  saturacao: ["oxigenio", "oxigenacao"],
  temperatura: ["febre"],
  peso: ["pesar", "balanca"],
};

const VITAL_FORM: { k: VitalKind; unit: string; step: number; start: number; start2?: number }[] = [
  { k: "pressao", unit: "mmHg", step: 1, start: 120, start2: 80 },
  { k: "glicemia", unit: "mg/dL", step: 1, start: 100 },
  { k: "batimentos", unit: "bpm", step: 1, start: 75 },
  { k: "saturacao", unit: "%", step: 1, start: 97 },
  { k: "temperatura", unit: "°C", step: 0.1, start: 36.5 },
  { k: "peso", unit: "kg", step: 0.1, start: 70 },
];

/** Número sem digitar: toca no valor ou nos botões de mais e menos. O campo ainda aceita digitar. */
function NumPick({
  label,
  hint,
  value,
  onChange,
  options,
  big = 0,
  small = 1,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  options?: number[];
  /** Passo grande (ex.: 10). 0 = sem. */
  big?: number;
  small?: number;
}) {
  const add = (n: number) => {
    const v = Number(value.replace(",", ".")) || 0;
    onChange(String(Math.max(0, Math.round((v + n) * 10) / 10)).replace(".", ","));
  };
  const btn = "press min-h-14 rounded-xl border-2 bg-card text-xl font-bold";
  const steps = [...(big ? [-big] : []), -small];
  const text = (n: number) => `${n > 0 ? "+" : "−"}${String(Math.abs(n)).replace(".", ",")}`;
  return (
    <div role="group" aria-label={label} className="space-y-2">
      <p className="text-lg font-bold">
        {label}{" "}
        {hint ? <span className="text-base font-normal text-muted-foreground">{hint}</span> : null}
      </p>
      <div
        className={`grid gap-2 ${big ? "grid-cols-[1fr_1fr_2fr_1fr_1fr]" : "grid-cols-[1fr_2fr_1fr]"}`}
      >
        {steps.map((n) => (
          <button key={n} type="button" className={btn} onClick={() => add(n)}>
            {text(n)}
          </button>
        ))}
        <input
          aria-label={`Valor: ${label}`}
          className="min-h-14 w-full min-w-0 rounded-xl border-2 bg-card px-1 text-center text-3xl font-bold"
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        {steps
          .map((n) => -n)
          .reverse()
          .map((n) => (
            <button key={n} type="button" className={btn} onClick={() => add(n)}>
              {text(n)}
            </button>
          ))}
      </div>
      {options ? (
        <div className="grid grid-cols-5 gap-2">
          {options.map((o) => (
            <button
              key={o}
              type="button"
              aria-pressed={value === String(o)}
              className={`press min-h-12 rounded-xl border-2 text-lg font-bold ${value === String(o) ? "mod-solid mod-edge" : "bg-card"}`}
              onClick={() => onChange(String(o))}
            >
              {o}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Medição falada: "15 por 9" vira 150/90 (como o aparelho mostra). */
function readPressure(v: string): [number, number] | undefined {
  const p = parsePressure(v);
  return (p && normalizePressure(p[0], p[1])) ?? undefined;
}

function Medir({ voz, onWizard }: { voz: boolean; onWizard: (open: boolean) => void }) {
  const [wizard, setWizardState] = useState(voz);
  const setWizard = (open: boolean) => {
    setWizardState(open);
    onWizard(open);
  };
  const spoken = useRef<Values>({});
  useVoiceHere({
    to: "/como-estou",
    v: "medir",
    open: () => {
      spoken.current = {};
      setMsg(null);
      setWizard(true);
    },
  });
  const { save } = useSave("vital_signs");
  const list = useList<VitalRow>("vital_signs", { order: "medido_em", limit: 500 });
  const [kind, setKind] = useState<(typeof VITAL_FORM)[number] | null>(null);
  const [val, setVal] = useState("");
  const [val2, setVal2] = useState("");
  // Agora ou no passado (a pessoa esqueceu de anotar). Volta para "agora" a cada medição.
  const [when, setWhen] = useState<When>({ mode: "ago", min: 0 });
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  const salvar = async () => {
    if (!kind) return;
    let valor = Number(val.replace(",", "."));
    let valor2 = kind.k === "pressao" ? Number(val2.replace(",", ".")) : undefined;
    if (!valor || (kind.k === "pressao" && !valor2))
      return setMsg({ ok: false, t: "Digite o valor que apareceu no aparelho." });
    if (kind.k === "pressao") {
      const p = normalizePressure(valor, valor2 ?? 0);
      if (!p)
        return setMsg({
          ok: false,
          t: "Confira os números. A máxima vem primeiro. Ex.: 12 por 8.",
        });
      [valor, valor2] = p;
    }
    const at = resolveWhen(when, new Date());
    const past = when.mode === "day" || when.min > 0 ? ` ${whenText(at)}.` : "";
    const r: VitalReading = {
      tipo: kind.k,
      valor,
      ...(valor2 ? { valor2 } : {}),
      unidade: kind.unit,
      medido_em: at.toISOString(),
      origem: "manual",
    };
    try {
      await save.mutateAsync(r);
      syncSoon();
      void logEvent("info", "Ação: medição registrada");
      setMsg({
        ok: true,
        t: `${valor2 ? `Pressão ${valor}/${valor2} anotada!` : "Medição anotada!"}${past}`,
      });
      setKind(null);
      setVal("");
      setVal2("");
    } catch {
      setMsg({ ok: false, t: "Não consegui salvar. Tente de novo." });
    }
  };
  // Voz: uma ou várias medições na mesma frase.
  const steps: WizardStep[] = VITAL_FORM.map((f): WizardStep => ({
    id: f.k,
    label: VITAL_LABEL[f.k],
    words: VITAL_WORDS[f.k] ?? [],
    kind: f.k === "pressao" ? "text" : "number",
    optional: (v) => VITAL_FORM.some((x) => v[x.k] !== undefined && v[x.k] !== ""),
    ask:
      f.k === "pressao"
        ? "Quanto deu a pressão? Por exemplo: doze por oito."
        : `Quanto deu? ${VITAL_LABEL[f.k]}.`,
    parse: (t) => {
      if (f.k !== "pressao") return parseMeasure(t);
      const p = parsePressure(t);
      return p ? `${p[0]} por ${p[1]}` : undefined;
    },
    check: (v) => {
      if (f.k === "pressao")
        return readPressure(String(v)) ? undefined : "Confira: a máxima vem primeiro.";
      const [lo, hi] = VITAL_RANGE[f.k] ?? [0, 1000];
      return Number(v) >= lo && Number(v) <= hi ? undefined : "Esse número está estranho.";
    },
    show: (v) =>
      f.k === "pressao"
        ? (readPressure(String(v))?.join(" por ") ?? String(v))
        : `${String(v).replace(".", ",")} ${f.unit}`,
  })).concat([
    {
      id: "quando",
      label: "Quando",
      words: ["data", "dia", "hora", "horario"],
      kind: "text",
      optional: true,
      assume: () => "agora",
      ask: "Quando você mediu? Por exemplo: agora, ou ontem às oito da manhã.",
      parse: (t) => (/\bagora\b/i.test(t) ? "agora" : measuredAt(t, new Date()).at),
      show: (v) => (v === "agora" ? "Agora" : whenText(new Date(String(v)))),
    },
  ]);
  const saveSpoken = async (): Promise<string | undefined> => {
    const said = String(spoken.current["quando"] ?? "");
    const at = (said && said !== "agora" ? new Date(said) : new Date()).toISOString();
    const rows: VitalReading[] = VITAL_FORM.flatMap((f) => {
      const v = spoken.current[f.k];
      if (v === undefined || v === "") return [];
      const p = f.k === "pressao" ? readPressure(String(v)) : undefined;
      if (f.k === "pressao" && !p) return [];
      return [
        {
          tipo: f.k,
          valor: p ? p[0] : Number(v),
          ...(p ? { valor2: p[1] } : {}),
          unidade: f.unit,
          medido_em: at,
          origem: "manual" as const,
        },
      ];
    });
    if (!rows.length) return "Falta dizer a medição.";
    try {
      for (const r of rows) {
        await save.mutateAsync(r);
        delete spoken.current[r.tipo]; // se falhar no meio, não repete o que já salvou
      }
      syncSoon();
    } catch {
      return "Não consegui salvar. Tente de novo.";
    }
    void logEvent("info", "Ação: medição registrada");
    setMsg({
      ok: true,
      t: rows.length > 1 ? `${rows.length} medições anotadas!` : "Medição anotada!",
    });
    setWizard(false);
    return undefined;
  };
  const sync = async () => {
    const r = await syncNow();
    if (!r) setMsg({ ok: false, t: "Conecte a saúde do celular em Ajustes primeiro." });
    else if (r.errors.length) setMsg({ ok: false, t: "Nem tudo veio do celular. Tente de novo." });
    else setMsg({ ok: true, t: `${countOf(r.got)} medição(ões) trazida(s) do celular.` });
  };

  return (
    <div className="space-y-3">
      {msg ? msg.ok ? <Success>{msg.t}</Success> : <ErrorBox>{msg.t}</ErrorBox> : null}
      {wizard ? (
        <VoiceWizard
          title="Minhas medições"
          example="pressão doze por oito, ontem às oito da manhã."
          steps={steps}
          extract={(t) => fillVitals(t, new Date())}
          onValue={(id, v) => (spoken.current[id] = v)}
          onFinish={saveSpoken}
          onClose={() => setWizard(false)}
        />
      ) : null}
      {wizard ? null : !kind ? (
        <>
          <h2 className="text-xl font-bold">O que você mediu?</h2>
          <div className="grid grid-cols-2 gap-2">
            {VITAL_FORM.map((f) => (
              <button
                key={f.k}
                className="press min-h-14 rounded-2xl border-2 bg-card text-xl font-bold letrao:text-base"
                onClick={() => {
                  setKind(f);
                  setMsg(null);
                  setWhen({ mode: "ago", min: 0 });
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
            <>
              <NumPick
                label="Máxima"
                hint="o número maior"
                value={val}
                onChange={setVal}
                options={[90, 100, 110, 120, 130, 140, 150, 160, 170, 180]}
              />
              <NumPick
                label="Mínima"
                hint="o número menor"
                value={val2}
                onChange={setVal2}
                options={[50, 60, 70, 80, 90, 100, 110]}
              />
            </>
          ) : (
            <NumPick
              label={VITAL_LABEL[kind.k]}
              value={val}
              onChange={setVal}
              big={
                kind.k === "glicemia" || kind.k === "batimentos" ? 10 : kind.k === "peso" ? 1 : 0
              }
              small={kind.step}
            />
          )}
          <Fold
            title="Quando mediu?"
            summary={`${whenSummary(when, new Date())}${when.mode === "ago" && !when.min ? " · toque se foi antes" : ""}`}
          >
            <WhenPicker when={when} onChange={setWhen} at={resolveWhen(when, new Date())} />
          </Fold>
          <BigButton variant="secondary" loading={save.isPending} onClick={() => void salvar()}>
            <Check aria-hidden /> Salvar
          </BigButton>
          <BigButton variant="outline" onClick={() => setKind(null)}>
            Voltar
          </BigButton>
        </div>
      )}
      {kind || wizard ? null : (
        <DataState q={list}>
          <h2 className="mb-2 text-lg font-bold">Últimas medições</h2>
          <ul className="space-y-2">
            {(list.data ?? [])
              .filter((r) => !isDaySummary(r))
              .slice(0, 3)
              .map((r) => (
                <li key={r.id} className="rounded-xl border-2 bg-card px-3 py-2 text-lg">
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
      )}
    </div>
  );
}
