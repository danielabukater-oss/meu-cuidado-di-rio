// Quanto gastou num período, com consultas ou com vacinas. Funções puras (src/test/spend.test.ts).
import { dayKeyOf, parseNotes, type Appt } from "@/lib/appointments";
import { plusDays } from "@/lib/easy-date";
import { addMonths, type VaccineRow } from "@/lib/vaccines";

export type Spend = { day: string; name: string; value: number };
export type SpendRange = "mes" | "ano" | "tudo" | "datas";

const cents = (n: number) => Math.round(n * 100) / 100;

/** Consultas com valor anotado (as marcadas como não pagas ficam de fora). */
export const apptSpend = (list: Appt[]): Spend[] =>
  list.flatMap((a) => {
    const af = parseNotes(a.notes).after;
    return af?.price && af.paid !== false
      ? [{ day: dayKeyOf(new Date(a.starts_at)), name: a.doctor, value: af.price }]
      : [];
  });

/** Vacinas tomadas com valor. Sem data: entra só em "Tudo". */
export const vaccineSpend = (rows: VaccineRow[]): Spend[] =>
  rows.flatMap((r) =>
    r.status === "tomou" && r.paid && Number(r.price)
      ? [{ day: r.taken_on ?? "", name: r.name, value: Number(r.price) }]
      : [],
  );

/** Primeiro e último dia do período ("" = sem limite). */
export function rangeDays(r: Exclude<SpendRange, "datas">, today: string) {
  if (r === "mes") return { from: `${today.slice(0, 7)}-01`, to: today };
  if (r === "ano") return { from: `${today.slice(0, 4)}-01-01`, to: today };
  return { from: "", to: "" };
}

/** Períodos do histórico de vacinas. */
export type PastRange = "tudo" | "6m" | "1a" | "antes" | "datas";
export function pastRange(r: Exclude<PastRange, "datas">, today: string) {
  const back = (months: number) => addMonths(today, -months);
  if (r === "6m") return { from: back(6), to: today };
  if (r === "1a") return { from: back(12), to: today };
  // Sem repetir o dia que já entra em "1 ano".
  if (r === "antes") return { from: "1900-01-01", to: plusDays(back(12), -1) };
  return { from: "", to: "" };
}

export const inRange = (day: string, from: string, to: string) =>
  (!from || (!!day && day >= from)) && (!to || (!!day && day <= to));

export function spendSummary(items: Spend[], from: string, to: string) {
  const list = items.filter((x) => inRange(x.day, from, to));
  const group = (key: (x: Spend) => string) => {
    const m = new Map<string, number>();
    for (const x of list) m.set(key(x), cents((m.get(key(x)) ?? 0) + x.value));
    return [...m].map(([label, value]) => ({ label, value }));
  };
  return {
    n: list.length,
    total: cents(list.reduce((s, x) => s + x.value, 0)),
    byName: group((x) => x.name).sort(
      (a, b) => b.value - a.value || a.label.localeCompare(b.label, "pt-BR"),
    ),
    /** "AAAA-MM", do mais novo para o mais antigo ("" = sem data, no fim). */
    byMonth: group((x) => x.day.slice(0, 7)).sort((a, b) => b.label.localeCompare(a.label)),
  };
}
