// Lógica pura dos alarmes de remédios agrupados por horário.
// Remédios do mesmo horário formam UM grupo com UM alarme ("Café da manhã, 8h, 3 remédios").

export type Frequency =
  | { type: "daily" }
  | { type: "weekdays"; days: number[] } // 0 = domingo ... 6 = sábado
  | { type: "interval"; everyHours: number; firstTime: string } // ex.: a cada 8h a partir de "06:00"
  | { type: "as_needed" }; // só quando precisar: sem horário fixo, registra quando tomar

/**
 * Tipo de uso escolhido no cadastro (pedido do Daniel):
 * - continuous: uso contínuo, sem data para acabar;
 * - period: por um período, com data de fim;
 * - as_needed: só quando precisar (sem horário fixo).
 */
export type UsageKind = "continuous" | "period" | "as_needed";

export function usageOf(med: { frequency: Frequency; endDate?: string | null }): UsageKind {
  if (med.frequency.type === "as_needed") return "as_needed";
  return med.endDate ? "period" : "continuous";
}

export const USAGE_LABEL: Record<UsageKind, string> = {
  continuous: "Uso contínuo",
  period: "Por um período",
  as_needed: "Só quando precisar",
};

export type Medication = {
  id: string;
  name: string;
  dosage: string; // "50 mg"
  pills: number; // comprimidos por horário
  purpose?: string | null;
  photoUrl?: string | null;
  times: string[]; // "08:00" (ignorado quando frequency.type = interval ou as_needed)
  frequency: Frequency;
  startDate: string; // "2026-12-10"
  endDate?: string | null;
  stock?: number | null;
  active?: boolean;
};

/**
 * Situação gravada de uma dose. "missed" (Não respondido) é gravado pelo banco quando o dia
 * acaba sem resposta (ver supabase/migrations); enquanto isso não existe no
 * banco, o app calcula a mesma situação em src/lib/med-doses.ts.
 */
export type DoseStatus = "pending" | "taken" | "skipped" | "snoozed" | "missed";

export type DoseLog = {
  medicationId: string;
  /** ISO local "2026-12-10T08:00" */
  scheduledFor: string;
  status: DoseStatus;
  /** Quando a resposta foi registrada (ISO com fuso). */
  recordedAt?: string | null;
};

export type GroupItem = { med: Medication; status: DoseStatus };
export type DoseGroup = { time: string; label: string; scheduledFor: string; items: GroupItem[] };

const pad = (n: number) => String(n).padStart(2, "0");
export const dayKey = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** "2026-12-10T14:35" no horário local (usado para "tomei agora"). */
export const nowKey = (d: Date) => `${dayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Soma dias a uma data "AAAA-MM-DD". */
export function addDays(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(y ?? 2000, (m ?? 1) - 1, d ?? 1);
  dt.setDate(dt.getDate() + days);
  return dayKey(dt);
}

/** Nome amigável do horário, para o idoso se orientar pela rotina. */
export function periodLabel(time: string): string {
  const h = Number(time.slice(0, 2));
  if (h >= 5 && h < 10) return "Café da manhã";
  if (h >= 10 && h < 12) return "Meio da manhã";
  if (h >= 12 && h < 15) return "Almoço";
  if (h >= 15 && h < 18) return "Tarde";
  if (h >= 18 && h < 21) return "Jantar";
  if (h >= 21 || h < 1) return "Antes de dormir";
  return "Madrugada";
}

/** Remédio "só quando precisar" que ainda vale no dia (dentro de início/fim). */
export function isAsNeededOn(med: Medication, day: Date): boolean {
  if (med.active === false || med.frequency.type !== "as_needed") return false;
  const key = dayKey(day);
  return key >= med.startDate && !(med.endDate && key > med.endDate);
}

/** Desde quando vale cada horário ("09:00" → "2026-12-29T11:45"); ver src/lib/med-since.ts. */
export function sinceOf(f: unknown): Record<string, string> {
  const d = (f as { desde?: unknown } | null | undefined)?.desde;
  return d && typeof d === "object" ? (d as Record<string, string>) : {};
}

/** Doses que a pessoa excluiu ("2026-12-29T08:00"): não eram para existir. */
export function removedOf(f: unknown): string[] {
  const x = (f as { fora?: unknown } | null | undefined)?.fora;
  return Array.isArray(x) ? x.filter((k): k is string => typeof k === "string") : [];
}

/** Horários em que o remédio deve ser tomado no dia, sem os excluídos e sem os que ainda não valiam (cadastro novo). */
export function timesForDay(med: Medication, day: Date): string[] {
  const since = sinceOf(med.frequency);
  const key = dayKey(day);
  const removed = removedOf(med.frequency);
  return allTimes(med, day).filter((t) => {
    const k = `${key}T${t}`;
    return (!since[t] || k >= since[t]) && !removed.includes(k);
  });
}

/** Todos os horários de um dia comum do remédio (estoque e alarme). */
export function allTimes(med: Medication, day: Date): string[] {
  if (med.active === false) return [];
  const key = dayKey(day);
  if (key < med.startDate) return [];
  if (med.endDate && key > med.endDate) return [];
  const f = med.frequency;
  if (f.type === "as_needed") return [];
  if (f.type === "weekdays" && !f.days.includes(day.getDay())) return [];
  if (f.type === "interval") {
    const [h0, m0] = f.firstTime.split(":").map(Number);
    const out: string[] = [];
    const step = Math.max(1, Math.round(f.everyHours));
    for (let h = h0 ?? 0; h < 24; h += step) out.push(`${pad(h)}:${pad(m0 ?? 0)}`);
    return out;
  }
  return [...new Set(med.times)].sort();
}

/** Monta os grupos do dia, em ordem de horário, já com o status de cada remédio. */
export function groupsForDay(meds: Medication[], day: Date, logs: DoseLog[] = []): DoseGroup[] {
  const key = dayKey(day);
  const byTime = new Map<string, GroupItem[]>();
  for (const med of meds) {
    for (const t of timesForDay(med, day)) {
      const scheduledFor = `${key}T${t}`;
      const log = logs.find((l) => l.medicationId === med.id && l.scheduledFor === scheduledFor);
      const list = byTime.get(t) ?? [];
      list.push({ med, status: log?.status ?? "pending" });
      byTime.set(t, list);
    }
  }
  return [...byTime.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([time, items]) => ({
      time,
      label: periodLabel(time),
      scheduledFor: `${key}T${time}`,
      items: items.sort((a, b) => a.med.name.localeCompare(b.med.name, "pt-BR")),
    }));
}

export function groupDone(g: DoseGroup): boolean {
  return g.items.every((i) => i.status === "taken" || i.status === "skipped");
}

/** Próximo grupo ainda não resolvido a partir de agora (ou o primeiro de amanhã). */
export function nextGroup(
  meds: Medication[],
  now: Date,
  logs: DoseLog[] = [],
): DoseGroup | undefined {
  const nowHM = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const today = groupsForDay(meds, now, logs).filter((g) => !groupDone(g));
  const late = today.find((g) => g.time <= nowHM);
  if (late) return late;
  const upcoming = today.find((g) => g.time > nowHM);
  if (upcoming) return upcoming;
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  return groupsForDay(meds, tomorrow, logs)[0];
}

/** Minutos de atraso de um grupo (0 se ainda não chegou a hora). */
export function minutesLate(g: DoseGroup, now: Date): number {
  const [d, t] = g.scheduledFor.split("T");
  const [y, mo, da] = (d ?? "").split("-").map(Number);
  const [h, mi] = (t ?? "").split(":").map(Number);
  const due = new Date(y ?? 0, (mo ?? 1) - 1, da ?? 1, h ?? 0, mi ?? 0);
  return Math.max(0, Math.floor((now.getTime() - due.getTime()) / 60000));
}

/** Regra combinada: 30 min sem confirmação → avisar o familiar. */
export const FAMILY_ALERT_AFTER_MIN = 30;
export function shouldAlertFamily(g: DoseGroup, now: Date): boolean {
  return (
    !groupDone(g) &&
    g.items.some((i) => i.status === "pending") &&
    minutesLate(g, now) >= FAMILY_ALERT_AFTER_MIN
  );
}

/** Dias de estoque restantes (undefined se não controla estoque ou se é "quando precisar"). */
export function stockDaysLeft(med: Medication, day = new Date()): number | undefined {
  if (med.stock == null || med.frequency.type === "as_needed") return undefined;
  const perDay =
    Math.max(1, allTimes({ ...med, startDate: "0000-01-01", endDate: null }, day).length) *
    med.pills;
  return Math.floor(med.stock / perDay);
}
export const LOW_STOCK_DAYS = 5;

/** Regra RFC 5545 para o calendário do celular. */
export function rruleFor(f: Frequency, endDate?: string | null): string {
  const until = endDate ? `;UNTIL=${endDate.replace(/-/g, "")}T235959` : "";
  if (f.type === "weekdays") {
    const map = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
    return `FREQ=WEEKLY;BYDAY=${f.days.map((d) => map[d]).join(",")}${until}`;
  }
  return `FREQ=DAILY${until}`;
}

/** Mensagem pronta de WhatsApp quando o grupo passou do horário. */
export function familyMissedMessage(elderName: string, g: DoseGroup): string {
  const nomes = g.items
    .filter((i) => i.status === "pending")
    .map((i) => `${i.med.name} ${i.med.dosage}`)
    .join(", ");
  return `Cuidar+: ${elderName} ainda não confirmou os remédios das ${g.time.replace(":", "h")} (${g.label}): ${nomes}. Pode dar uma ligada?`;
}
