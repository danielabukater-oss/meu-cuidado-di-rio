// "Exercício e amigos": tipos de atividade (exercício ou encontro), próximos, histórico
// por período, resumo e linhas. Funções puras: a tela só desenha.

import { dayKey } from "@/lib/med-schedule";

export type ActGroup = "exercicio" | "encontro";
export type ActKind = { k: string; t: string; e: string; g: ActGroup; a: string[] };

export const ACTS: ActKind[] = [
  { k: "caminhada", t: "Caminhada", e: "🚶", g: "exercicio", a: ["caminhar", "andar"] },
  { k: "ginastica", t: "Ginástica", e: "🤸", g: "exercicio", a: ["exercicio", "alongamento"] },
  {
    k: "hidroginastica",
    t: "Hidroginástica",
    e: "🏊",
    g: "exercicio",
    a: ["hidro", "piscina", "natacao"],
  },
  { k: "danca", t: "Dança", e: "💃", g: "exercicio", a: ["dancar", "baile", "forro"] },
  { k: "cafe", t: "Café", e: "☕", g: "encontro", a: ["tomar cafe", "lanche", "almoco"] },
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

export type ActFilter = "tudo" | ActGroup;

/** Já passou (1 hora depois do horário marcado)? */
const isPastAct = (a: Activity, now: Date) =>
  new Date(a.starts_at).getTime() < now.getTime() - 3600000;

/** Próximos: do mais perto para o mais longe. */
export const upcomingActs = (list: Activity[], now: Date) =>
  list.filter((a) => !isPastAct(a, now)).sort((a, b) => a.starts_at.localeCompare(b.starts_at));

/** Histórico do período (dias, incluindo hoje), do mais novo ao mais antigo. */
export function pastActs(list: Activity[], now: Date, days: number, f: ActFilter): Activity[] {
  const from = new Date(now);
  from.setHours(0, 0, 0, 0);
  from.setDate(from.getDate() - (days - 1));
  return list
    .filter((a) => isPastAct(a, now) && new Date(a.starts_at) >= from)
    .filter((a) => f === "tudo" || actOf(a.kind).g === f)
    .sort((a, b) => b.starts_at.localeCompare(a.starts_at));
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Principais pontos do período. */
export function actSummary(list: Activity[], days: number): string[] {
  if (!list.length) return [];
  const ex = list.filter((a) => actOf(a.kind).g === "exercicio");
  const enc = list.length - ex.length;
  const exDays = new Set(ex.map((a) => dayKey(new Date(a.starts_at)))).size;
  const friends = list.filter((a) => a.friend_name || a.friend_phone).length;
  const count = new Map<string, number>();
  for (const a of list) count.set(a.kind, (count.get(a.kind) ?? 0) + 1);
  const top = [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  const weeks = days / 7;
  return [
    `${plural(list.length, "atividade", "atividades")} nos últimos ${days} dias: ` +
      `${plural(ex.length, "exercício", "exercícios")} e ${plural(enc, "encontro", "encontros")}.`,
    ...(ex.length
      ? [
          `Exercício em ${plural(exDays, "dia", "dias")}` +
            (weeks >= 1
              ? ` (média de ${String(Math.round((exDays / weeks) * 10) / 10).replace(".", ",")} por semana).`
              : "."),
        ]
      : []),
    ...(friends ? [`${plural(friends, "vez", "vezes")} com amigo ou familiar.`] : []),
    `Mais feitos: ${top.map(([k, n]) => `${actOf(k).t} (${n})`).join(", ")}.`,
  ];
}

/** Uma linha: "10/12 · 08h00 — 🚶 Caminhada — com Ana". */
export function actLine(a: Activity): { day: string; time: string; title: string; sub: string } {
  const d = new Date(a.starts_at);
  const k = actOf(a.kind);
  return {
    day: `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`,
    time: `${String(d.getHours()).padStart(2, "0")}h${String(d.getMinutes()).padStart(2, "0")}`,
    title: `${k.e} ${k.t}`,
    sub: [
      k.g === "exercicio" ? "Exercício" : "Encontro",
      a.friend_name ? `com ${a.friend_name}` : a.friend_phone ? "com um amigo" : "",
      a.place ?? "",
    ]
      .filter(Boolean)
      .join(" · "),
  };
}
