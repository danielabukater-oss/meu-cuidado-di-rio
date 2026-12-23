// Histórico de "Minhas consultas" no padrão de "Como estou": escolher o que ver
// (Registros ou Agendadas), filtrar por médico, resumo curto e lista por mês que abre e fecha.
// Funções puras: a tela só desenha.

import { doctorOptions, groupDoctors, type Doctor } from "@/lib/doctors";
import {
  doctorKey,
  fmtMoney,
  history,
  parseNotes,
  spanText,
  upcoming,
  visitStatus,
  type Appt,
} from "@/lib/appointments";

export type ApptView = "registros" | "agendadas";

const MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

const pad = (n: number) => String(n).padStart(2, "0");
const ymOf = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};
const DAY = 86400000;

/** Consultas da visão escolhida. Registros: mais recente primeiro. Agendadas: mais perto primeiro. */
export function apptsOfView(all: Appt[], view: ApptView, now: Date): Appt[] {
  return view === "agendadas" ? upcoming(all, now) : history(all, now).reverse();
}

/** Médicos que aparecem na lista (para os botões de filtro), mais consultas primeiro. */
export function doctorChips(list: Appt[]): { key: string; label: string; n: number }[] {
  const m = new Map<string, { key: string; label: string; n: number }>();
  for (const a of list) {
    const key = doctorKey(a.doctor) || a.doctor;
    const prev = m.get(key);
    m.set(key, { key, label: prev?.label ?? a.doctor, n: (prev?.n ?? 0) + 1 });
  }
  return [...m.values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label, "pt-BR"));
}

export function filterDoctors(list: Appt[], keys: string[]): Appt[] {
  if (!keys.length) return list;
  return list.filter((a) => keys.includes(doctorKey(a.doctor) || a.doctor));
}

/** Especialidades da lista, com os médicos de cada uma. Vale o cadastro quando a consulta não diz. */
export function specialtyGroups(
  list: Appt[],
  saved: Doctor[],
): { key: string; label: string; doctors: string[]; n: number }[] {
  const chips = doctorChips(list);
  const seen = new Set(chips.map((c) => c.key));
  const known = doctorOptions(
    saved.filter((d) => d.specialty),
    list,
  ).filter((d) => seen.has(doctorKey(d.name)));
  return groupDoctors(known).map((g) => {
    const doctors = g.doctors.map((d) => doctorKey(d.name));
    return {
      key: g.key || "sem",
      label: g.label,
      doctors,
      n: chips.filter((c) => doctors.includes(c.key)).reduce((x, c) => x + c.n, 0),
    };
  });
}

export type MonthGroup = { ym: string; title: string; items: Appt[] };

/** Agrupa por mês, mantendo a ordem da lista ("Dezembro de 2026"). */
export function byMonth(list: Appt[]): MonthGroup[] {
  const out: MonthGroup[] = [];
  for (const a of list) {
    const ym = ymOf(a.starts_at);
    let g = out.find((x) => x.ym === ym);
    if (!g) {
      const [y, m] = ym.split("-").map(Number);
      const name = MONTHS[(m ?? 1) - 1] ?? "";
      g = { ym, title: `${name.charAt(0).toUpperCase()}${name.slice(1)} de ${y}`, items: [] };
      out.push(g);
    }
    g.items.push(a);
  }
  return out;
}

/** Agrupa por ano, mantendo a ordem da lista. */
export function byYear(list: Appt[]): { year: string; items: Appt[] }[] {
  const out: { year: string; items: Appt[] }[] = [];
  for (const a of list) {
    const year = ymOf(a.starts_at).slice(0, 4);
    const g = out.find((x) => x.year === year);
    if (g) g.items.push(a);
    else out.push({ year, items: [a] });
  }
  return out;
}

/** Uma linha que diz o principal da consulta (para a lista ficar curta). */
export function apptLine(a: Appt): string {
  const af = parseNotes(a.notes).after;
  if (!af) return "";
  if (af.done === false) return "Não foi realizada.";
  const first = [
    af.said,
    af.next,
    af.exams && `Exames: ${af.exams}`,
    af.meds && `Remédios: ${af.meds}`,
  ]
    .map((x) => (x ?? "").trim())
    .find(Boolean);
  const ret = af.returnIn ? `Retorno em ${af.returnIn}` : "";
  const txt = [first, ret].filter(Boolean).join(" · ");
  return txt.length > 90 ? `${txt.slice(0, 89)}…` : txt;
}

/** Resumo curto, para acompanhar sem ler tudo. */
export function apptSummary(list: Appt[], view: ApptView, now: Date): string[] {
  if (!list.length) return [];
  if (view === "agendadas") {
    const first = list[0]!;
    // Dias de calendário (hoje = 0, amanhã = 1), sem contar as horas.
    const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const s0 = new Date(first.starts_at);
    const d1 = new Date(s0.getFullYear(), s0.getMonth(), s0.getDate()).getTime();
    const days = Math.max(0, Math.round((d1 - d0) / DAY));
    const in30 = list.filter((a) => new Date(a.starts_at).getTime() - now.getTime() <= 30 * DAY);
    return [
      `${list.length} consulta${list.length === 1 ? "" : "s"} marcada${list.length === 1 ? "" : "s"}.`,
      `A próxima é com ${first.doctor} ${days === 0 ? "hoje" : days === 1 ? "amanhã" : `em ${days} dias`}.`,
      ...(in30.length > 1 ? [`${in30.length} nos próximos 30 dias.`] : []),
    ];
  }
  const st = list.map((a) => visitStatus(a, now));
  const done = st.filter((s) => s === "realizada").length;
  const notDone = st.filter((s) => s === "nao_realizada").length;
  const pend = st.filter((s) => s === "pendente").length;
  const counts = [
    `${done} realizada${done === 1 ? "" : "s"}`,
    notDone ? `${notDone} não realizada${notDone === 1 ? "" : "s"}` : "",
    pend ? `${pend} esperando registro` : "",
  ].filter(Boolean);
  const out = [`${list.length} consulta${list.length === 1 ? "" : "s"}: ${counts.join(", ")}.`];
  const last = list.find((a) => visitStatus(a, now) === "realizada");
  if (last) {
    const d = Math.round((now.getTime() - new Date(last.starts_at).getTime()) / DAY);
    out.push(`Última realizada: ${last.doctor}, ${d < 1 ? "hoje" : `há ${spanText(d)}`}.`);
  }
  const docs = doctorChips(list);
  if (docs.length > 1)
    out.push(
      `Mais vezes: ${docs
        .slice(0, 3)
        .map((d) => `${d.label} (${d.n})`)
        .join(", ")}.`,
    );
  const prices = list
    .map((a) => parseNotes(a.notes).after?.price)
    .filter((x): x is number => x != null);
  if (prices.length) out.push(`Gasto anotado: ${fmtMoney(prices.reduce((x, y) => x + y, 0))}.`);
  return out;
}
