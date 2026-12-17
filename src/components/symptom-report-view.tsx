// Relatório de "Como estou": filtros combináveis, mapa do corpo e gráficos.
// Usado na área Relatórios (barra de baixo).
import { useMemo, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { ChoiceFold, FilterBy, PeriodFold } from "@/components/report-filters";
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
  type SymFocus,
  type SymRow,
} from "@/lib/symptom-report";

type SymptomRow = SymRow & { id: string };

const INT_OPTS: { v: IntRange; label: string }[] = [
  { v: "all", label: "Todas" },
  { v: "1-2", label: "Leve (1–2)" },
  { v: "3-3", label: "Moderada (3)" },
  { v: "4-5", label: "Forte (4–5)" },
];

export function SymptomReportView({ period }: { period?: number | undefined } = {}) {
  const now = useMemo(() => new Date(), []);
  const today = dayKey(now);
  const [f, setF] = useState<SymFilters>({
    from: addDays(today, -((period ?? 30) - 1)),
    to: today,
    symptoms: [],
    regions: [],
    factors: [],
    intensity: "all",
  });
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
  const [focus, setFocus] = useState<SymFocus[]>([]);
  const report = useMemo(
    () => symptomReport(rows, vit.data ?? [], f, now, focus),
    [rows, vit.data, f, now, focus],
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

  const o = (xs: string[]) => xs.map((x) => ({ value: x, label: x }));
  const filters = (
    <section className="space-y-2 rounded-2xl border-2 bg-card p-3" aria-label="Filtros">
      {period ? null : (
        <PeriodFold
          from={f.from}
          to={f.to}
          today={today}
          onChange={(from, to) => setF({ ...f, from, to })}
        />
      )}
      <FilterBy<SymFocus>
        options={[
          { key: "sintoma", label: "Sintoma" },
          { key: "regiao", label: "Parte do corpo" },
          { key: "intensidade", label: "Intensidade" },
          { key: "situacao", label: "Situação" },
        ]}
        active={focus}
        onChange={(next, removed) => {
          setFocus(next);
          // Tirou o filtro: tira também a escolha dele.
          if (removed === "sintoma") setF({ ...f, symptoms: [] });
          if (removed === "regiao") setF({ ...f, regions: [] });
          if (removed === "intensidade") setF({ ...f, intensity: "all" });
          if (removed === "situacao") setF({ ...f, factors: [] });
        }}
      />
      {focus.includes("sintoma") ? (
        <ChoiceFold
          title="Sintoma"
          all="Todos"
          options={o(symOpts)}
          value={f.symptoms}
          onChange={(x) => setF({ ...f, symptoms: x })}
        />
      ) : null}
      {focus.includes("regiao") ? (
        <ChoiceFold
          title="Parte do corpo"
          all="Todas"
          options={o(regOpts)}
          value={f.regions}
          onChange={(x) => setF({ ...f, regions: x })}
        />
      ) : null}
      {focus.includes("intensidade") ? (
        <ChoiceFold
          title="Intensidade"
          all="Todas"
          multiple={false}
          options={INT_OPTS.filter((x) => x.v !== "all").map((x) => ({
            value: x.v,
            label: x.label,
          }))}
          value={f.intensity === "all" ? [] : [f.intensity]}
          onChange={(x) => setF({ ...f, intensity: (x[0] as IntRange | undefined) ?? "all" })}
        />
      ) : null}
      {focus.includes("situacao") ? (
        <ChoiceFold
          title="Situação"
          all="Todas"
          options={o(facOpts)}
          value={f.factors}
          onChange={(x) => setF({ ...f, factors: x })}
        />
      ) : null}
      {n ? (
        <BigButton
          variant="outline"
          onClick={() => {
            setF({ ...f, symptoms: [], regions: [], factors: [], intensity: "all" });
            setFocus([]);
          }}
        >
          <X aria-hidden /> Limpar filtros
        </BigButton>
      ) : null}
      <p className="text-base text-muted-foreground">
        Os gráficos e os arquivos usam o período e os filtros escolhidos.
      </p>
    </section>
  );

  return (
    <DataState q={{ isLoading: sym.isLoading || vit.isLoading, error: sym.error ?? vit.error }}>
      <ReportView report={report} extra={filters}>
        {!focus.length || focus.includes("regiao") ? <BodyMap counts={regionCounts} /> : null}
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
