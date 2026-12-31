// Relatório de "Como estou": filtros combináveis, mapa do corpo e gráficos.
// Usado na área Relatórios (barra de baixo).
import { useMemo, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { ChoiceFold, FilterBy, PeriodFold } from "@/components/report-filters";
import { BigButton } from "@/components/big-ui";
import { ReportView } from "@/components/area-report";
import { More } from "@/components/compact";
import { DataState } from "@/components/data-state";
import { useList } from "@/lib/db";
import { addDays, dayKey } from "@/lib/med-schedule";
import type { VitalRep } from "@/lib/reports";
import { VitalLine } from "@/components/health-history-ui";
import { VITAL_NAMES, vitalSeries } from "@/lib/health-history";
import type { VitalKind } from "@/lib/native-health";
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
  vitalsIn,
} from "@/lib/symptom-report";

type SymptomRow = SymRow & { id: string };

const INT_OPTS: { v: IntRange; label: string }[] = [
  { v: "all", label: "Todas" },
  { v: "1-2", label: "Leve (1–2)" },
  { v: "3-3", label: "Moderada (3)" },
  { v: "4-5", label: "Forte (4–5)" },
];

/** Medições do filtro, na ordem da tela Registrar. */
const KINDS: VitalKind[] = [
  "pressao",
  "glicemia",
  "batimentos",
  "saturacao",
  "temperatura",
  "peso",
  "passos",
  "sono",
];

export function SymptomReportView({ range }: { range?: { from: string; to: string } } = {}) {
  const now = useMemo(() => new Date(), []);
  const today = dayKey(now);
  const [f, setF] = useState<SymFilters>({
    from: range?.from ?? addDays(today, -29),
    to: range?.to ?? today,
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
  const [kinds, setKinds] = useState<string[]>([]);
  const report = useMemo(
    () => symptomReport(rows, vit.data ?? [], f, now, focus, kinds),
    [rows, vit.data, f, now, focus, kinds],
  );
  const onlyVitals = focus.length > 0 && focus.every((x) => x === "medicao");
  const shownVitals =
    !focus.length || focus.includes("medicao") ? vitalsIn(vit.data ?? [], f, kinds) : [];
  // Passos e sono vêm do celular: só entram na escolha se houver.
  const kindOpts = KINDS.filter(
    (k, i) => i < 6 || (vit.data ?? []).some((v) => (v.tipo as VitalKind) === k),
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
    (f.intensity !== "all" ? 1 : 0) +
    (focus.includes("medicao") ? 1 : 0);

  const o = (xs: string[]) => xs.map((x) => ({ value: x, label: x }));
  const filters = (
    <More title="Filtrar" sub={n ? "Filtro ligado" : "Mostrando tudo"}>
      {range ? null : (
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
          { key: "medicao", label: "Medições" },
        ]}
        active={focus}
        onChange={(next, removed) => {
          setFocus(next);
          // Tirou o filtro: tira também a escolha dele.
          if (removed === "sintoma") setF({ ...f, symptoms: [] });
          if (removed === "regiao") setF({ ...f, regions: [] });
          if (removed === "intensidade") setF({ ...f, intensity: "all" });
          if (removed === "situacao") setF({ ...f, factors: [] });
          if (removed === "medicao") setKinds([]);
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
      {focus.includes("medicao") ? (
        <ChoiceFold
          title="Medições"
          all="Todas"
          options={kindOpts.map((k) => ({ value: k, label: VITAL_NAMES[k] }))}
          value={kinds}
          onChange={setKinds}
        />
      ) : null}
      {n ? (
        <BigButton
          variant="outline"
          onClick={() => {
            setF({ ...f, symptoms: [], regions: [], factors: [], intensity: "all" });
            setFocus([]);
            setKinds([]);
          }}
        >
          <X aria-hidden /> Limpar filtros
        </BigButton>
      ) : null}
      <p className="text-base text-muted-foreground">
        Os gráficos e os arquivos usam o período e os filtros escolhidos.
      </p>
    </More>
  );

  return (
    <DataState q={{ isLoading: sym.isLoading || vit.isLoading, error: sym.error ?? vit.error }}>
      <ReportView report={report} extra={filters}>
        {!focus.length || focus.includes("regiao") ? <BodyMap counts={regionCounts} /> : null}
        {KINDS.map((k) => (
          <VitalCard
            key={`${k}-${onlyVitals}`}
            kind={k}
            list={shownVitals.filter((v) => (v.tipo as VitalKind) === k)}
            open={onlyVitals}
          />
        ))}
        {onlyVitals ? null : <p className="text-base text-muted-foreground">{NOT_DIAGNOSIS}</p>}
      </ReportView>
    </DataState>
  );
}

// ---------- Uma medição: gráfico de linha, última, média, menor e maior ----------

function VitalCard({
  kind,
  list,
  open,
}: {
  kind: VitalKind;
  list: (VitalRep & { id: string })[];
  open: boolean;
}) {
  if (!list.length) return null;
  const byTime = list.slice().sort((a, b) => a.medido_em.localeCompare(b.medido_em));
  const byValue = list.slice().sort((a, b) => a.valor - b.valor);
  const last = byTime[byTime.length - 1]!;
  const two = list.every((v) => v.valor2 != null);
  const dec = kind === "temperatura" || kind === "peso" || kind === "sono" ? 1 : 0;
  const n = (x: number) => x.toLocaleString("pt-BR", { maximumFractionDigits: dec });
  const show = (a: number, b?: number | null) => (two && b != null ? `${n(a)}/${n(b)}` : n(a));
  const mean = (f: (v: VitalRep) => number) => list.reduce((s, v) => s + f(v), 0) / list.length;
  const avg = show(
    mean((v) => v.valor),
    mean((v) => v.valor2 ?? 0),
  );
  const unit = last.unidade;
  const cell = (label: string, value: string) => (
    <div className="rounded-xl border-2 p-2">
      <dt className="text-base">{label}</dt>
      <dd className="text-xl font-bold">{value}</dd>
    </div>
  );
  return (
    <More
      title={VITAL_NAMES[kind]}
      sub={`Média ${avg} ${unit} · ${list.length === 1 ? "1 medição" : `${list.length} medições`}`}
      startOpen={open}
    >
      <VitalLine title={VITAL_NAMES[kind]} unit={unit} data={vitalSeries(list as never, kind)} />
      <dl className="grid grid-cols-2 gap-2">
        {cell("Última", show(last.valor, last.valor2))}
        {cell("Média", avg)}
        {cell("Menor", show(byValue[0]!.valor, byValue[0]!.valor2))}
        {cell(
          "Maior",
          show(byValue[byValue.length - 1]!.valor, byValue[byValue.length - 1]!.valor2),
        )}
      </dl>
    </More>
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
    <More title="Mapa do corpo" sub={listed.map((c) => c.label).join(", ") || "Nada anotado"}>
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
    </More>
  );
}
