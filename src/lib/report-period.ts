// Período dos relatórios (mesmo em todas as partes): 7, 15, 30, 60, 90 dias ou datas livres.
import { addDays } from "@/lib/med-schedule";

export const REPORT_DAYS = [7, 15, 30, 60, 90] as const;

const br = (k: string) => k.split("-").reverse().join("/");

/** Quantos dias tem o período (incluindo as duas pontas). */
export function spanDays(from: string, to: string): number {
  const a = new Date(`${from}T12:00`).getTime();
  const b = new Date(`${to}T12:00`).getTime();
  return Math.max(1, Math.round((b - a) / 86400000) + 1);
}

/** Se o período é "últimos N dias" até hoje, devolve N; senão null (datas escolhidas). */
export function periodChoice(from: string, to: string, today: string): number | null {
  if (to !== today) return null;
  const n = spanDays(from, to);
  return addDays(today, -(n - 1)) === from ? n : null;
}

/** "Últimos 30 dias (13/11 a 12/12)" ou "De 01/12/2026 a 10/12/2026". */
export function periodLabel(from: string, to: string, today: string): string {
  const n = periodChoice(from, to, today);
  if (n === 1) return `Hoje (${br(today).slice(0, 5)})`;
  if (n) return `Últimos ${n} dias (${br(from).slice(0, 5)} a ${br(to).slice(0, 5)})`;
  return `De ${br(from)} a ${br(to)}`;
}

/** Fim do dia "até" (para os relatórios que contam "dias até agora"). */
export function endOf(to: string, today: string, now: Date): Date {
  return to >= today ? now : new Date(`${to}T23:59:59`);
}
