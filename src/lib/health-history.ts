// Histórico de "Como estou": calendário do mês (que dias teve e o que teve), filtros
// (Se sentindo / Medições e itens específicos), resumo e linhas agrupadas por dia.
// Funções puras: a tela só desenha.

import { addDays, dayKey } from "@/lib/med-schedule";
import type { SymRow } from "@/lib/symptom-report";
import type { VitalKind, VitalReading } from "@/lib/native-health";

export type HistCat = "tudo" | "sentir" | "medir";
/** keys vazio = todos os itens da categoria. */
export type HistFilter = { cat: HistCat; keys: string[] };

export const VITAL_NAMES: Record<VitalKind, string> = {
  pressao: "Pressão",
  glicemia: "Glicemia",
  batimentos: "Batimentos",
  saturacao: "Saturação",
  temperatura: "Temperatura",
  peso: "Peso",
  passos: "Passos",
  sono: "Sono",
};

export type Mark = { key: string; label: string; cat: "sentir" | "medir" };
export type DayInfo = { marks: Mark[]; n: number; max: number | null };

const MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

// ---------- Mês ----------

/** "2026-12" */
export const monthOf = (day: string) => day.slice(0, 7);

export function addMonths(ym: string, n: number): string {
  const [y, m] = ym.split("-").map(Number);
  const t = (y ?? 2000) * 12 + (m ?? 1) - 1 + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}

/** "Dezembro de 2026" */
export function monthTitle(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  const name = MONTHS[(m ?? 1) - 1] ?? "";
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} de ${y}`;
}

/** Primeiro e último dia do mês (AAAA-MM-DD). */
export function monthRange(ym: string): { first: string; last: string } {
  const first = `${ym}-01`;
  return { first, last: addDays(`${addMonths(ym, 1)}-01`, -1) };
}

/** Semanas do mês (domingo a sábado); null = dia de outro mês. */
export function monthGrid(ym: string): (string | null)[][] {
  const { first, last } = monthRange(ym);
  const [y, m] = ym.split("-").map(Number);
  const lead = new Date(y ?? 2000, (m ?? 1) - 1, 1).getDay();
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = first; d <= last; d = addDays(d, 1)) cells.push(d);
  while (cells.length % 7) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

// ---------- Filtros ----------

const localDay = (iso: string) => dayKey(new Date(iso));

export function inMonth<T>(rows: T[], ym: string, at: (r: T) => string): T[] {
  return rows.filter((r) => monthOf(localDay(at(r))) === ym);
}

/** Itens que existem nos dados, mais comuns primeiro (para os botões de filtro). */
export function symptomKeys(rows: Pick<SymRow, "symptom">[]): string[] {
  const c = new Map<string, number>();
  for (const r of rows) c.set(r.symptom, (c.get(r.symptom) ?? 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map((x) => x[0]);
}
export function vitalKeys(rows: Pick<VitalReading, "tipo">[]): VitalKind[] {
  const order = Object.keys(VITAL_NAMES) as VitalKind[];
  const have = new Set(rows.map((r) => r.tipo));
  return order.filter((k) => have.has(k));
}

export function filterSym<T extends Pick<SymRow, "symptom">>(rows: T[], f: HistFilter): T[] {
  if (f.cat === "medir") return [];
  if (f.cat === "sentir" && f.keys.length) return rows.filter((r) => f.keys.includes(r.symptom));
  return rows;
}
export function filterVit<T extends Pick<VitalReading, "tipo">>(rows: T[], f: HistFilter): T[] {
  if (f.cat === "sentir") return [];
  if (f.cat === "medir" && f.keys.length) return rows.filter((r) => f.keys.includes(r.tipo));
  return rows;
}

// ---------- Calendário ----------

/** O que teve em cada dia: marcas (um por sintoma/medição), quantidade e força maior. */
export function calendarDays(
  sym: Pick<SymRow, "symptom" | "intensity" | "logged_at">[],
  vit: Pick<VitalReading, "tipo" | "medido_em">[],
): Record<string, DayInfo> {
  const out: Record<string, DayInfo> = {};
  const get = (d: string) => (out[d] ??= { marks: [], n: 0, max: null });
  const add = (info: DayInfo, m: Mark) => {
    info.n++;
    if (!info.marks.some((x) => x.key === m.key)) info.marks.push(m);
  };
  for (const r of sym) {
    const info = get(localDay(r.logged_at));
    add(info, { key: r.symptom, label: r.symptom, cat: "sentir" });
    if (r.intensity != null) info.max = Math.max(info.max ?? 0, r.intensity);
  }
  for (const r of vit) add(get(localDay(r.medido_em)), markOfVital(r.tipo));
  return out;
}

export const markOfVital = (k: VitalKind): Mark => ({
  key: k,
  label: VITAL_NAMES[k] ?? k,
  cat: "medir",
});

/** Cores fáceis de distinguir (a ordem segue a legenda). */
export const PALETTE = [
  "#2563eb",
  "#dc2626",
  "#16a34a",
  "#9333ea",
  "#ea580c",
  "#0891b2",
  "#ca8a04",
  "#db2777",
  "#4b5563",
  "#65a30d",
];
export function colorMap(keys: string[]): Record<string, string> {
  return Object.fromEntries(keys.map((k, i) => [k, PALETTE[i % PALETTE.length]!]));
}

// ---------- Resumo ----------

const fmt = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Frases curtas do período filtrado. daysInPeriod = dias do mês até hoje. */
export function historySummary(
  sym: Pick<SymRow, "symptom" | "intensity" | "logged_at">[],
  vit: Pick<VitalReading, "tipo" | "valor" | "valor2" | "unidade" | "medido_em">[],
  daysInPeriod: number,
): string[] {
  const days = new Set([
    ...sym.map((r) => localDay(r.logged_at)),
    ...vit.map((r) => localDay(r.medido_em)),
  ]);
  if (!days.size) return [];
  const out = [`${plural(days.size, "dia", "dias")} com anotação de ${daysInPeriod}.`];
  for (const k of symptomKeys(sym)) {
    const rs = sym.filter((r) => r.symptom === k);
    const d = new Set(rs.map((r) => localDay(r.logged_at))).size;
    const ints = rs.map((r) => r.intensity).filter((x): x is number => x != null);
    out.push(
      `${k}: ${plural(rs.length, "vez", "vezes")} em ${plural(d, "dia", "dias")}` +
        (ints.length ? `, mais forte ${Math.max(...ints)}/5.` : "."),
    );
  }
  for (const k of vitalKeys(vit)) {
    const rs = vit.filter((r) => r.tipo === k);
    const unit = rs[0]?.unidade ?? "";
    const v1 = rs.map((r) => r.valor);
    const two = k === "pressao" && rs.every((r) => r.valor2 != null);
    const v2 = rs.map((r) => r.valor2 ?? 0);
    const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    const show = (i: number, a: number) => (two ? `${fmt(a)}/${fmt(v2[i] ?? 0)}` : fmt(a));
    const lo = v1.indexOf(Math.min(...v1));
    const hi = v1.indexOf(Math.max(...v1));
    const media = two ? `${fmt(avg(v1))}/${fmt(avg(v2))}` : fmt(avg(v1));
    out.push(
      `${VITAL_NAMES[k]}: ${plural(rs.length, "medição", "medições")}, média ${media}` +
        (rs.length > 1 ? `, menor ${show(lo, v1[lo]!)}, maior ${show(hi, v1[hi]!)}` : "") +
        ` ${unit}.`,
    );
  }
  return out;
}

/** Pontos de uma medição para o gráfico de linha (do mais antigo ao mais novo). */
export function vitalSeries(
  vit: Pick<VitalReading, "tipo" | "valor" | "valor2" | "medido_em">[],
  kind: VitalKind,
): { label: string; valor: number; valor2?: number }[] {
  return vit
    .filter((r) => r.tipo === kind)
    .slice()
    .sort((a, b) => a.medido_em.localeCompare(b.medido_em))
    .map((r) => {
      const d = localDay(r.medido_em);
      return {
        label: `${d.slice(8, 10)}/${d.slice(5, 7)}`,
        valor: r.valor,
        ...(r.valor2 != null ? { valor2: r.valor2 } : {}),
      };
    });
}

/** Dias do mês já passados (o mês atual conta até hoje). */
export function daysSoFar(ym: string, today: string): number {
  const { first, last } = monthRange(ym);
  const end = today < last ? today : last;
  if (end < first) return 0;
  return Number(end.slice(8, 10));
}
