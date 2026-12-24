// "Como estou": quando a pessoa sentiu. Atalhos (agora, há 15 min … há 3 h) ou dia + hora.
// Funções puras, testadas em src/test/symptom-when.test.ts.

import { addDays, dayKey } from "@/lib/med-schedule";

export const AGO = [
  { min: 0, label: "Agora", aliases: ["agora", "agorinha", "neste momento"] },
  { min: 15, label: "Há 15 min", aliases: ["quinze minutos", "15 minutos"] },
  { min: 30, label: "Há 30 min", aliases: ["meia hora", "trinta minutos", "30 minutos"] },
  { min: 60, label: "Há 1 hora", aliases: ["uma hora", "1 hora"] },
  { min: 120, label: "Há 2 horas", aliases: ["duas horas", "2 horas"] },
  { min: 180, label: "Há 3 horas", aliases: ["tres horas", "3 horas"] },
] as const;

export type When =
  | { mode: "ago"; min: number }
  /** day: "hoje", "ontem" ou "YYYY-MM-DD"; time: "HH:MM". */
  | { mode: "day"; day: string; time: string };

const pad = (n: number) => String(n).padStart(2, "0");
export const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Para quem não lembra a hora certa. */
export const DAY_PARTS = [
  { time: "08:00", label: "De manhã" },
  { time: "15:00", label: "À tarde" },
  { time: "20:00", label: "À noite" },
] as const;

/** Resumo de uma linha: "Agora", "Há 1 hora" ou o dia e a hora. */
export function whenSummary(w: When, now: Date): string {
  const ago = w.mode === "ago" ? AGO.find((a) => a.min === w.min) : undefined;
  return ago?.label ?? whenText(resolveWhen(w, now));
}

/** Dia escolhido em YYYY-MM-DD. */
export function dayOf(w: Extract<When, { mode: "day" }>, now: Date): string {
  const today = dayKey(now);
  if (w.day === "hoje") return today;
  if (w.day === "ontem") return addDays(today, -1);
  return w.day;
}

/** Data e hora final. Nunca no futuro (se passar de agora, fica agora). */
export function resolveWhen(w: When, now: Date): Date {
  if (w.mode === "ago") return new Date(now.getTime() - w.min * 60000);
  const [h, m] = w.time.split(":").map(Number);
  const [y, mo, d] = dayOf(w, now).split("-").map(Number);
  const out = new Date(y ?? 1970, (mo ?? 1) - 1, d ?? 1, h ?? 0, m ?? 0);
  if (Number.isNaN(out.getTime())) return now;
  return out.getTime() > now.getTime() ? now : out;
}

/** Para editar: transforma o horário salvo em "dia + hora". */
export function whenFromDate(at: Date, now: Date): When {
  const k = dayKey(at);
  const today = dayKey(now);
  const day = k === today ? "hoje" : k === addDays(today, -1) ? "ontem" : k;
  return { mode: "day", day, time: hhmm(at) };
}

export function whenText(d: Date): string {
  const s = d.toLocaleString("pt-BR", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  return s.charAt(0).toUpperCase() + s.slice(1);
}
