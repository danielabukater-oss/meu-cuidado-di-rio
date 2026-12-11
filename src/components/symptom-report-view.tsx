// Relatório de "Como estou": filtros combináveis, mapa do corpo e gráficos.
// Usado na área Relatórios (barra de baixo).
import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, Filter, X } from "lucide-react";
import { BigButton } from "@/components/big-ui";
import { ReportView } from "@/components/area-report";
import { DataState } from "@/components/data-state";
import { useList } from "@/lib/db";
import { addDays, dayKey } from "@/lib/med-schedule";
import type { VitalRep } from "@/lib/reports";
import { FACTORS, REGIONS, SYM_NAMES } from "@/lib/symptom-options";
import {
  NOT_DIAGNOSIS,
  WELL,
  countBy,
  filterRows,
  normalizeRows,
  symptomReport,
  type IntRange,
  type SymFilters,
  type SymRow,
} from "@/lib/symptom-report";

type SymptomRow = SymRow & { id: string };

const smallChip = (on: boolean) =>
  `press flex min-h-14 items-center justify-center gap-1 rounded-xl border-2 px-2 text-lg font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;
const inputCls = "min-h-14 w-full rounded-xl border-2 border-input bg-card px-3 text-lg";
const toggleIn = (xs: string[], x: string) =>
  xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x];
const PERIODS = [
  { days: 7, label: "7 dias" },
  { days: 30, label: "30 dias" },
  { days: 90, label: "3 meses" },
];

const INT_OPTS: { v: IntRange; label: string }[] = [
  { v: "all", label: "Todas" },
  { v: "1-3", label: "Leve (1–3)" },
  { v: "4-6", label: "Moderada (4–6)" },
  { v: "7-10", label: "Forte (7–10)" },
];

export function SymptomReportView() {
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
  const rows = useMemo(() => normalizeRows(sym.data ?? []), [sym.data]);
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
        {PERIODS.map((p) => {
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
