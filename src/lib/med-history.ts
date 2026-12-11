// Remédios: alarme ligado/desligado por remédio e histórico de doses em tabela.
// Funções puras, sem mudar o banco: o alarme fica no JSON de frequência que já existe.
import {
  dayKey,
  groupsForDay,
  nowKey,
  type DoseLog,
  type DoseStatus,
  type Frequency,
  type Medication,
} from "@/lib/med-schedule";

type WithAlarm = { alarm?: boolean };

/** Alarme do remédio está ligado? (padrão: ligado) */
export const alarmOn = (f: Frequency | null | undefined): boolean =>
  (f as WithAlarm | null | undefined)?.alarm !== false;

/** Mesma frequência, com o alarme ligado ou desligado. */
export function withAlarm(f: Frequency, on: boolean): Frequency {
  const rest = { ...(f as Frequency & WithAlarm) };
  delete rest.alarm;
  return (on ? rest : { ...rest, alarm: false }) as Frequency;
}

export type HistStatus = Exclude<DoseStatus, "pending"> | "missing";

export const HIST_TEXT: Record<HistStatus, string> = {
  taken: "Tomado",
  skipped: "Não tomado",
  snoozed: "Adiado",
  missed: "Não respondido",
  missing: "Sem registro",
};

export const HIST_ICON: Record<HistStatus, string> = {
  taken: "✅",
  skipped: "❌",
  snoozed: "⏰",
  missed: "⚠️",
  missing: "⚠️",
};

export type DoseHistRow = {
  key: string;
  medId: string;
  name: string;
  dosage: string;
  /** AAAA-MM-DD */
  date: string;
  /** HH:MM */
  time: string;
  status: HistStatus;
};

/**
 * Histórico dos últimos `days` dias (até agora), em ordem cronológica.
 * Inclui as doses do horário que já passou (sem registro = "Sem registro") e tudo o que
 * foi anotado (inclusive "quando precisar" e remédios já desativados).
 */
export function doseHistory(
  all: Medication[],
  active: Medication[],
  logs: DoseLog[],
  days: number,
  now: Date,
): DoseHistRow[] {
  const limit = nowKey(now);
  const first = new Date(now);
  first.setDate(first.getDate() - (days - 1));
  const since = `${dayKey(first)}T00:00`;
  const byId = new Map(all.map((m) => [m.id, m]));
  const out = new Map<string, DoseHistRow>();
  const add = (med: Medication, scheduledFor: string, status: HistStatus) => {
    const key = `${med.id}|${scheduledFor}`;
    if (out.has(key)) return;
    out.set(key, {
      key,
      medId: med.id,
      name: med.name,
      dosage: med.dosage,
      date: scheduledFor.slice(0, 10),
      time: scheduledFor.slice(11, 16),
      status,
    });
  };
  for (let i = 0; i < days; i++) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    for (const g of groupsForDay(active, d, logs)) {
      if (g.scheduledFor > limit) continue;
      for (const it of g.items)
        add(it.med, g.scheduledFor, it.status === "pending" ? "missing" : it.status);
    }
  }
  for (const l of logs) {
    if (l.scheduledFor < since || l.scheduledFor > limit || l.status === "pending") continue;
    const med = byId.get(l.medicationId);
    if (med) add(med, l.scheduledFor, l.status);
  }
  return [...out.values()].sort(
    (a, b) =>
      `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`) ||
      a.name.localeCompare(b.name, "pt-BR"),
  );
}
