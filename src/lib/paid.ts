import { fmtMoney, parseMoney } from "@/lib/appointments";

/** "Pagou? Quanto?" na tela: um valor por item (chave "" quando é um só). */
export type Paid = { paid: boolean | null; vals: Record<string, string> };
export const NO_PAID: Paid = { paid: null, vals: {} };
const MAX = 99999;

type Row = { paid?: boolean | null; price?: number | string | null };

export const paidFrom = (r: Row): Paid => ({
  paid: r.paid ?? null,
  vals: r.price == null ? {} : { "": Number(r.price).toFixed(2).replace(".", ",") },
});

/** Valor escrito que não dá para entender: não salva calado. */
export function badPaid(p: Paid, keys: string[] = [""]): string | null {
  if (!p.paid) return null;
  const bad = keys.some((k) => {
    const t = p.vals[k]?.trim();
    const n = t ? parseMoney(t) : 0;
    return n === undefined || n > MAX;
  });
  return bad ? "Confira o valor que pagou." : null;
}

export const paidCols = (p: Paid, key = "") => ({
  paid: p.paid,
  price: p.paid && p.vals[key]?.trim() ? (parseMoney(p.vals[key]) ?? null) : null,
});

/** "R$ 150,00", "Pagou" ou "" (de graça ou não respondeu). */
export const paidLabel = (r: Row) =>
  r.paid ? (r.price == null ? "Pagou" : fmtMoney(Number(r.price))) : "";

export const paidTotal = (rows: Row[]) =>
  Math.round(rows.reduce((s, r) => s + (r.paid ? Number(r.price ?? 0) : 0), 0) * 100) / 100;
