// Caderneta em matriz: uma linha por vacina e uma coluna por dose, como a de papel.
// Funções puras, testadas em src/test/vaccine-matrix.test.ts.

import { parseMoney } from "@/lib/appointments";
import {
  codeFor,
  isPending,
  type Group,
  type Item,
  type Option,
  type RepeatItem,
} from "@/lib/vaccines";

export const COLS = ["1ª", "2ª", "3ª", "Ref. 1", "Ref. 2"] as const;

/** Coluna de cada dose: "1ª dose" → 0, "Reforço" → 3, "2º reforço" → 4. */
export function colOf(dose: string): number {
  if (/^2º ref|adolescente/i.test(dose)) return 4;
  if (/refor/i.test(dose)) return 3;
  const n = /^([123])ª/.exec(dose);
  return n ? Number(n[1]) - 1 : 0;
}

/**
 * tomou: anotada · marcada: tem dia · agora: é da idade, ou a pessoa disse que não tomou e ainda dá ·
 * sem: já passou da idade e ninguém anotou · proxima: ainda vai chegar.
 */
export type CellKind = "tomou" | "marcada" | "agora" | "sem" | "proxima";
export type Cell = { item: Item; kind: CellKind; text: string };
export type MatrixRow = { name: string; short: string; cells: (Cell | null)[] };

/** Nome que cabe na coluna estreita, sem quebrar no meio. */
const shortName = (name: string) =>
  name
    .replace(/\s*\(.*\)$/, "")
    .replace(/^Meningocócica/, "Meningo")
    .replace(/^Pneumocócica/, "Pneumo")
    .replace(/^Poliomielite/, "Pólio");
const ageShort = (at: number) => (at < 24 ? `${at} m` : `${Math.floor(at / 12)} a`);

/** Adulto: a dose que falta vale hoje, mesmo que a idade dela tenha chegado há anos. */
export const ADULT_AT = 240;

/** Idade do calendário mais perto de hoje, sem passar. */
export const nowAt = (groups: Group[], age: number): number =>
  Math.max(-1, ...groups.map((g) => g.at).filter((at) => at <= age));

function cellOf(item: Item, at: number): Cell {
  const due = item.row?.status === "marcada" ? item.row.due_on : null;
  if (item.state === "tomou") return { item, kind: "tomou", text: "✓" };
  if (due) return { item, kind: "marcada", text: `${due.slice(8)}/${due.slice(5, 7)}` };
  if (item.state === "proxima") return { item, kind: "proxima", text: ageShort(item.at) };
  if (item.state === "nao" || (item.state === "falta" && (item.at === at || item.at >= ADULT_AT)))
    return { item, kind: "agora", text: item.state === "nao" ? "Falta" : "Agora" };
  return { item, kind: "sem", text: "?" };
}

export function matrix(groups: Group[], age: number): { cols: number[]; rows: MatrixRow[] } {
  const at = nowAt(groups, age);
  const m = new Map<string, MatrixRow>();
  for (const i of groups.flatMap((g) => g.items)) {
    const r = m.get(i.name) ?? {
      name: i.name,
      short: shortName(i.name),
      cells: COLS.map(() => null),
    };
    r.cells[colOf(i.dose)] = cellOf(i, at);
    m.set(i.name, r);
  }
  const rows = [...m.values()];
  const cols = COLS.map((_, c) => c).filter((c) => rows.some((r) => r.cells[c]));
  return { cols, rows };
}

/** Só as doses das idades escolhidas; vazio = todas. */
export function onlyAges(
  m: { cols: number[]; rows: MatrixRow[] },
  ages: number[],
): { cols: number[]; rows: MatrixRow[] } {
  if (!ages.length) return m;
  const rows = m.rows
    .map((r) => ({ ...r, cells: r.cells.map((c) => (c && ages.includes(c.item.at) ? c : null)) }))
    .filter((r) => r.cells.some(Boolean));
  return { cols: m.cols.filter((c) => rows.some((r) => r.cells[c])), rows };
}

export const optionOf = (i: Item): Option => ({
  key: i.code,
  code: i.code,
  base: null,
  name: i.name,
  dose: i.dose,
  ...(i.row ? { row: i.row } : {}),
});
export function repeatOption(r: RepeatItem): Option {
  const row = r.marked ?? r.noRow;
  return {
    key: `rep-${r.base}`,
    code: null,
    base: r.base,
    name: r.name,
    dose: null,
    ...(row ? { row } : {}),
  };
}

/** O que o app sugere: as da idade de agora e as que se repetem e já venceram. */
export function suggested(groups: Group[], repeats: RepeatItem[], age: number): Option[] {
  const { rows } = matrix(groups, age);
  return [
    ...repeats.filter((r) => isPending(r.state)).map(repeatOption),
    ...rows.flatMap((r) => r.cells.flatMap((c) => (c?.kind === "agora" ? [optionOf(c.item)] : []))),
  ];
}

export type Mode = "tomou" | "vai";
export type Line = { day: string; place: string; price: string };
export const NO_LINE: Line = { day: "", place: "", price: "" };
export type Shared = { day: string; time: string; place: string };

/** Vale o que está na linha da vacina; vazio, vale o "igual para todas". */
export const lineOf = (l: Line | undefined, all: Shared): Line => ({
  day: l?.day || all.day,
  place: (l?.place ?? "").trim() || all.place.trim(),
  price: l?.price ?? "",
});

/** O que impede de salvar, dizendo em qual vacina (vazio = pode salvar). */
export function lineError(
  o: Option,
  l: Line,
  mode: Mode,
  today: string,
  birth: string | null,
): string | null {
  if (mode === "vai") {
    if (!l.day) return `${o.name}: escolha o dia.`;
    return l.day < today ? `${o.name}: esse dia já passou. Se tomou, use Já tomou.` : null;
  }
  // Gripe, covid-19 e dT contam a próxima a partir da última: sem dia não dá.
  if (!l.day && o.base) return `${o.name}: diga o dia, para saber quando é a próxima.`;
  if (l.day > today) return `${o.name}: esse dia ainda não chegou.`;
  if (l.day && birth && l.day < birth) return `${o.name}: esse dia é antes do nascimento.`;
  if (l.price.trim()) {
    const n = parseMoney(l.price);
    if (n === undefined || n > 99999) return `${o.name}: confira o valor.`;
  }
  return null;
}

/** Linha do banco para uma vacina. Vazio nunca vira "de graça"; 0 é de graça. */
export function rowToSave(o: Option, l: Line, mode: Mode, time: string) {
  const vai = mode === "vai";
  const n = l.price.trim() ? parseMoney(l.price) : undefined;
  // "Pagou", sem dizer quanto: continua anotado.
  const kept = o.row?.price == null ? (o.row?.paid ?? null) : null;
  return {
    ...(o.row ? { id: o.row.id } : {}),
    code: codeFor(o, vai ? null : l.day),
    name: o.name,
    dose: o.dose,
    place: l.place || null,
    status: vai ? ("marcada" as const) : ("tomou" as const),
    taken_on: vai ? null : l.day || null,
    due_on: vai ? l.day : null,
    due_time: vai ? time || null : null,
    paid: vai ? null : n === undefined ? kept : n > 0,
    price: vai || !n ? null : n,
  };
}

export const linesTotal = (lines: Line[]): number =>
  Math.round(lines.reduce((s, l) => s + (parseMoney(l.price || "0") ?? 0), 0) * 100) / 100;
