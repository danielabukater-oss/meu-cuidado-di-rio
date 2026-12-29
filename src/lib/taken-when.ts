// "Só quando precisar": mudar o dia e a hora em que tomou com três listas (dia, hora, minutos),
// sem digitar e sem o relógio do celular. Funções puras, testadas em src/test/taken-when.test.ts.
// Chave = "AAAA-MM-DDTHH:MM", a mesma das doses. Nunca passa de agora.

import { dayTitle } from "@/lib/med-doses";
import { addDays, nowKey } from "@/lib/med-schedule";

/** Tomou há pouco e esqueceu de anotar: um toque já anota. */
export const QUICK_AGO = [
  { min: 30, label: "Há 30 min" },
  { min: 60, label: "Há 1 hora" },
  { min: 120, label: "Há 2 horas" },
] as const;

export const agoKey = (min: number, now: Date) => nowKey(new Date(now.getTime() - min * 60000));

/** Anotou há menos de 1 hora: o botão fica marcado, e tocar de novo desmarca. */
export function justTaken(key: string | undefined, now: Date): boolean {
  if (!key) return false;
  const ms = now.getTime() - new Date(`${key}:00`).getTime();
  return ms > -60000 && ms < 3600000;
}

/** Segundo toque logo em seguida é tremor ou pressa, não vontade de desmarcar. */
export const isDoubleTap = (last: number | undefined, now: number) =>
  last !== undefined && now - last < 800;

const pad = (n: number) => String(n).padStart(2, "0");
export const partsOf = (key: string) => ({
  day: key.slice(0, 10),
  hour: key.slice(11, 13),
  min: key.slice(14, 16),
});

/** Troca só o dia, a hora ou os minutos. Se passar de agora, fica agora. */
export function withPart(
  key: string,
  part: Partial<ReturnType<typeof partsOf>>,
  now: Date,
): string {
  const p = { ...partsOf(key), ...part };
  const next = `${p.day}T${p.hour}:${p.min}`;
  const max = nowKey(now);
  return next > max ? max : next;
}

/** Hoje, ontem e os dias da última semana (e o dia da anotação, se for mais antigo). */
export function dayOptions(
  key: string,
  now: Date,
  also?: string,
): { value: string; label: string }[] {
  const today = nowKey(now).slice(0, 10);
  const days = Array.from({ length: 8 }, (_, i) => addDays(today, -i));
  for (const day of [partsOf(key).day, also])
    if (day && day < today && !days.includes(day)) days.push(day);
  days.sort().reverse();
  return days.map((d) => {
    const t = dayTitle(d, today);
    return { value: d, label: d >= addDays(today, -1) ? (t.split(",")[0] ?? t) : t };
  });
}

/** Horas que já passaram no dia escolhido. */
export function hourOptions(key: string, now: Date): string[] {
  const n = partsOf(nowKey(now));
  const last = partsOf(key).day === n.day ? Number(n.hour) : 23;
  return Array.from({ length: last + 1 }, (_, h) => pad(h));
}

/** De 5 em 5 minutos, mais o minuto já anotado (ex.: 37). */
export function minuteOptions(key: string, now: Date): string[] {
  const { min } = partsOf(key);
  const max = nowKey(now);
  const five = Array.from({ length: 12 }, (_, i) => pad(i * 5));
  return [...new Set([...five, min])]
    .sort()
    .filter((m) => m === min || `${key.slice(0, 14)}${m}` <= max);
}
