// Remédio cadastrado (ou horário novo) vale daqui para a frente, nunca para trás: cadastrou ao
// meio-dia com 9h, 12h e 18h → hoje só 12h e 18h; as 9h começam no próximo dia.
// O começo de cada horário fica no JSON de frequência: { desde: { "09:00": "2026-12-29T11:45" } }.
// Funções puras, testadas em src/test/med-since.test.ts.

import {
  addDays,
  allTimes,
  nowKey,
  removedOf,
  sinceOf,
  type DoseLog,
  type Frequency,
  type Medication,
} from "@/lib/med-schedule";

/** Demora a preencher: o horário de até 30 minutos atrás ainda vale hoje. */
const GRACE_MIN = 30;
export const sinceKey = (now: Date) => nowKey(new Date(now.getTime() - GRACE_MIN * 60000));

type Plan = Pick<Medication, "frequency" | "times">;
/** Horários do cadastro, sem olhar dia da semana nem começo e fim. */
const timesOf = (p: Plan): string[] =>
  p.frequency.type === "as_needed"
    ? []
    : p.frequency.type === "interval"
      ? allTimes(
          { ...p, id: "", name: "", dosage: "", pills: 1, startDate: "0000-01-01" },
          new Date(),
        )
      : [...new Set(p.times)].sort();

/** Frequência a salvar: horário novo começa agora; o que já existia continua como estava. */
export function withSince(next: Plan, old: Plan | undefined, now: Date): Frequency {
  const had = old ? timesOf(old) : [];
  const was = old ? sinceOf(old.frequency) : {};
  const desde: Record<string, string> = {};
  for (const t of timesOf(next)) {
    if (!had.includes(t)) desde[t] = sinceKey(now);
    else if (was[t]) desde[t] = was[t];
  }
  const f = { ...next.frequency } as Frequency & {
    desde?: Record<string, string>;
    fora?: string[];
  };
  delete f.desde;
  delete f.fora;
  const fora = removedOf(old?.frequency);
  return Object.assign(f, Object.keys(desde).length ? { desde } : {}, fora.length ? { fora } : {});
}

/** Horários novos que já passaram hoje: só começam no próximo dia (aviso no cadastro). */
export function startsLater(next: Plan, old: Plan | undefined, now: Date): string[] {
  const had = old ? timesOf(old) : [];
  const cut = sinceKey(now);
  const today = nowKey(now).slice(0, 10);
  return timesOf(next).filter((t) => !had.includes(t) && `${today}T${t}` < cut);
}

/** Mesma frequência, sem aquela dose (só ela: os outros dias continuam). */
export const withoutDose = (f: Frequency, key: string): Frequency =>
  Object.assign({ ...f }, { fora: [...new Set([...removedOf(f), key])].sort() });

/**
 * De madrugada o banco grava "não respondido" nos 3 últimos dias, sem conhecer o começo de cada
 * horário. O que ele gravou antes do começo não vale; resposta da pessoa sempre vale.
 */
export function dropBeforeSince(logs: DoseLog[], meds: Medication[]): DoseLog[] {
  const by = new Map(meds.map((m) => [m.id, sinceOf(m.frequency)]));
  const removed = new Set(meds.flatMap((m) => removedOf(m.frequency).map((k) => `${m.id}|${k}`)));
  return logs.filter((l) => {
    if (l.status === "missed" && removed.has(`${l.medicationId}|${l.scheduledFor}`)) return false;
    const from = by.get(l.medicationId)?.[l.scheduledFor.slice(11, 16)];
    if (l.status !== "missed" || !from) return true;
    return l.scheduledFor >= from || l.scheduledFor.slice(0, 10) < addDays(from.slice(0, 10), -3);
  });
}
