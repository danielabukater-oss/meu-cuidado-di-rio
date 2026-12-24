// Regras das consultas (puras e testáveis): observações, anotação depois da consulta,
// tempo entre consultas, resumo por médico e sugestões automáticas.
// Tudo é guardado na coluna `notes` que já existe (sem mudar o banco).

export type Appt = {
  id: string;
  doctor: string;
  specialty: string | null;
  place: string | null;
  starts_at: string;
  questions: string[];
  notes: string | null;
};

export type VisitKind = "primeira" | "retorno";

/** Registro da consulta ("Registrar consulta"). Tudo opcional, menos `at`. */
export type AfterVisit = {
  /** Foi realizada? Sem resposta = pendente de confirmação. */
  done?: boolean;
  /** Primeira consulta ou retorno. */
  kind?: VisitKind;
  /** Orientações do médico (o que o médico disse). */
  said?: string;
  /** Recomendações e próximos passos. */
  next?: string;
  /** Valor da consulta em reais (opcional). */
  price?: number;
  /** Foi paga? */
  paid?: boolean;
  /** Observações do registro. */
  notes?: string;
  /** Exames pedidos. */
  exams?: string;
  /** Mudança de remédio. */
  meds?: string;
  /** Quando voltar, como foi falado ("30 dias", "3 meses"...). */
  returnIn?: string;
  /** Dia do retorno (AAAA-MM-DD), calculado ou escolhido. */
  returnDate?: string;
  /** Consulta de retorno que este registro pôs na agenda. */
  returnId?: string;
  /** Quando a anotação foi feita (ISO). */
  at: string;
};

export type ApptNotes = {
  /** Observação livre do agendamento. */
  obs: string;
  /** Atalhos marcados ("Levar exames", "Ir em jejum"...). */
  tags: string[];
  /** Tipo já na marcação: o retorno aparece como "Retorno" na agenda. */
  kind?: VisitKind;
  after?: AfterVisit;
};

export const OBS_TAGS = [
  "Levar exames",
  "Ir em jejum",
  "Levar a lista de remédios",
  "Levar documento e carteirinha",
  "Ir acompanhado",
  "Chegar 15 minutos antes",
];

export const RETURN_OPTIONS: { label: string; days?: number; months?: number }[] = [
  { label: "15 dias", days: 15 },
  { label: "30 dias", days: 30 },
  { label: "2 meses", months: 2 },
  { label: "3 meses", months: 3 },
  { label: "6 meses", months: 6 },
  { label: "1 ano", months: 12 },
];

/** Lê a coluna notes: aceita o formato novo (JSON) e o texto antigo. */
export function parseNotes(notes: string | null | undefined): ApptNotes {
  const raw = (notes ?? "").trim();
  if (raw.startsWith("{")) {
    try {
      const j = JSON.parse(raw) as Partial<ApptNotes> & { v?: number };
      return {
        obs: typeof j.obs === "string" ? j.obs : "",
        tags: Array.isArray(j.tags) ? j.tags.filter((t): t is string => typeof t === "string") : [],
        ...(j.kind === "retorno" || j.kind === "primeira" ? { kind: j.kind } : {}),
        ...(j.after && typeof j.after === "object" ? { after: j.after } : {}),
      };
    } catch {
      /* texto que só começa com "{" */
    }
  }
  return { obs: raw, tags: [] };
}

/** Grava na coluna notes. Vazio vira null. */
export function serializeNotes(n: ApptNotes): string | null {
  const obs = n.obs.trim();
  if (!obs && !n.tags.length && !n.after && !n.kind) return null;
  return JSON.stringify({
    v: 1,
    obs,
    tags: n.tags,
    ...(n.kind ? { kind: n.kind } : {}),
    ...(n.after ? { after: n.after } : {}),
  });
}

/** Texto curto da observação para mostrar e para o relatório. */
export function notesText(n: ApptNotes): string {
  return [...n.tags, n.obs].filter(Boolean).join(" · ");
}

const pad = (n: number) => String(n).padStart(2, "0");
export const dayKeyOf = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const DAY = 86400000;

/** Dia do retorno a partir do dia da consulta e da opção escolhida. */
export function returnDateFrom(startsAt: string, label: string): string | undefined {
  const o = RETURN_OPTIONS.find((r) => r.label === label);
  if (!o) return undefined;
  const d = new Date(startsAt);
  if (o.days) d.setDate(d.getDate() + o.days);
  if (o.months) {
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + o.months);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last));
  }
  return dayKeyOf(d);
}

/** Consultório não abre no fim de semana: sábado e domingo viram a segunda seguinte. */
export function onWeekday(day: string): string {
  const d = new Date(`${day}T12:00`);
  const w = d.getDay();
  if (w === 6) d.setDate(d.getDate() + 2);
  if (w === 0) d.setDate(d.getDate() + 1);
  return dayKeyOf(d);
}

/** Tipo da consulta: o do registro vale mais que o da marcação. */
export const kindOf = (a: Pick<Appt, "notes">): VisitKind | undefined => {
  const n = parseNotes(a.notes);
  return n.after?.kind ?? n.kind;
};

/** Botão de resposta pronta: põe ou tira o item do texto ("Sangue, Urina"). */
export function toggleItem(text: string, item: string): string {
  const parts = text
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  return (parts.includes(item) ? parts.filter((x) => x !== item) : [...parts, item]).join(", ");
}
export const hasItem = (text: string, item: string) =>
  text.split(",").some((x) => x.trim() === item);

/** Mesmo médico, mesmo que escrito diferente ("Dra. Ana", "dra ana"). */
export function doctorKey(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\b(dr|dra|doutor|doutora)\b\.?/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export const daysBetween = (a: string, b: string) =>
  Math.round((new Date(b).getTime() - new Date(a).getTime()) / DAY);

/** "45 dias", "3 meses", "1 ano e 2 meses". */
export function spanText(days: number): string {
  const d = Math.abs(Math.round(days));
  if (d < 1) return "no mesmo dia";
  if (d < 60) return `${d} dia${d === 1 ? "" : "s"}`;
  const months = Math.round(d / 30.44);
  if (months < 12) return `${months} meses`;
  const y = Math.floor(months / 12);
  const m = months % 12;
  return `${y} ano${y > 1 ? "s" : ""}${m ? ` e ${m} ${m === 1 ? "mês" : "meses"}` : ""}`;
}

/** Já passou? Conta como passada 3 horas depois do horário marcado. */
export const isPast = (a: Appt, now: Date) =>
  new Date(a.starts_at).getTime() < now.getTime() - 3 * 3600000;

const byDate = (a: Appt, b: Appt) => a.starts_at.localeCompare(b.starts_at);

// ---------- Registro, Próximas e Histórico ----------

/** Já foi registrada (a pessoa respondeu se foi realizada)? */
export const isRegistered = (a: Appt) => typeof parseNotes(a.notes).after?.done === "boolean";

export type VisitStatus = "proxima" | "pendente" | "realizada" | "nao_realizada";

/**
 * Situação da consulta. Passar da data NÃO quer dizer que foi realizada: fica "pendente"
 * até a pessoa responder.
 */
export function visitStatus(a: Appt, now: Date): VisitStatus {
  const done = parseNotes(a.notes).after?.done;
  if (done === true) return "realizada";
  if (done === false) return "nao_realizada";
  return isPast(a, now) ? "pendente" : "proxima";
}

export const STATUS_TEXT: Record<VisitStatus, string> = {
  proxima: "Marcada",
  pendente: "Pendente",
  realizada: "Sim",
  nao_realizada: "Não",
};

/** Vai para o Histórico: a data passou, ou já foi registrada e o horário já começou. */
export const inHistory = (a: Appt, now: Date) =>
  isPast(a, now) || (isRegistered(a) && new Date(a.starts_at).getTime() <= now.getTime());

/** Próximas: da mais perto para a mais longe. */
export const upcoming = (appts: Appt[], now: Date) =>
  appts.filter((a) => !inHistory(a, now)).sort(byDate);

/** Histórico em ordem cronológica (da mais antiga para a mais recente). */
export const history = (appts: Appt[], now: Date) =>
  appts.filter((a) => inHistory(a, now)).sort(byDate);

/** Só as consultas registradas, em ordem cronológica; opcional: de um médico. */
export const registered = (appts: Appt[], doctor?: string) =>
  appts
    .filter((a) => isRegistered(a) && (!doctor || doctorKey(a.doctor) === doctorKey(doctor)))
    .sort(byDate);

/** Médicos que têm consulta registrada (nome mais recente de cada um). */
export function registeredDoctors(
  appts: Appt[],
): { key: string; doctor: string; specialty: string | null; total: number }[] {
  const m = new Map<
    string,
    { key: string; doctor: string; specialty: string | null; total: number }
  >();
  for (const a of registered(appts)) {
    const key = doctorKey(a.doctor) || a.doctor;
    const prev = m.get(key);
    m.set(key, {
      key,
      doctor: a.doctor,
      specialty: a.specialty ?? prev?.specialty ?? null,
      total: (prev?.total ?? 0) + 1,
    });
  }
  return [...m.values()].sort((a, b) => a.doctor.localeCompare(b.doctor, "pt-BR"));
}

/** Primeira consulta ou retorno: retorno se já houve consulta antes com o mesmo médico. */
export function defaultKind(
  appts: Appt[],
  doctor: string,
  startsAt: string,
  id?: string,
): VisitKind {
  const k = doctorKey(doctor);
  if (!k) return "primeira";
  return appts.some((a) => a.id !== id && doctorKey(a.doctor) === k && a.starts_at < startsAt)
    ? "retorno"
    : "primeira";
}

export const KIND_TEXT: Record<VisitKind, string> = {
  primeira: "Primeira consulta",
  retorno: "Retorno",
};

/** Mesma consulta já cadastrada (mesmo médico, mesmo dia)? Evita duplicar. */
export function findSameVisit(appts: Appt[], doctor: string, day: string, id?: string) {
  const k = doctorKey(doctor);
  return appts.find(
    (a) => a.id !== id && doctorKey(a.doctor) === k && dayKeyOf(new Date(a.starts_at)) === day,
  );
}

/** "150", "150,50", "R$ 1.200,00" → número. Vazio ou inválido → undefined. */
export function parseMoney(s: string): number | undefined {
  const t = s.replace(/[^\d.,]/g, "");
  if (!t) return undefined;
  const norm = t.includes(",")
    ? t.replace(/\./g, "").replace(",", ".")
    : /^\d{1,3}(\.\d{3})+$/.test(t)
      ? t.replace(/\./g, "")
      : t;
  const n = Number(norm);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : undefined;
}

export const fmtMoney = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Texto da coluna "Valor pago". */
export function paidText(after?: AfterVisit): string {
  if (!after) return "—";
  if (after.price != null)
    return after.paid === false ? `${fmtMoney(after.price)} (não pago)` : fmtMoney(after.price);
  if (after.paid === true) return "Pago";
  if (after.paid === false) return "Não pago";
  return "—";
}

/** Dias desde a consulta anterior (qualquer médico) e desde a anterior com o mesmo médico. */
export function gaps(appts: Appt[]): Record<string, { any?: number; sameDoctor?: number }> {
  const sorted = [...appts].sort(byDate);
  const out: Record<string, { any?: number; sameDoctor?: number }> = {};
  const lastBy = new Map<string, Appt>();
  let prev: Appt | undefined;
  for (const a of sorted) {
    const k = doctorKey(a.doctor);
    const same = lastBy.get(k);
    out[a.id] = {
      ...(prev ? { any: daysBetween(prev.starts_at, a.starts_at) } : {}),
      ...(same ? { sameDoctor: daysBetween(same.starts_at, a.starts_at) } : {}),
    };
    lastBy.set(k, a);
    prev = a;
  }
  return out;
}

export type DoctorStats = {
  key: string;
  doctor: string;
  specialty: string | null;
  total: number;
  done: number;
  last?: Appt;
  next?: Appt;
  /** Média de dias entre as consultas com esse médico. */
  avgDays?: number;
  intervals: number[];
};

export function byDoctor(appts: Appt[], now: Date): DoctorStats[] {
  const groups = new Map<string, Appt[]>();
  for (const a of [...appts].sort(byDate)) {
    const k = doctorKey(a.doctor) || a.doctor;
    groups.set(k, [...(groups.get(k) ?? []), a]);
  }
  return [...groups.entries()]
    .map(([key, list]) => {
      const past = list.filter((a) => isPast(a, now));
      const future = list.filter((a) => !isPast(a, now));
      const intervals = list
        .slice(1)
        .map((a, i) => daysBetween(list[i]?.starts_at ?? "", a.starts_at));
      const latest = list[list.length - 1];
      return {
        key,
        doctor: latest?.doctor ?? key,
        specialty: [...list].reverse().find((a) => a.specialty)?.specialty ?? null,
        total: list.length,
        done: past.length,
        ...(past.length ? { last: past[past.length - 1] } : {}),
        ...(future.length ? { next: future[0] } : {}),
        ...(intervals.length
          ? { avgDays: Math.round(intervals.reduce((s, n) => s + n, 0) / intervals.length) }
          : {}),
        intervals,
      } satisfies DoctorStats;
    })
    .sort((a, b) =>
      (b.last?.starts_at ?? b.next?.starts_at ?? "").localeCompare(
        a.last?.starts_at ?? a.next?.starts_at ?? "",
      ),
    );
}

// ---------- Sugestões automáticas ----------

export type SymptomLite = { symptom: string; intensity: number | null; logged_at: string };

export type Suggestion =
  | { kind: "prepare"; text: string; appt: Appt }
  | { kind: "annotate"; text: string; appt: Appt }
  | { kind: "return_due"; text: string; appt: Appt; date: string; overdue: boolean }
  | { kind: "long_time"; text: string; appt: Appt }
  | { kind: "question"; text: string; question: string; target?: Appt };

const fmtDay = (k: string) => {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y ?? 2000, (m ?? 1) - 1, d ?? 1).toLocaleDateString("pt-BR", {
    day: "numeric",
    month: "long",
  });
};

/** Pergunta para o médico a partir do sintoma anotado. */
export function questionFor(symptom: string, times: number, max: number): string {
  const s = symptom.toLowerCase();
  const vezes = `${times} ${times === 1 ? "vez" : "vezes"}`;
  return max >= 7
    ? `Tive ${s} forte (${max}/10), ${vezes} no último mês. O que pode ser e o que devo fazer?`
    : `Tive ${s} ${vezes} no último mês. É preciso investigar?`;
}

export function suggestions(appts: Appt[], symptoms: SymptomLite[], now: Date): Suggestion[] {
  const out: Suggestion[] = [];
  const t = now.getTime();
  const sorted = [...appts].sort(byDate);
  const future = sorted.filter((a) => !isPast(a, now));
  const next = future[0];
  const today = dayKeyOf(now);
  const hasLaterWithDoctor = (a: Appt) =>
    sorted.some(
      (b) =>
        b.id !== a.id && b.starts_at > a.starts_at && doctorKey(b.doctor) === doctorKey(a.doctor),
    );

  // 1. Preparar a próxima consulta (até 7 dias antes).
  for (const a of future) {
    const days = Math.ceil((new Date(a.starts_at).getTime() - t) / DAY);
    if (days > 7) break;
    const quando = days <= 0 ? "hoje" : days === 1 ? "amanhã" : `em ${days} dias`;
    const n = parseNotes(a.notes);
    const lembrar = n.tags.length ? ` Lembre: ${n.tags.join(", ").toLowerCase()}.` : "";
    out.push({
      kind: "prepare",
      appt: a,
      text: `Consulta com ${a.doctor} ${quando}. Veja as perguntas e leve o resumo.${lembrar}`,
    });
  }

  // 2. Anotar como foi (consultas dos últimos 60 dias sem anotação).
  for (const a of sorted) {
    if (!isPast(a, now)) continue;
    const ago = (t - new Date(a.starts_at).getTime()) / DAY;
    if (ago > 60) continue;
    if (isRegistered(a)) continue;
    out.push({
      kind: "annotate",
      appt: a,
      text: `A consulta com ${a.doctor} foi realizada? Registre como foi e quando voltar.`,
    });
  }

  // 3. Retorno vencido ou chegando, sem consulta marcada depois.
  for (const a of sorted) {
    const date = parseNotes(a.notes).after?.returnDate;
    if (!date || hasLaterWithDoctor(a)) continue;
    const diff = daysBetween(`${today}T12:00`, `${date}T12:00`);
    if (diff > 14) continue;
    const overdue = diff < 0;
    out.push({
      kind: "return_due",
      appt: a,
      date,
      overdue,
      text: overdue
        ? `O retorno com ${a.doctor} venceu em ${fmtDay(date)}. Vamos marcar?`
        : `O retorno com ${a.doctor} é por volta de ${fmtDay(date)}. Já marcou?`,
    });
  }

  // 4. Médico sem consulta há mais de 1 ano.
  for (const d of byDoctor(appts, now)) {
    if (d.next || !d.last) continue;
    const ago = (t - new Date(d.last.starts_at).getTime()) / DAY;
    if (ago < 365) continue;
    if (out.some((s) => s.kind === "return_due" && doctorKey(s.appt.doctor) === d.key)) continue;
    out.push({
      kind: "long_time",
      appt: d.last,
      text: `Faz ${spanText(ago)} que você não vai a ${d.doctor}${d.specialty ? ` (${d.specialty})` : ""}. Que tal marcar?`,
    });
  }

  // 5. Perguntas a partir dos sintomas do último mês.
  const since = t - 30 * DAY;
  const counts = new Map<string, { n: number; max: number }>();
  for (const s of symptoms) {
    if (s.symptom === "Estou bem" || new Date(s.logged_at).getTime() < since) continue;
    const c = counts.get(s.symptom) ?? { n: 0, max: 0 };
    counts.set(s.symptom, { n: c.n + 1, max: Math.max(c.max, s.intensity ?? 0) });
  }
  [...counts.entries()]
    .filter(([, c]) => c.n >= 2 || c.max >= 7)
    .sort((a, b) => b[1].n - a[1].n || b[1].max - a[1].max)
    .slice(0, 3)
    .forEach(([symptom, c]) => {
      const question = questionFor(symptom, c.n, c.max);
      if (next?.questions.includes(question)) return;
      out.push({
        kind: "question",
        question,
        ...(next ? { target: next } : {}),
        text: next
          ? `Você anotou ${symptom.toLowerCase()} ${c.n} vez(es). Levar esta pergunta para ${next.doctor}?`
          : `Você anotou ${symptom.toLowerCase()} ${c.n} vez(es) no último mês. Vale falar com o médico.`,
      });
    });

  return out;
}
