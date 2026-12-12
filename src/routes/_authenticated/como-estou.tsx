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
  Smile,
  Activity,
  History,
  ChevronDown,
  ChevronUp,
  Pencil,
  X,
} from "lucide-react";
import { BigButton, ErrorBox, Screen, Success, bigBtn } from "@/components/big-ui";
import { ModuleTabs, tabCls } from "@/components/module-tabs";
import { DataState } from "@/components/data-state";
import { VoiceWizard, type WizardStep } from "@/components/voice-wizard";
import { isMissing, useList, useSave } from "@/lib/db";
import { logEvent } from "@/lib/logger";
import { addDays, dayKey } from "@/lib/med-schedule";
import { dayTitle } from "@/lib/med-doses";
import {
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
  calendarDays,
  colorMap,
  daysSoFar,
  filterSym,
  filterVit,
  historySummary,
  inMonth,
  markOfVital,
  monthOf,
  monthRange,
  monthTitle,
  symptomKeys,
  vitalKeys,
  vitalSeries,
  VITAL_NAMES,
  type HistFilter,
} from "@/lib/health-history";
import {
  HistFilterBar,
  Legend,
  MonthCalendar,
  MonthNav,
  VitalLine,
} from "@/components/health-calendar";
import { ALERT, FACTORS, REGIONS, SYMPTOMS, SYM_NAMES } from "@/lib/symptom-options";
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
  const [wizardOpen, setWizardOpen] = useState(v === "sentir" && s.voz === 1);
  // O relatório agora fica na área Relatórios (barra de baixo); links antigos vão para lá.
  if (v === "relatorio") return <Navigate to="/relatorios" search={{ p: "como" }} replace />;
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
        </ModuleTabs>
      }
    >
      {v === "sentir" ? (
        <Sentir voz={s.voz === 1} onWizard={setWizardOpen} />
      ) : v === "medir" ? (
        <Medir />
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
      ask: "De zero a cinco, quanto está forte? Zero é nada, cinco é muito forte.",
      when: () => !(dRef.current.syms.length === 1 && dRef.current.syms[0] === WELL),
      show: (v) => `${v} de 5`,
      check: (v) =>
        typeof v === "number" && v >= INT_MIN && v <= INT_MAX
          ? undefined
          : "Fale um número de zero a cinco.",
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
      <p className="flex items-center gap-2 text-xl font-bold">
        <Clock className="size-6" aria-hidden /> Vai ficar: {whenText(at)}
      </p>
    </section>
  );
}

// ---------- Histórico: calendário do mês, filtros, resumo e linhas por dia ----------

function Historico() {
  const today = dayKey(new Date());
  const thisMonth = monthOf(today);
  const [ym, setYm] = useState(thisMonth);
  const [f, setF] = useState<HistFilter>({ cat: "tudo", keys: [] });
  const [selDay, setSelDay] = useState<string | null>(null);
  const { first, last } = monthRange(ym);
  // Um dia de folga em cada ponta (fuso); o corte certo é feito pelo dia local.
  const gte = `${addDays(first, -1)}T00:00`;
  const lte = `${addDays(last, 1)}T23:59:59`;
  const sym = useList<SymptomRow>("symptom_logs", {
    order: "logged_at",
    all: true,
    filters: [
      { col: "logged_at", op: "gte", val: gte },
      { col: "logged_at", op: "lte", val: lte },
    ],
  });
  const vit = useList<VitalRow>("vital_signs", {
    order: "medido_em",
    all: true,
    filters: [
      { col: "medido_em", op: "gte", val: gte },
      { col: "medido_em", op: "lte", val: lte },
    ],
  });
  const { remove } = useSave("symptom_logs");
  const [openDays, setOpenDays] = useState<Record<string, boolean>>({});
  const [editing, setEditing] = useState<Entry | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  // Tudo do mês (para cores e botões de filtro) e o que passa no filtro.
  const allSym = useMemo(
    () => inMonth(normalizeRows(sym.data ?? []), ym, (r) => r.logged_at),
    [sym.data, ym],
  );
  const vitErr = vit.error && isMissing(vit.error) ? null : vit.error;
  const allVit = useMemo(() => inMonth(vit.data ?? [], ym, (r) => r.medido_em), [vit.data, ym]);
  const symMarks = symptomKeys(allSym).map((k) => ({ key: k, label: k, cat: "sentir" as const }));
  const vitMarks = vitalKeys(allVit).map(markOfVital);
  const colors = colorMap([...symMarks, ...vitMarks].map((m) => m.key));
  const fSym = filterSym(allSym, f);
  const fVit = filterVit(allVit, f);
  const cal = calendarDays(fSym, fVit);
  const legend = [...symMarks, ...vitMarks].filter((m) =>
    Object.values(cal).some((d) => d.marks.some((x) => x.key === m.key)),
  );
  const summary = historySummary(fSym, fVit, daysSoFar(ym, today));
  const oneVital = f.cat === "medir" && f.keys.length === 1 ? (f.keys[0] as VitalKind) : null;
  const unitOf = (k: VitalKind) => VITAL_FORM.find((x) => x.k === k)?.unit ?? "";

  // Linhas agrupadas por dia (só o dia tocado no calendário, se houver).
  const inDay = <T,>(rows: T[], at: (r: T) => string) =>
    selDay ? rows.filter((r) => dayKey(new Date(at(r))) === selDay) : rows;
  const entryGroups = groupByDay(groupEntries(inDay(fSym, (r) => r.logged_at)), today);
  const vitByDay = new Map<string, VitalRow[]>();
  for (const r of inDay(fVit, (x) => x.medido_em)) {
    const k = dayKey(new Date(r.medido_em));
    vitByDay.set(k, [...(vitByDay.get(k) ?? []), r]);
  }
  const dayList = [...new Set([...entryGroups.map((g) => g.date), ...vitByDay.keys()])].sort(
    (a, b) => b.localeCompare(a),
  );
  const isOpen = (k: string, i: number) => openDays[k] ?? (i === 0 || k === selDay);

  const changeMonth = (m: string) => {
    setYm(m);
    setSelDay(null);
    setOpenDays({});
  };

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
    <DataState
      q={{ isLoading: sym.isLoading || vit.isLoading, error: sym.error ?? vitErr ?? null }}
    >
      <div className="space-y-4">
        {msg ? <Success>{msg}</Success> : null}

        <section className="space-y-3 rounded-2xl border-2 bg-card p-3">
          <MonthNav ym={ym} maxYm={thisMonth} onChange={changeMonth} />
          <MonthCalendar
            ym={ym}
            days={cal}
            colors={colors}
            today={today}
            selected={selDay}
            onSelect={setSelDay}
          />
          <Legend marks={legend} colors={colors} />
          <p className="text-base text-muted-foreground">
            Toque num dia colorido para ver o que teve.
          </p>
        </section>

        <HistFilterBar
          f={f}
          onChange={(n) => {
            setF(n);
            setSelDay(null);
          }}
          symptoms={symMarks}
          vitals={vitMarks}
          colors={colors}
        />

        {oneVital ? (
          <VitalLine
            title={VITAL_NAMES[oneVital]}
            unit={unitOf(oneVital)}
            data={vitalSeries(fVit, oneVital)}
            color={colors[oneVital] ?? "var(--mod)"}
          />
        ) : null}

        {summary.length ? (
          <section className="mod-tint rounded-2xl border-2 mod-edge p-4">
            <h2 className="text-xl font-bold">Resumo de {monthTitle(ym).toLowerCase()}</h2>
            <p className="text-base">Bom para mostrar ao médico.</p>
            <ul className="mt-2 list-disc space-y-1 pl-6 text-lg">
              {summary.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </section>
        ) : null}

        {selDay ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 mod-edge p-3">
            <p className="text-lg font-bold">Mostrando só {dayTitle(selDay, today)}</p>
            <button
              type="button"
              className="press min-h-12 rounded-xl border-2 bg-card px-3 text-lg font-bold"
              onClick={() => setSelDay(null)}
            >
              Ver o mês todo
            </button>
          </div>
        ) : null}

        {dayList.length === 0 ? <p className="text-xl">Nenhuma anotação neste mês.</p> : null}
        {dayList.map((date, i) => {
          const open = isOpen(date, i);
          const g = entryGroups.find((x) => x.date === date);
          const vs = vitByDay.get(date) ?? [];
          const parts = [
            g ? `${g.entries.length} registro(s)` : "",
            g?.max != null ? `mais forte ${g.max}/5` : "",
            vs.length ? `${vs.length} medição(ões)` : "",
          ].filter(Boolean);
          return (
            <section key={date} className="rounded-2xl border-2 bg-card">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpenDays({ ...openDays, [date]: !open })}
                className="press flex w-full items-center gap-3 p-4 text-left"
              >
                <span className="min-w-0 flex-1 space-y-1">
                  <span className="block text-xl font-bold">{dayTitle(date, today)}</span>
                  <span className="block text-lg">{parts.join(" · ")}</span>
                </span>
                {open ? (
                  <ChevronUp className="size-8 shrink-0" aria-hidden />
                ) : (
                  <ChevronDown className="size-8 shrink-0" aria-hidden />
                )}
              </button>
              {open ? (
                <ul className="space-y-2 px-3 pb-3">
                  {(g?.entries ?? []).map((e) => (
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
                  {vs
                    .slice()
                    .sort((a, b) => b.medido_em.localeCompare(a.medido_em))
                    .map((r) => (
                      <li
                        key={r.id}
                        className="flex items-center gap-3 rounded-xl border-2 p-3 text-lg"
                      >
                        <span
                          aria-hidden
                          className="size-4 shrink-0 rounded-sm"
                          style={{ background: colors[r.tipo] }}
                        />
                        <span className="min-w-0 flex-1">
                          <b>{VITAL_NAMES[r.tipo] ?? r.tipo}:</b> {r.valor}
                          {r.valor2 != null ? `/${r.valor2}` : ""} {r.unidade}
                          {r.origem !== "manual" ? (
                            <span className="text-base text-muted-foreground"> · do celular</span>
                          ) : null}
                        </span>
                        <span className="font-bold tabular-nums">
                          {hhmm(new Date(r.medido_em)).replace(":", "h")}
                        </span>
                      </li>
                    ))}
                </ul>
              ) : null}
            </section>
          );
        })}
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
