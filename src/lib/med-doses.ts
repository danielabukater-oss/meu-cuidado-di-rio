// Doses dos remédios: situação de cada dose, resposta tardia, resumo e adesão.
// Funções puras (sem banco), usadas pela Agenda, Histórico e Relatórios.
//
// Situações (pedido do Daniel):
// - Tomado: a pessoa confirmou.
// - Não tomado: a pessoa disse que não tomou.
// - Não respondido: o dia acabou sem resposta (o banco grava "missed" depois da meia-noite;
//   enquanto o banco não tem essa rotina, o app calcula a mesma coisa aqui).
// - Pendente: dose de hoje ainda sem resposta, ou dose futura.
// "Não respondido" NUNCA é contado como "Não tomado".

import {
  addDays,
  dayKey,
  periodLabel,
  timesForDay,
  type DoseLog,
  type Medication,
} from "@/lib/med-schedule";

export type DoseState = "taken" | "skipped" | "missed" | "pending";

export const STATE_TEXT: Record<DoseState, string> = {
  taken: "Tomado",
  skipped: "Não tomado",
  missed: "Não respondido",
  pending: "Pendente",
};

export const STATE_ICON: Record<DoseState, string> = {
  taken: "✅",
  skipped: "❌",
  missed: "⚠️",
  pending: "⏳",
};

export type DoseEntry = {
  /** medicationId|scheduledFor (único) */
  key: string;
  medId: string;
  name: string;
  dosage: string;
  pills: number;
  purpose: string | null;
  /** "AAAA-MM-DDTHH:MM" (horário local previsto) */
  scheduledFor: string;
  date: string;
  time: string;
  /** Café da manhã, Almoço... */
  label: string;
  state: DoseState;
  /** Quando a resposta foi dada (ISO), se houve resposta. */
  answeredAt: string | null;
  /** Resposta dada depois que o dia da dose acabou. */
  late: boolean;
  /** Remédio "só quando precisar" (registro avulso). */
  asNeeded: boolean;
  /** Dose ainda no futuro (não entra na adesão). */
  future: boolean;
};

const pad = (n: number) => String(n).padStart(2, "0");

/** Data local (AAAA-MM-DD) de um instante ISO. */
export const localDay = (iso: string) => dayKey(new Date(iso));

/** "HH:MM" local de um instante ISO. */
export const localTime = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** Resposta tardia: registrada num dia depois do dia previsto da dose. */
export function isLate(scheduledFor: string, answeredAt: string | null | undefined): boolean {
  if (!answeredAt) return false;
  return localDay(answeredAt) > scheduledFor.slice(0, 10);
}

/** Situação de uma dose a partir do que está gravado e do dia de hoje. */
export function stateOf(
  logStatus: DoseLog["status"] | undefined,
  scheduledFor: string,
  today: string,
): DoseState {
  if (logStatus === "taken") return "taken";
  if (logStatus === "skipped") return "skipped";
  if (logStatus === "missed") return "missed";
  // Sem resposta (ou só "adiado"): passou o dia → Não respondido; senão, Pendente.
  return scheduledFor.slice(0, 10) < today ? "missed" : "pending";
}

export const parseDay = (k: string) => {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y ?? 2000, (m ?? 1) - 1, d ?? 1, 12);
};

/** Lista de dias "AAAA-MM-DD" de `from` até `to` (inclusive). */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let k = from; k <= to && out.length < 1200; k = addDays(k, 1)) out.push(k);
  return out;
}

/**
 * Todas as doses entre `from` e `to` (datas locais, inclusive), em ordem de horário.
 * Inclui as doses previstas pelo cadastro e tudo o que foi anotado (mesmo de remédio
 * já apagado da lista de ativos ou com horário mudado depois).
 */
export function buildDoses(
  meds: Medication[],
  logs: DoseLog[],
  from: string,
  to: string,
  now: Date,
): DoseEntry[] {
  const today = dayKey(now);
  const nowK = `${today}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const byId = new Map(meds.map((m) => [m.id, m]));
  const logByKey = new Map<string, DoseLog>();
  for (const l of logs) logByKey.set(`${l.medicationId}|${l.scheduledFor}`, l);
  const out = new Map<string, DoseEntry>();
  const add = (med: Medication, scheduledFor: string, log: DoseLog | undefined) => {
    const key = `${med.id}|${scheduledFor}`;
    if (out.has(key)) return;
    const asNeeded = med.frequency.type === "as_needed";
    const state = stateOf(log?.status, scheduledFor, today);
    const answered = state === "taken" || state === "skipped";
    const answeredAt = answered ? (log?.recordedAt ?? null) : null;
    out.set(key, {
      key,
      medId: med.id,
      name: med.name,
      dosage: med.dosage,
      pills: med.pills,
      purpose: med.purpose ?? null,
      scheduledFor,
      date: scheduledFor.slice(0, 10),
      time: scheduledFor.slice(11, 16),
      label: periodLabel(scheduledFor.slice(11, 16)),
      state,
      answeredAt,
      // "Quando precisar" não tem hora prevista: anotar depois não é resposta tardia.
      late: !asNeeded && answered && isLate(scheduledFor, answeredAt),
      asNeeded,
      // Tomou antes da hora (ou agora mesmo): já aconteceu, entra nas contas.
      future: scheduledFor > nowK && !answered,
    });
  };
  for (const day of daysBetween(from, to)) {
    const d = parseDay(day);
    for (const med of meds) {
      if (med.active === false) continue;
      for (const t of timesForDay(med, d)) {
        const sf = `${day}T${t}`;
        add(med, sf, logByKey.get(`${med.id}|${sf}`));
      }
    }
  }
  for (const l of logs) {
    const day = l.scheduledFor.slice(0, 10);
    // "Adiado" sozinho não é resposta: só aparece se a dose ainda está na agenda (acima).
    if (day < from || day > to || l.status === "pending" || l.status === "snoozed") continue;
    const med = byId.get(l.medicationId);
    if (med) add(med, l.scheduledFor, l);
  }
  return [...out.values()].sort(
    (a, b) => a.scheduledFor.localeCompare(b.scheduledFor) || a.name.localeCompare(b.name, "pt-BR"),
  );
}

export type DoseFilter = {
  /** Vazio ou ausente = todos os remédios. */
  medIds?: string[];
  /** Vazio ou ausente = todas as situações. */
  states?: DoseState[];
};

export function filterDoses(doses: DoseEntry[], f: DoseFilter): DoseEntry[] {
  return doses.filter(
    (d) =>
      (!f.medIds?.length || f.medIds.includes(d.medId)) &&
      (!f.states?.length || f.states.includes(d.state)),
  );
}

export type DoseSummary = {
  /** Doses previstas até agora (sem as futuras). */
  expected: number;
  /** Tomadas entre as previstas (é o que vale na adesão). */
  taken: number;
  /** Tomadas de remédio "só quando precisar": não eram previstas. */
  extra: number;
  /** Tudo o que tomou: previstas + quando precisou. É o número que a pessoa espera ver. */
  takenAll: number;
  skipped: number;
  missed: number;
  /** Doses de hoje que já passaram da hora e ainda estão sem resposta. */
  pending: number;
  late: number;
  /** % tomadas sobre as doses previstas até agora. */
  adherence: number;
  /** % que a pessoa disse que não tomou. */
  skippedPct: number;
  /** % sem resposta. */
  missedPct: number;
};

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);

/**
 * Resumo e adesão. Doses futuras ficam fora. "Pendente" de hoje (ainda no prazo) também
 * fica fora do cálculo, para não contar como falha algo que ainda pode ser tomado.
 * Adesão = tomadas ÷ (tomadas + não tomadas + não respondidas).
 */
export function summarize(doses: DoseEntry[]): DoseSummary {
  const extra = doses.filter((d) => d.asNeeded && d.state === "taken").length;
  const past = doses.filter((d) => !d.future && !d.asNeeded);
  const taken = past.filter((d) => d.state === "taken").length;
  const skipped = past.filter((d) => d.state === "skipped").length;
  const missed = past.filter((d) => d.state === "missed").length;
  const pending = past.filter((d) => d.state === "pending").length;
  const expected = taken + skipped + missed;
  return {
    expected,
    taken,
    extra,
    takenAll: taken + extra,
    skipped,
    missed,
    pending,
    late: past.filter((d) => d.late).length,
    adherence: pct(taken, expected),
    skippedPct: pct(skipped, expected),
    missedPct: pct(missed, expected),
  };
}

export const fmtPct = (n: number) => `${String(n).replace(".", ",")}%`;
/** Adesão em texto. Sem dose prevista não existe adesão: "0%" pareceria que a pessoa falhou. */
export const adherenceText = (s: DoseSummary) => (s.expected ? fmtPct(s.adherence) : "—");

/** Hora em que tomou de verdade; sem ter tomado, só a prevista. `day`: tomou em outro dia. */
export function takenAt(d: DoseEntry): {
  time: string | null;
  day: string | null;
  planned: string | null;
} {
  if (d.state !== "taken") return { time: null, day: null, planned: d.time };
  if (d.asNeeded) return { time: d.time, day: null, planned: null };
  if (!d.answeredAt) return { time: null, day: null, planned: d.time };
  const day = localDay(d.answeredAt);
  return {
    time: localTime(d.answeredAt),
    day: day === d.date ? null : day,
    planned: d.time,
  };
}

/** Do mais recente ao mais antigo, pela hora em que tomou (ou a prevista, se não tomou). */
export function newestFirst(doses: DoseEntry[]): DoseEntry[] {
  const at = (d: DoseEntry) => {
    const t = takenAt(d);
    return `${t.day ?? d.date}T${t.time ?? d.time}`;
  };
  return [...doses].sort(
    (a, b) => at(b).localeCompare(at(a)) || a.name.localeCompare(b.name, "pt-BR"),
  );
}

export type DayGroup = { date: string; doses: DoseEntry[]; summary: DoseSummary };

/** Agrupa por dia (mais recente primeiro, ou o contrário com `asc`). */
export function byDay(doses: DoseEntry[], asc = false): DayGroup[] {
  const map = new Map<string, DoseEntry[]>();
  for (const d of doses) map.set(d.date, [...(map.get(d.date) ?? []), d]);
  return [...map.entries()]
    .sort(([a], [b]) => (asc ? a.localeCompare(b) : b.localeCompare(a)))
    .map(([date, list]) => ({ date, doses: list, summary: summarize(list) }));
}

export type MedSummary = { medId: string; name: string; dosage: string } & DoseSummary;

export function byMed(doses: DoseEntry[]): MedSummary[] {
  const map = new Map<string, DoseEntry[]>();
  for (const d of doses) map.set(d.medId, [...(map.get(d.medId) ?? []), d]);
  return [...map.values()]
    .map((list) => ({
      medId: list[0]!.medId,
      name: list[0]!.name,
      dosage: list[0]!.dosage,
      ...summarize(list),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

/** Grupos de horário de um dia (para a Agenda): "Café da manhã – 08h00". */
export function slotsOf(doses: DoseEntry[]): { time: string; label: string; doses: DoseEntry[] }[] {
  const map = new Map<string, DoseEntry[]>();
  for (const d of doses) map.set(d.time, [...(map.get(d.time) ?? []), d]);
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([time, list]) => ({ time, label: periodLabel(time), doses: list }));
}

/** "08/12/2026" */
export const brDate = (k: string) => k.split("-").reverse().join("/");
/** "08h00" */
export const brTime = (t: string) => t.replace(":", "h");

/**
 * O que fica no Registro de hoje: sem resposta, ou de hora que ainda vai chegar.
 * Respondida e já passou da hora: sai daqui e fica só no Histórico.
 */
export const stillToday = (doses: DoseEntry[], nowHM: string): DoseEntry[] =>
  doses.filter((d) => d.time > nowHM || d.state === "pending" || d.state === "missed");

/** "Segunda, 07/12" */
export function dayTitle(k: string, today: string): string {
  if (k === today) return `Hoje, ${brDate(k).slice(0, 5)}`;
  if (k === addDays(today, -1)) return `Ontem, ${brDate(k).slice(0, 5)}`;
  if (k === addDays(today, 1)) return `Amanhã, ${brDate(k).slice(0, 5)}`;
  const w = parseDay(k).toLocaleDateString("pt-BR", { weekday: "long" }).split("-")[0] ?? "";
  return `${w.charAt(0).toUpperCase()}${w.slice(1)}, ${brDate(k).slice(0, 5)}`;
}

/** Como `dayTitle`, com o ano quando não é o de hoje: "Terça, 08/12/2026". */
export const dayYearTitle = (k: string, today: string): string =>
  `${dayTitle(k, today)}${k.slice(0, 4) === today.slice(0, 4) ? "" : `/${k.slice(0, 4)}`}`;

/** Texto da confirmação: "08/12 às 09h10 (resposta tardia)". */
export function answerText(d: DoseEntry): string {
  if (!d.answeredAt) return d.state === "missed" ? "Sem resposta" : "—";
  const day = localDay(d.answeredAt);
  const t = brTime(localTime(d.answeredAt));
  const when = day === d.date ? `às ${t}` : `${brDate(day).slice(0, 5)} às ${t}`;
  return d.late ? `${when} (tardia)` : when;
}

export type MedDay = Pick<DoseEntry, "medId" | "name" | "dosage" | "pills"> & { times: string[] };

/** Doses de um dia agrupadas por remédio, na ordem do primeiro horário de cada um. */
export function dosesByMed(doses: DoseEntry[]): MedDay[] {
  const m = new Map<string, MedDay>();
  for (const d of [...doses].sort((a, b) => a.time.localeCompare(b.time))) {
    const had = m.get(d.medId);
    if (!had)
      m.set(d.medId, {
        medId: d.medId,
        name: d.name,
        dosage: d.dosage,
        pills: d.pills,
        times: [d.time],
      });
    else if (!had.times.includes(d.time)) had.times.push(d.time);
  }
  return [...m.values()];
}

/** "08:00" → "8h"; "14:30" → "14h30". */
export const shortTime = (t: string) =>
  t
    .replace(/^0(?=\d)/, "")
    .replace(":00", "h")
    .replace(":", "h");

export const pillsText = (n: number) =>
  `${String(n).replace(".", ",")} ${n === 1 ? "comprimido" : "comprimidos"}`;

/** "50 mg · 1 comprimido". Gotas, ml, colher ou jato: só a dose, porque não é comprimido. */
export const doseText = (dosage: string, pills: number): string =>
  pills === 1 && /gota|ml\b|colher|jato|spray|puff/i.test(dosage)
    ? dosage
    : [dosage, pillsText(pills)].filter(Boolean).join(" · ");
