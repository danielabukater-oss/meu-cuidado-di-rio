// "Exercício e amigos" no mesmo princípio das consultas: marcar → aparece em Próximos →
// depois de passar, registrar como foi (feito ou não, tempo, intensidade, como se sentiu).
// O "como foi" fica na coluna `place` em JSON (sem mudar o banco); texto antigo = local.
// Funções puras: a tela só desenha.

import { dayKey } from "@/lib/med-schedule";

export type ActGroup = "exercicio" | "encontro";
export type ActKind = { k: string; t: string; e: string; g: ActGroup; a: string[] };

export const ACTS: ActKind[] = [
  { k: "caminhada", t: "Caminhada", e: "🚶", g: "exercicio", a: ["caminhar", "andar"] },
  {
    k: "academia",
    t: "Academia",
    e: "🏋️",
    g: "exercicio",
    a: ["academia", "musculacao", "malhar", "treino", "peso"],
  },
  { k: "ginastica", t: "Ginástica", e: "🤸", g: "exercicio", a: ["exercicio", "alongamento"] },
  {
    k: "hidroginastica",
    t: "Hidroginástica",
    e: "🏊",
    g: "exercicio",
    a: ["hidro", "piscina", "natacao"],
  },
  { k: "pilates", t: "Pilates / Yoga", e: "🧘", g: "exercicio", a: ["pilates", "yoga", "ioga"] },
  { k: "bicicleta", t: "Bicicleta", e: "🚴", g: "exercicio", a: ["bicicleta", "bike", "pedalar"] },
  {
    k: "fisioterapia",
    t: "Fisioterapia",
    e: "🦵",
    g: "exercicio",
    a: ["fisioterapia", "fisio", "reabilitacao"],
  },
  { k: "danca", t: "Dança", e: "💃", g: "exercicio", a: ["dancar", "baile", "forro"] },
  { k: "cafe", t: "Café / almoço", e: "☕", g: "encontro", a: ["tomar cafe", "lanche", "almoco"] },
  {
    k: "jogo",
    t: "Jogo",
    e: "🃏",
    g: "encontro",
    a: ["baralho", "cartas", "bingo", "domino", "jogar"],
  },
  {
    k: "missa",
    t: "Missa / Culto",
    e: "⛪",
    g: "encontro",
    a: ["missa", "culto", "igreja", "reza"],
  },
  {
    k: "passeio",
    t: "Passeio",
    e: "🌳",
    g: "encontro",
    a: ["passear", "praca", "shopping", "parque"],
  },
];

export const actOf = (k: string): ActKind =>
  ACTS.find((a) => a.k === k) ?? { k, t: k, e: "⭐", g: "encontro", a: [] };

export type Activity = {
  id: string;
  kind: string;
  starts_at: string;
  place?: string | null;
  friend_name?: string | null;
  friend_phone?: string | null;
};

// ---------- Como foi (registro depois) ----------

export type Intensity = "leve" | "moderada" | "forte";
export type ActAfter = {
  /** Foi feito? */
  done: boolean;
  minutes?: number;
  intensity?: Intensity;
  /** Como se sentiu (vários). */
  feel?: string[];
  notes?: string;
  /** Quando foi registrado (ISO). */
  at: string;
};
export type ActNotes = { place: string; after?: ActAfter };

export const MINUTES = [15, 30, 45, 60, 90];
export const FEELINGS = [
  "Bem / disposto",
  "Cansado",
  "Dor nas pernas ou joelhos",
  "Dor nas costas",
  "Falta de ar",
  "Tontura",
  "Dor no peito",
  "Pressão subiu",
];
/** Sinais que pedem atenção médica. */
export const RED_FLAGS = ["Dor no peito", "Falta de ar", "Tontura"];

/** Lê a coluna place: JSON novo ou texto antigo (local). */
export function parseActPlace(place: string | null | undefined): ActNotes {
  const raw = (place ?? "").trim();
  if (raw.startsWith("{")) {
    try {
      const j = JSON.parse(raw) as Partial<ActNotes>;
      return {
        place: typeof j.place === "string" ? j.place : "",
        ...(j.after && typeof j.after === "object" ? { after: j.after } : {}),
      };
    } catch {
      /* texto que só começa com "{" */
    }
  }
  return { place: raw };
}

/** Grava na coluna place. Vazio vira null. */
export function serializeActPlace(n: ActNotes): string | null {
  const place = n.place.trim();
  if (!place && !n.after) return null;
  if (!n.after) return place;
  return JSON.stringify({ v: 1, place, after: n.after });
}

export type ActStatus = "proximo" | "pendente" | "feito" | "nao_feito";

/** Já passou (1 hora depois do horário marcado)? */
const isPastAct = (a: Activity, now: Date) =>
  new Date(a.starts_at).getTime() < now.getTime() - 3600000;

export function actStatus(a: Activity, now: Date): ActStatus {
  const af = parseActPlace(a.place).after;
  if (af) return af.done ? "feito" : "nao_feito";
  return isPastAct(a, now) ? "pendente" : "proximo";
}
export const STATUS_ICON: Record<ActStatus, string> = {
  proximo: "📅",
  pendente: "⏳",
  feito: "✅",
  nao_feito: "❌",
};
export const STATUS_TEXT: Record<ActStatus, string> = {
  proximo: "Marcado",
  pendente: "Falta dizer como foi",
  feito: "Feito",
  nao_feito: "Não foi feito",
};

export type ActFilter = "tudo" | ActGroup;

/** Próximos: ainda não passou e não foi registrado, do mais perto para o mais longe. */
export const upcomingActs = (list: Activity[], now: Date) =>
  list
    .filter((a) => actStatus(a, now) === "proximo")
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));

/** Passaram e ninguém disse como foi (o mais recente primeiro). */
export const pendingActs = (list: Activity[], now: Date) =>
  list
    .filter((a) => actStatus(a, now) === "pendente")
    .sort((a, b) => b.starts_at.localeCompare(a.starts_at));

/** Histórico do período (dias, incluindo hoje), do mais novo ao mais antigo. */
export function pastActs(list: Activity[], now: Date, days: number, f: ActFilter): Activity[] {
  const from = new Date(now);
  from.setHours(0, 0, 0, 0);
  from.setDate(from.getDate() - (days - 1));
  return list
    .filter((a) => actStatus(a, now) !== "proximo" && new Date(a.starts_at) >= from)
    .filter((a) => f === "tudo" || actOf(a.kind).g === f)
    .sort((a, b) => b.starts_at.localeCompare(a.starts_at));
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const br1 = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");

/** Principais pontos do período (bom para mostrar ao médico). */
export function actSummary(list: Activity[], days: number, now = new Date()): string[] {
  if (!list.length) return [];
  const st = list.map((a) => actStatus(a, now));
  const done = list.filter((_, i) => st[i] === "feito");
  const notDone = st.filter((s) => s === "nao_feito").length;
  const pend = st.filter((s) => s === "pendente").length;
  const ex = done.filter((a) => actOf(a.kind).g === "exercicio");
  const minutes = ex.reduce((s, a) => s + (parseActPlace(a.place).after?.minutes ?? 0), 0);
  const exDays = new Set(ex.map((a) => dayKey(new Date(a.starts_at)))).size;
  const weeks = days / 7;
  const feel = new Map<string, number>();
  for (const a of done)
    for (const f of parseActPlace(a.place).after?.feel ?? []) feel.set(f, (feel.get(f) ?? 0) + 1);
  const flags = [...feel.entries()].filter(([f]) => RED_FLAGS.includes(f));
  const friends = list.filter((a) => a.friend_name || a.friend_phone).length;
  const count = new Map<string, number>();
  for (const a of done) count.set(a.kind, (count.get(a.kind) ?? 0) + 1);
  const top = [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  return [
    `${plural(list.length, "atividade", "atividades")} nos últimos ${days} dias: ` +
      [
        `${done.length} feita${done.length === 1 ? "" : "s"}`,
        notDone ? `${notDone} não feita${notDone === 1 ? "" : "s"}` : "",
        pend ? `${pend} sem dizer como foi` : "",
      ]
        .filter(Boolean)
        .join(", ") +
      ".",
    ...(ex.length
      ? [
          `Exercício em ${plural(exDays, "dia", "dias")}` +
            (minutes ? `, ${minutes} minutos no total` : "") +
            (weeks >= 1 && minutes
              ? ` (média de ${br1(minutes / weeks)} min por semana; a OMS sugere 150).`
              : "."),
        ]
      : []),
    ...(flags.length
      ? [`Atenção: ${flags.map(([f, n]) => `${f} (${n}x)`).join(", ")}. Conte ao médico.`]
      : []),
    ...(friends ? [`${plural(friends, "vez", "vezes")} com amigo ou familiar.`] : []),
    ...(top.length
      ? [`Mais feitos: ${top.map(([k, n]) => `${actOf(k).t} (${n})`).join(", ")}.`]
      : []),
  ];
}

/** Uma linha: "10/12 · 08h00 — 🚶 Caminhada — Feito · 30 min · moderada · com Ana". */
export function actLine(
  a: Activity,
  now = new Date(),
): { day: string; time: string; title: string; sub: string; status: ActStatus } {
  const d = new Date(a.starts_at);
  const k = actOf(a.kind);
  const n = parseActPlace(a.place);
  const st = actStatus(a, now);
  const af = n.after;
  return {
    day: `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`,
    time: `${String(d.getHours()).padStart(2, "0")}h${String(d.getMinutes()).padStart(2, "0")}`,
    title: `${k.e} ${k.t}`,
    status: st,
    sub: [
      STATUS_TEXT[st],
      af?.minutes ? `${af.minutes} min` : "",
      af?.intensity ?? "",
      af?.feel?.length ? af.feel.join(", ") : "",
      a.friend_name ? `com ${a.friend_name}` : a.friend_phone ? "com um amigo" : "",
      n.place,
    ]
      .filter(Boolean)
      .join(" · "),
  };
}

// ---------- Dias fáceis para marcar ----------

const WD = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/** Hoje, Amanhã e os próximos dias ("Sex 18/12"). */
export function nextDays(today: Date, n = 7): { key: string; label: string; sub: string }[] {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(today);
    d.setDate(d.getDate() + i);
    const dm = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
    return {
      key: dayKey(d),
      label: i === 0 ? "Hoje" : i === 1 ? "Amanhã" : WD[d.getDay()]!,
      sub: dm,
    };
  });
}

/** Link do Google Agenda para um evento só (Android, iPhone ou computador). */
export function googleEventLink(
  title: string,
  start: Date,
  minutes: number,
  details = "",
  location = "",
  tz = "America/Sao_Paulo",
): string {
  const p = (x: number) => String(x).padStart(2, "0");
  const f = (d: Date) =>
    `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}T${p(d.getHours())}${p(d.getMinutes())}00`;
  const end = new Date(start.getTime() + minutes * 60000);
  const q = new URLSearchParams({
    action: "TEMPLATE",
    text: title,
    dates: `${f(start)}/${f(end)}`,
    details,
    location,
    ctz: tz,
  });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}
