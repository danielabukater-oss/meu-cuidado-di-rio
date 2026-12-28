// Relatórios do Cuidar+ (puros e testáveis): para cada parte do app monta o resumo,
// os gráficos, as abas do Excel e o PDF a partir dos dados já carregados.

import {
  groupsForDay,
  nowKey,
  usageOf,
  USAGE_LABEL,
  type DoseLog,
  type Medication,
} from "@/lib/med-schedule";
import {
  KIND_TEXT,
  STATUS_TEXT,
  byDoctor,
  doctorKey,
  fmtMoney,
  gaps,
  isPast,
  notesText,
  paidText,
  parseNotes,
  spanText,
  visitStatus,
  type Appt,
} from "@/lib/appointments";
import {
  BLANK_NOTE,
  HEALTH_LEGEND,
  HEALTH_NOTE,
  healthMonth,
  monthTitle,
  monthsBetween,
  vitalMonths,
} from "@/lib/month-grid";
import type { VitalReading } from "@/lib/native-health";
import { buildPdf, buildXlsx, type Cell, type PdfBlock, type Sheet } from "@/lib/report-files";
import { paidLabel } from "@/lib/paid";
import { apptSpend, inRange, spendSummary, vaccineSpend, type Spend } from "@/lib/spend";
import { ageText } from "@/lib/easy-date";
import {
  CALENDAR_DATE,
  brMonth,
  isPending,
  schedule,
  type State,
  type VaccineRow,
} from "@/lib/vaccines";
import { actOf, actStatus, actSummary, parseActPlace } from "@/lib/activities";

export type AreaKey = "remedios" | "como" | "consultas" | "vacinas" | "atividades" | "familia";

export const AREAS: { key: AreaKey; title: string; mod: AreaKey | "como" }[] = [
  { key: "remedios", title: "Remédios", mod: "remedios" },
  { key: "como", title: "Como estou", mod: "como" },
  { key: "consultas", title: "Consultas", mod: "consultas" },
  { key: "vacinas", title: "Vacinas", mod: "vacinas" },
  { key: "atividades", title: "Exercício", mod: "atividades" },
  { key: "familia", title: "Família", mod: "familia" },
];

export const PERIODS = [
  { days: 7, label: "7 dias" },
  { days: 30, label: "30 dias" },
  { days: 90, label: "3 meses" },
  { days: 365, label: "1 ano" },
];

export type Chart = {
  title: string;
  /** true = linha do tempo (dia/semana/mês); senão, comparação entre itens. */
  time?: boolean;
  unit?: string;
  /** Valores em reais. */
  money?: boolean;
  /** Já aparece aberto na tela. */
  open?: boolean;
  /** Mantém a ordem (ex.: por idade); sem isto, do maior para o menor. */
  keep?: boolean;
  /** Só na tela: no PDF, o calendário do mês já mostra isso. */
  screenOnly?: boolean;
  /** Só no PDF: na tela há um gráfico melhor (linha das medições). */
  pdfOnly?: boolean;
  items: { label: string; value: number }[];
};

export type Report = {
  area: AreaKey;
  title: string;
  period: string;
  /** Frases curtas (tela, PDF e WhatsApp). */
  summary: string[];
  charts: Chart[];
  sheets: Sheet[];
  /** Blocos extras do PDF (tabelas), depois do resumo e dos gráficos. */
  months?: PdfBlock[];
  tables: { heading: string; head: string[]; rows: (string | number | null)[][]; flat?: boolean }[];
};

const DAY = 86400000;
const pad = (n: number) => String(n).padStart(2, "0");
const dKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fmtDate = (iso: string) => {
  const d = new Date(iso.length === 10 ? `${iso}T12:00` : iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};
const fmtTime = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const shortDay = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

export function periodText(days: number, now: Date): string {
  const from = new Date(now.getTime() - (days - 1) * DAY);
  return `${fmtDate(dKey(from))} a ${fmtDate(dKey(now))}`;
}

/** Junta valores por dia (ou por semana/mês quando o período é longo) para o gráfico. */
function bucketize(
  points: { at: Date; value: number }[],
  days: number,
  now: Date,
  mode: "sum" | "avg",
): { label: string; value: number }[] {
  const unit = days <= 31 ? "day" : days <= 120 ? "week" : "month";
  const buckets: { key: string; label: string; sum: number; n: number }[] = [];
  const keyOf = (d: Date) => {
    if (unit === "day") return dKey(d);
    if (unit === "month") return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    const monday = new Date(d);
    monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return dKey(monday);
  };
  const labelOf = (d: Date) => {
    if (unit === "day") return shortDay(d);
    if (unit === "month")
      return d.toLocaleDateString("pt-BR", { month: "short", year: "2-digit" }).replace(".", "");
    const monday = new Date(d);
    monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return `sem. ${shortDay(monday)}`;
  };
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * DAY);
    const k = keyOf(d);
    if (!buckets.some((b) => b.key === k))
      buckets.push({ key: k, label: labelOf(d), sum: 0, n: 0 });
  }
  for (const p of points) {
    const b = buckets.find((x) => x.key === keyOf(p.at));
    if (!b) continue;
    b.sum += p.value;
    b.n += 1;
  }
  // Média de dia sem medição não é zero: fica fora do gráfico.
  return buckets
    .filter((b) => mode === "sum" || b.n)
    .map((b) => ({
      label: b.label,
      value: mode === "avg" ? (b.n ? Math.round((b.sum / b.n) * 10) / 10 : 0) : b.sum,
    }));
}

const STATUS_LABEL: Record<string, string> = {
  taken: "Tomou",
  extra: "Tomou (quando precisou)",
  skipped: "Não tomou",
  snoozed: "Adiou",
  missed: "Não respondido",
  pending: "Sem resposta",
};

// ---------- Remédios ----------

export function medsReport(
  meds: Medication[],
  logs: DoseLog[],
  days: number,
  now = new Date(),
): Report {
  const nowK = nowKey(now);
  const doses: { day: Date; time: string; med: Medication; status: string }[] = [];
  const daily: { at: Date; value: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * DAY);
    const items = groupsForDay(meds, d, logs).flatMap((g) =>
      // Dose tomada antes da hora já conta.
      g.items
        .filter((it) => g.scheduledFor <= nowK || it.status === "taken")
        .map((it) => ({ day: d, time: g.time, med: it.med, status: it.status })),
    );
    doses.push(...items);
    if (items.length)
      daily.push({
        at: d,
        value: pct(items.filter((x) => x.status === "taken").length, items.length),
      });
  }
  const taken = doses.filter((d) => d.status === "taken").length;
  const missed = doses.filter((d) => d.status === "skipped").length;
  const noAnswer = doses.filter((d) => d.status === "pending" || d.status === "missed").length;
  const asNeeded = logs.filter((l) => {
    const m = meds.find((x) => x.id === l.medicationId);
    return (
      m?.frequency.type === "as_needed" &&
      l.status === "taken" &&
      new Date(l.scheduledFor).getTime() > now.getTime() - days * DAY
    );
  });
  const perMed = meds
    .map((m) => {
      const mine = doses.filter((d) => d.med.id === m.id);
      return { m, total: mine.length, taken: mine.filter((d) => d.status === "taken").length };
    })
    .filter((x) => x.total);
  const summary = [
    `${meds.length} remédio(s) cadastrado(s).`,
    doses.length
      ? `Tomou ${taken} de ${doses.length} doses (${pct(taken, doses.length)}%).`
      : asNeeded.length
        ? "Nenhuma dose com horário no período."
        : "Nenhuma dose marcada no período.",
    ...(missed ? [`Não tomou ${missed} dose(s).`] : []),
    ...(noAnswer ? [`${noAnswer} dose(s) ficaram sem resposta.`] : []),
    ...(asNeeded.length
      ? [`Remédios "só quando precisar": tomou ${asNeeded.length} vez(es).`]
      : []),
  ];
  const doseRows = [
    ...doses.map((d) => ({ at: `${dKey(d.day)}T${d.time}`, med: d.med, status: d.status })),
    ...asNeeded.flatMap((l) => {
      const med = meds.find((x) => x.id === l.medicationId);
      return med ? [{ at: l.scheduledFor, med, status: "extra" }] : [];
    }),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((d) => [
      fmtDate(d.at.slice(0, 10)),
      d.at.slice(11, 16),
      d.med.name,
      d.med.dosage,
      STATUS_LABEL[d.status] ?? d.status,
    ]);
  const medRows = meds.map((m) => [
    m.name,
    m.dosage,
    m.pills,
    m.frequency.type === "as_needed" ? "Quando precisar" : m.times.join(", "),
    USAGE_LABEL[usageOf(m)],
    m.purpose ?? "",
    m.stock ?? "",
  ]);
  const perMedRows: (string | number)[][] = [
    ...perMed.map((x) => [x.m.name, x.total, x.taken, `${pct(x.taken, x.total)}%`]),
    ...meds.flatMap((m) => {
      const n = asNeeded.filter((l) => l.medicationId === m.id).length;
      return n ? [[m.name, "Se precisar", n, "—"]] : [];
    }),
  ];
  return {
    area: "remedios",
    title: "Relatório de remédios",
    period: periodText(days, now),
    summary,
    charts: [
      {
        title: "Doses tomadas (%)",
        time: true,
        unit: "%",
        items: bucketize(daily, days, now, "avg"),
      },
      {
        title: "Doses tomadas por remédio (%)",
        unit: "%",
        items: perMed.map((x) => ({ label: x.m.name, value: pct(x.taken, x.total) })),
      },
    ],
    sheets: [
      { name: "Doses", rows: [["Dia", "Horário", "Remédio", "Dose", "Situação"], ...doseRows] },
      { name: "Por remédio", rows: [["Remédio", "Doses", "Tomou", "%"], ...perMedRows] },
      {
        name: "Remédios",
        rows: [
          ["Remédio", "Dose", "Por vez", "Horários", "Tipo de uso", "Para que serve", "Estoque"],
          ...medRows,
        ],
      },
    ],
    tables: [
      {
        heading: "Remédios em uso",
        head: ["Remédio", "Dose", "Horários", "Tipo de uso"],
        rows: medRows.map((r) => [r[0] ?? "", r[1] ?? "", r[3] ?? "", r[4] ?? ""]),
      },
      {
        heading: "Doses do período",
        head: ["Dia", "Horário", "Remédio", "Situação"],
        rows: doseRows.map((r) => [r[0] ?? "", r[1] ?? "", r[2] ?? "", r[4] ?? ""]),
      },
    ],
  };
}

// ---------- Como estou ----------

export type SymptomRep = {
  symptom: string;
  intensity: number | null;
  body_region?: string | null;
  factors?: string[] | null;
  logged_at: string;
  latitude?: number | null;
  longitude?: number | null;
};
export type VitalRep = {
  tipo: string;
  valor: number;
  valor2?: number | null;
  unidade: string;
  medido_em: string;
};

const VITAL_NAMES: Record<string, string> = {
  pressao: "Pressão",
  glicemia: "Glicemia",
  batimentos: "Batimentos",
  saturacao: "Saturação",
  temperatura: "Temperatura",
  peso: "Peso",
  passos: "Passos",
  sono: "Sono",
};

export function healthReport(
  symptoms: SymptomRep[],
  vitals: VitalRep[],
  days: number,
  now = new Date(),
): Report {
  const since = now.getTime() - days * DAY;
  const sym = symptoms.filter((s) => new Date(s.logged_at).getTime() > since);
  const vit = vitals.filter((v) => new Date(v.medido_em).getTime() > since);
  const real = sym.filter((s) => s.symptom !== "Estou bem");
  const counts = new Map<string, { n: number; max: number }>();
  for (const s of real) {
    const c = counts.get(s.symptom) ?? { n: 0, max: 0 };
    counts.set(s.symptom, { n: c.n + 1, max: Math.max(c.max, s.intensity ?? 0) });
  }
  const top = [...counts.entries()].sort((a, b) => b[1].n - a[1].n);
  const charts: Chart[] = [
    {
      title: "Sintomas anotados",
      time: true,
      screenOnly: true,
      items: bucketize(
        real.map((s) => ({ at: new Date(s.logged_at), value: 1 })),
        days,
        now,
        "sum",
      ),
    },
    {
      title: "Sintomas mais anotados",
      items: top.slice(0, 8).map(([k, c]) => ({ label: k, value: c.n })),
    },
  ];
  const kinds = [...new Set(vit.map((v) => v.tipo))];
  const vitalSummary: string[] = [];
  for (const k of kinds) {
    const list = vit.filter((v) => v.tipo === k);
    const avg = list.reduce((a, v) => a + v.valor, 0) / list.length;
    const avg2 = list.filter((v) => v.valor2 != null);
    const unit = list[0]?.unidade ?? "";
    const name = VITAL_NAMES[k] ?? k;
    vitalSummary.push(
      k === "pressao" && avg2.length
        ? `${name}: média ${Math.round(avg)}/${Math.round(avg2.reduce((a, v) => a + (v.valor2 ?? 0), 0) / avg2.length)} ${unit} (${list.length} ${list.length === 1 ? "medição" : "medições"}).`
        : `${name}: média ${String(Math.round(avg * 10) / 10).replace(".", ",")} ${unit} (${list.length} ${list.length === 1 ? "medição" : "medições"}).`,
    );
    charts.push({
      title: `${name} (média${k === "pressao" ? " da máxima" : ""})`,
      unit: ` ${unit}`,
      time: true,
      screenOnly: true,
      items: bucketize(
        list.map((v) => ({ at: new Date(v.medido_em), value: v.valor })),
        days,
        now,
        "avg",
      ),
    });
  }
  const symRows = sym
    .slice()
    .sort((a, b) => b.logged_at.localeCompare(a.logged_at))
    .map((s) => [
      fmtDate(s.logged_at),
      fmtTime(s.logged_at),
      s.symptom,
      s.intensity ?? "",
      s.body_region ?? "",
      (s.factors ?? []).join(", "),
      s.latitude != null && s.longitude != null ? `${s.latitude}, ${s.longitude}` : "",
    ]);
  const vitRows = vit
    .slice()
    .sort((a, b) => b.medido_em.localeCompare(a.medido_em))
    .map((v) => [
      fmtDate(v.medido_em),
      fmtTime(v.medido_em),
      VITAL_NAMES[v.tipo] ?? v.tipo,
      v.valor2 != null ? `${v.valor}/${v.valor2}` : v.valor,
      v.unidade,
    ]);
  const from = dKey(new Date(now.getTime() - (days - 1) * DAY));
  const months = monthsBetween(from, dKey(now));
  const byMonth = vitalMonths(vit as unknown as VitalReading[], months);
  return {
    area: "como",
    months: [
      { kind: "legend", items: HEALTH_LEGEND },
      { kind: "text", text: `${HEALTH_NOTE} ${BLANK_NOTE}` },
      ...months.flatMap((ym): PdfBlock[] => [
        { kind: "subheading", text: monthTitle(ym) },
        healthMonth(sym, vit as unknown as VitalReading[], ym, from, dKey(now)),
      ]),
      ...(byMonth.length
        ? ([
            { kind: "heading", text: "Medições por mês" },
            {
              kind: "table",
              head: ["Mês", "Medição", "Quantas", "Média", "Menor", "Maior"],
              widths: [1.6, 1.7, 0.9, 1, 1, 1],
              rows: byMonth,
            },
          ] satisfies PdfBlock[])
        : []),
    ],
    title: "Relatório: como estou",
    period: periodText(days, now),
    summary: [
      real.length ? `${real.length} sintoma(s) anotado(s).` : "Nenhum sintoma anotado no período.",
      ...top
        .slice(0, 3)
        .map(([k, c]) => `${k}: ${c.n} vez(es)${c.max ? `, mais forte ${c.max}/5` : ""}.`),
      ...vitalSummary,
    ],
    charts,
    sheets: [
      {
        name: "Sintomas",
        rows: [
          ["Dia", "Hora", "Sintoma", "Intensidade (0-5)", "Onde", "Junto com", "Local (lat, long)"],
          ...symRows,
        ],
      },
      { name: "Medições", rows: [["Dia", "Hora", "Medição", "Valor", "Unidade"], ...vitRows] },
      {
        name: "Resumo por sintoma",
        rows: [["Sintoma", "Vezes", "Mais forte"], ...top.map(([k, c]) => [k, c.n, c.max || ""])],
      },
    ],
    tables: [
      {
        heading: "Sintomas",
        head: ["Dia", "Hora", "Sintoma", "Intensidade", "Onde"],
        rows: symRows.map((r) => r.slice(0, 5) as (string | number)[]),
      },
      { heading: "Medições", head: ["Dia", "Hora", "Medição", "Valor", "Unidade"], rows: vitRows },
    ],
  };
}

// ---------- Consultas ----------

export function apptsReport(appts: Appt[], days: number, now = new Date()): Report {
  const since = now.getTime() - days * DAY;
  const g = gaps(appts);
  const inPeriod = appts
    .filter((a) => new Date(a.starts_at).getTime() > since)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const done = inPeriod.filter((a) => visitStatus(a, now) === "realizada");
  const pending = inPeriod.filter((a) => visitStatus(a, now) === "pendente");
  const spend = apptSpend(inPeriod);
  const paidTotal = spendSummary(spend, "", "").total;
  const next = appts
    .filter((a) => !isPast(a, now))
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const docs = byDoctor(appts, now);
  const count = (key: (a: Appt) => string) => {
    const m = new Map<string, number>();
    for (const a of inPeriod) m.set(key(a), (m.get(key(a)) ?? 0) + 1);
    return [...m]
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, "pt-BR"));
  };
  const bySpec = count((a) => a.specialty || "Sem especialidade");
  const rows = inPeriod.map((a) => {
    const n = parseNotes(a.notes);
    const gap = g[a.id];
    return [
      fmtDate(a.starts_at),
      fmtTime(a.starts_at),
      a.doctor,
      a.specialty ?? "",
      a.place ?? "",
      gap?.any != null ? gap.any : "",
      gap?.sameDoctor != null ? gap.sameDoctor : "",
      notesText(n),
      n.after?.said ?? "",
      n.after?.exams ?? "",
      n.after?.meds ?? "",
      n.after?.returnDate ? fmtDate(n.after.returnDate) : (n.after?.returnIn ?? ""),
      a.questions.join(" | "),
      (n.after?.kind ?? n.kind) ? KIND_TEXT[(n.after?.kind ?? n.kind)!] : "",
      STATUS_TEXT[visitStatus(a, now)],
      paidText(n.after) === "—" ? "" : paidText(n.after),
      n.after?.next ?? "",
      n.after?.notes ?? "",
    ];
  });
  const docRows = docs.map((d) => [
    d.doctor,
    d.specialty ?? "",
    d.total,
    d.last ? fmtDate(d.last.starts_at) : "",
    d.next ? fmtDate(d.next.starts_at) : "",
    d.avgDays != null ? d.avgDays : "",
  ]);
  return {
    area: "consultas",
    title: "Relatório de consultas",
    period: periodText(days, now),
    summary: [
      `${done.length} consulta(s) realizada(s) no período.`,
      ...(pending.length
        ? [`${pending.length} consulta(s) passada(s) ainda sem confirmar se foi realizada.`]
        : []),
      ...(paidTotal > 0 ? [`Total pago em consultas: ${fmtMoney(paidTotal)}.`] : []),
      next[0]
        ? `Próxima: ${next[0].doctor}, ${fmtDate(next[0].starts_at)} às ${fmtTime(next[0].starts_at).replace(":", "h")}.`
        : "Nenhuma consulta marcada.",
      ...docs
        .filter((d) => d.avgDays != null)
        .slice(0, 4)
        .map((d) => `${d.doctor}: em média a cada ${spanText(d.avgDays ?? 0)}.`),
    ],
    charts: [
      {
        title: "Consultas",
        time: true,
        items: bucketize(
          inPeriod.map((a) => ({ at: new Date(a.starts_at), value: 1 })),
          days,
          now,
          "sum",
        ),
      },
      {
        title: "Consultas por médico",
        items: count(
          (a) => docs.find((d) => doctorKey(d.doctor) === doctorKey(a.doctor))?.doctor ?? a.doctor,
        ).slice(0, 8),
      },
      { title: "Consultas por especialidade", items: bySpec.slice(0, 8) },
      ...spendCharts(spend, "Gasto por médico"),
      ...(spend.length
        ? [
            {
              title: "Gasto por especialidade",
              money: true,
              items: spendSummary(
                inPeriod.flatMap((a) =>
                  apptSpend([a]).map((x) => ({ ...x, name: a.specialty || "Sem especialidade" })),
                ),
                "",
                "",
              ).byName.slice(0, 8),
            },
          ]
        : []),
    ],
    sheets: [
      {
        name: "Consultas",
        rows: [
          [
            "Dia",
            "Hora",
            "Médico",
            "Especialidade",
            "Endereço",
            "Dias desde a anterior",
            "Dias desde a anterior (mesmo médico)",
            "Observação",
            "O que o médico disse",
            "Exames",
            "Mudança de remédio",
            "Retorno",
            "Perguntas",
            "Tipo",
            "Realizada",
            "Valor pago",
            "Recomendações e próximos passos",
            "Observações do registro",
          ],
          ...rows,
        ],
      },
      {
        name: "Por médico",
        rows: [
          [
            "Médico",
            "Especialidade",
            "Consultas",
            "Última",
            "Próxima",
            "Média de dias entre consultas",
          ],
          ...docRows,
        ],
      },
    ],
    tables: [
      {
        heading: "Consultas do período",
        head: ["Dia", "Médico", "Especialidade", "Tipo", "Realizada", "Valor pago"],
        rows: rows.map((r) => [
          r[0] ?? "",
          r[2] ?? "",
          r[3] ?? "",
          r[13] ?? "",
          r[14] ?? "",
          r[15] ?? "",
        ]),
      },
      {
        heading: "Por médico",
        head: ["Médico", "Consultas", "Última", "Próxima", "Média (dias)"],
        rows: docRows.map((r) => [r[0] ?? "", r[2] ?? "", r[3] ?? "", r[4] ?? "", r[5] ?? ""]),
      },
    ],
  };
}

/** Gráficos de gasto: por médico ou vacina e, se passar de um mês, mês a mês. */
function spendCharts(items: Spend[], by: string): Chart[] {
  if (!items.length) return [];
  const s = spendSummary(items, "", "");
  const months = s.byMonth.filter((m) => m.label).reverse();
  return [
    { title: by, money: true, items: s.byName.slice(0, 8) },
    ...(months.length > 1
      ? [
          {
            title: "Gasto por mês",
            money: true,
            time: true,
            items: months.map((m) => ({
              label: `${m.label.slice(5)}/${m.label.slice(2, 4)}`,
              value: m.value,
            })),
          },
        ]
      : []),
  ];
}

// ---------- Vacinas ----------

/** Situação em palavras. "Sem anotação" não é "não tomou": o app não sabe. */
function vaccineSay(i: { state: State; row?: VaccineRow }): string {
  if (i.state === "tomou") return "Tomou";
  if (i.state === "marcada") return "Marcada";
  if (i.state === "proxima") return "Próxima";
  return i.row?.status === "nao" ? "Não tomou" : "Sem anotação";
}
const nameList = (xs: string[], max = 6) =>
  xs.length > max ? `${xs.slice(0, max).join("; ")}; e mais ${xs.length - max}` : xs.join("; ");

/**
 * Relatório de vacinas para o médico: a caderneta inteira até hoje (tomou, não tomou, sem
 * anotação), as próximas e as marcadas. O período vale para "no período" e para os valores.
 */
export function vaccinesReport(
  rows: VaccineRow[],
  days: number,
  now = new Date(),
  birth: string | null = null,
  today = dKey(now),
): Report {
  const to = dKey(now);
  const from = dKey(new Date(now.getTime() - (days - 1) * DAY));
  const taken = rows
    .filter((r) => r.status === "tomou")
    .sort(
      (a, b) =>
        (a.taken_on ?? "9").localeCompare(b.taken_on ?? "9") ||
        a.name.localeCompare(b.name, "pt-BR"),
    );
  const inPeriod = taken.filter((r) => !!r.taken_on && inRange(r.taken_on, from, to));
  const undated = taken.filter((r) => !r.taken_on).length;
  const marked = rows
    .filter((r) => r.status === "marcada" && !!r.due_on)
    .sort((a, b) => (a.due_on ?? "").localeCompare(b.due_on ?? ""));
  const spend = vaccineSpend(inPeriod);
  const total = spendSummary(spend, "", "").total;
  const cal = birth ? schedule(birth, rows, today) : null;
  // Até a idade de hoje.
  const groups = (cal?.groups ?? [])
    .map((g) => ({ ...g, items: g.items.filter((i) => i.state !== "proxima") }))
    .filter((g) => g.items.length);
  const items = groups.flatMap((g) => g.items.map((i) => ({ ...i, title: g.title })));
  const of = (say: string) => items.filter((i) => vaccineSay(i) === say);
  const nao = of("Não tomou");
  const sem = of("Sem anotação");
  const ok = of("Tomou").length;
  const repeats = cal?.repeats ?? [];
  const next = (cal?.groups ?? []).flatMap((g) => g.items.filter((i) => i.state === "proxima"));
  const full = (i: { name: string; dose?: string | null }) =>
    i.dose ? `${i.name} (${i.dose.toLowerCase()})` : i.name;
  const dayOf = (r: VaccineRow) => (r.taken_on ? fmtDate(r.taken_on) : "Sem data");
  const ageOn = (r: VaccineRow) => (birth && r.taken_on ? ageText(birth, r.taken_on) : "");
  const money = (r: VaccineRow) => paidLabel(r) || (r.paid === false ? "Não pagou" : "");

  const attention = [
    ...nao.map((i) => [i.name, i.dose, i.title, "Não tomou"]),
    ...sem.map((i) => [i.name, i.dose, i.title, "Sem anotação"]),
    ...repeats
      .filter((r) => isPending(r.state))
      .map((r) => [
        r.name,
        `Repete ${r.everyText}`,
        r.last ? `Última: ${fmtDate(r.last)}` : "",
        r.state === "nao" ? "Não tomou" : r.last ? "Passou do prazo" : "Sem anotação",
      ]),
  ];
  const coming = [
    ...marked.map((r) => [
      [fmtDate(r.due_on ?? ""), r.due_time ? r.due_time.replace(":", "h") : ""]
        .filter(Boolean)
        .join(" às "),
      r.name,
      r.dose ?? "",
      "Marcada",
    ]),
    ...next.map((i) => [`A partir de ${brMonth(i.due)}`, i.name, i.dose, "Pela idade"]),
    ...repeats
      .filter((r) => r.state === "proxima")
      .map((r) => [
        `A partir de ${brMonth(r.due ?? today)}`,
        r.name,
        `Repete ${r.everyText}`,
        r.last ? `Última: ${fmtDate(r.last)}` : "Pela idade",
      ]),
  ];
  const years = new Map<string, number>();
  for (const r of taken)
    if (r.taken_on) years.set(r.taken_on.slice(0, 4), (years.get(r.taken_on.slice(0, 4)) ?? 0) + 1);

  return {
    area: "vacinas",
    title: "Relatório de vacinas",
    period: `Caderneta até ${fmtDate(today)}. Período escolhido: ${periodText(days, now)}`,
    summary: [
      ...(birth
        ? [
            `Nascimento: ${fmtDate(birth)} (${ageText(birth, today)}).`,
            `${ok} de ${items.length} doses do calendário até a idade de hoje anotadas como tomadas.`,
            nao.length
              ? `Não tomou (${nao.length}): ${nameList(nao.map(full))}.`
              : "Nenhuma dose marcada como não tomada.",
            ...(sem.length
              ? [`Sem anotação (${sem.length}): falta conferir na caderneta de papel.`]
              : []),
            ...(repeats.some((r) => isPending(r.state))
              ? [
                  `Das que se repetem, conferir: ${repeats
                    .filter((r) => isPending(r.state))
                    .map(
                      (r) =>
                        `${r.name} (${r.last ? `última em ${fmtDate(r.last)}` : "sem registro de dose"})`,
                    )
                    .join("; ")}.`,
                ]
              : []),
          ]
        : [
            `${taken.length} dose(s) anotada(s) como tomada(s).`,
            "Falta a data de nascimento no Perfil para comparar com o calendário.",
          ]),
      marked[0]
        ? `Próxima marcada: ${full(marked[0])}, ${fmtDate(marked[0].due_on ?? "")}.`
        : "Nenhuma vacina marcada.",
      `No período: ${inPeriod.length} ${inPeriod.length === 1 ? "dose tomada" : "doses tomadas"}${
        total > 0 ? `, total pago ${fmtMoney(total)}` : ""
      }.`,
      ...(undated ? [`${undated} dose(s) tomada(s) sem a data anotada.`] : []),
      ...(birth
        ? [
            `Anotado pela família e comparado com o calendário do SUS (${CALENDAR_DATE}). Confira com a caderneta oficial.`,
          ]
        : []),
    ],
    charts: [
      ...(items.length
        ? [
            {
              title: "Situação das doses",
              open: true,
              keep: true,
              items: ["Tomou", "Não tomou", "Sem anotação", "Marcada"]
                .map((label) => ({ label, value: of(label).length }))
                .filter((x) => x.label !== "Marcada" || x.value),
            },
            {
              title: "Doses tomadas por idade",
              unit: "%",
              open: true,
              keep: true,
              items: groups.map((g) => ({
                label: g.title,
                value: pct(g.items.filter((i) => i.state === "tomou").length, g.items.length),
              })),
            },
          ]
        : []),
      ...(years.size
        ? [
            {
              title: "Doses tomadas por ano",
              time: true,
              items: [...years].sort().map(([label, value]) => ({ label, value })),
            },
          ]
        : []),
      ...spendCharts(spend, "Gasto por vacina"),
    ],
    sheets: [
      ...(items.length
        ? [
            {
              name: "Caderneta",
              rows: [
                [
                  "Idade certa",
                  "Vacina",
                  "Dose",
                  "Protege contra",
                  "Situação",
                  "Dia",
                  "Idade no dia",
                ],
                ...items.map((i) => [
                  i.title,
                  i.name,
                  i.dose,
                  i.against,
                  vaccineSay(i),
                  i.state === "tomou" && i.row ? dayOf(i.row) : "",
                  i.state === "tomou" && i.row ? ageOn(i.row) : "",
                ]),
              ],
            },
          ]
        : []),
      {
        name: "Tomadas",
        rows: [
          ["Dia", "Vacina", "Dose", "Idade no dia", "Lugar", "Valor pago"],
          ...taken.map((r) => [dayOf(r), r.name, r.dose ?? "", ageOn(r), r.place ?? "", money(r)]),
        ],
      },
      { name: "Próximas", rows: [["Quando", "Vacina", "Dose", "Observação"], ...coming] },
    ],
    tables: [
      ...(attention.length
        ? [
            {
              heading: "Para conferir com o médico",
              flat: true,
              head: ["Vacina", "Dose", "Idade certa", "Situação"],
              rows: attention,
            },
          ]
        : []),
      {
        heading: "Doses tomadas",
        flat: true,
        head: ["Dia", "Vacina", "Dose", "Idade no dia", "Lugar"],
        rows: taken.map((r) => [dayOf(r), r.name, r.dose ?? "", ageOn(r), r.place ?? ""]),
      },
      ...(coming.length
        ? [
            {
              heading: "Marcadas e próximas",
              flat: true,
              head: ["Quando", "Vacina", "Dose", "Observação"],
              rows: coming,
            },
          ]
        : []),
      ...(spend.length
        ? [
            {
              heading: "Valor pago no período",
              flat: true,
              head: ["Dia", "Vacina", "Valor pago"],
              rows: inPeriod.filter((r) => r.paid).map((r) => [dayOf(r), r.name, money(r)]),
            },
          ]
        : []),
    ],
  };
}

// ---------- Atividades ----------

export type ActivityRep = {
  kind: string;
  starts_at: string;
  friend_name?: string | null;
  friend_phone?: string | null;
  place?: string | null;
};

/**
 * Relatório de Exercício: o que foi marcado no período, o que foi feito, minutos,
 * intensidade e como a pessoa se sentiu (mesmo resumo da aba Histórico).
 */
export function activitiesReport(acts: ActivityRep[], days: number, now = new Date()): Report {
  const since = now.getTime() - days * DAY;
  const list = acts
    .filter((a) => {
      const t = new Date(a.starts_at).getTime();
      return t > since && t <= now.getTime();
    })
    .sort((a, b) => b.starts_at.localeCompare(a.starts_at));
  const withId = list.map((a, i) => ({ ...a, id: String(i) }));
  const done = withId.filter((a) => actStatus(a, now) === "feito");
  const byKind = new Map<string, number>();
  for (const a of done) byKind.set(a.kind, (byKind.get(a.kind) ?? 0) + 1);
  const feel = new Map<string, number>();
  for (const a of done)
    for (const f of parseActPlace(a.place).after?.feel ?? []) feel.set(f, (feel.get(f) ?? 0) + 1);
  const rows = withId.map((a) => {
    const n = parseActPlace(a.place);
    const af = n.after;
    return [
      fmtDate(a.starts_at),
      fmtTime(a.starts_at),
      actOf(a.kind).t,
      ACT_STATUS[actStatus(a, now)],
      af?.minutes ?? "",
      af?.intensity ?? "",
      (af?.feel ?? []).join(", "),
      af?.notes ?? "",
      a.friend_name ?? "",
      n.place,
    ];
  });
  const summary = actSummary(withId, days, now);
  const afterOf = (a: ActivityRep) => parseActPlace(a.place).after;
  const hour = (a: ActivityRep) => new Date(a.starts_at).getHours();
  const n = (f: (a: ActivityRep) => boolean) => done.filter(f).length;
  const anyIntensity = done.some((a) => afterOf(a)?.intensity);
  return {
    area: "atividades",
    title: "Relatório de exercício",
    period: periodText(days, now),
    summary: summary.length ? summary : ["Nada marcado no período."],
    charts: [
      {
        title: "Minutos de exercício",
        time: true,
        open: true,
        unit: "min",
        items: bucketize(
          done
            .filter((a) => actOf(a.kind).g === "exercicio")
            .map((a) => ({
              at: new Date(a.starts_at),
              value: parseActPlace(a.place).after?.minutes ?? 0,
            })),
          days,
          now,
          "sum",
        ),
      },
      {
        title: "Vezes que fez",
        time: true,
        items: bucketize(
          done.map((a) => ({ at: new Date(a.starts_at), value: 1 })),
          days,
          now,
          "sum",
        ),
      },
      {
        title: "Por exercício",
        items: [...byKind.entries()].map(([k, n]) => ({ label: actOf(k).t, value: n })),
      },
      ...(anyIntensity
        ? [
            {
              title: "Intensidade",
              keep: true,
              items: (["leve", "moderada", "forte"] as const).map((i) => ({
                label: { leve: "Leve", moderada: "Médio", forte: "Forte" }[i],
                value: n((a) => afterOf(a)?.intensity === i),
              })),
            },
          ]
        : []),
      ...(done.length
        ? [
            {
              title: "Dias da semana",
              time: true,
              items: ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((label, i) => ({
                label,
                value: n((a) => new Date(a.starts_at).getDay() === i),
              })),
            },
            {
              title: "Parte do dia",
              keep: true,
              items: [
                { label: "Manhã", value: n((a) => hour(a) < 12) },
                { label: "Tarde", value: n((a) => hour(a) >= 12 && hour(a) < 18) },
                { label: "Noite", value: n((a) => hour(a) >= 18) },
              ],
            },
          ]
        : []),
      ...(feel.size
        ? [
            {
              title: "Como se sentiu",
              items: [...feel.entries()].map(([label, value]) => ({ label, value })),
            },
          ]
        : []),
    ],
    sheets: [
      {
        name: "Exercícios",
        rows: [
          [
            "Dia",
            "Hora",
            "Exercício",
            "Situação",
            "Minutos",
            "Intensidade",
            "Como se sentiu",
            "Observação",
            "Amigo",
            "Local",
          ],
          ...rows,
        ],
      },
    ],
    tables: [
      {
        heading: "Exercícios",
        head: ["Dia", "Exercício", "Situação", "Min", "Intensidade", "Como se sentiu"],
        rows: rows.map((r) => [
          r[0] ?? "",
          r[2] ?? "",
          r[3] ?? "",
          r[4] ?? "",
          r[5] ?? "",
          r[6] ?? "",
        ]),
      },
    ],
  };
}

const ACT_STATUS: Record<string, string> = {
  proximo: "Marcado",
  pendente: "Sem registro",
  feito: "Feito",
  nao_feito: "Não feito",
};

// ---------- Família ----------

export type ContactRep = { name: string; relation: string | null; phone: string; priority: number };
export type CareLinkRep = {
  name: string;
  relation: string | null;
  role: string;
  member_id: string | null;
  can_meds: boolean;
  can_symptoms: boolean;
  can_vitals: boolean;
  can_appointments: boolean;
};

const fmtPhone = (p: string) => {
  const d = p.replace(/\D/g, "");
  return d.length >= 10 ? `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}` : p;
};

export function familyReport(
  contacts: ContactRep[],
  links: CareLinkRep[],
  now = new Date(),
): Report {
  const sorted = [...contacts].sort((a, b) => a.priority - b.priority);
  const byRel = new Map<string, number>();
  for (const c of contacts)
    byRel.set(c.relation || "Sem parentesco", (byRel.get(c.relation || "Sem parentesco") ?? 0) + 1);
  const yes = (b: boolean) => (b ? "Sim" : "Não");
  const contactRows = sorted.map((c, i) => [i + 1, c.name, c.relation ?? "", fmtPhone(c.phone)]);
  const linkRows = links.map((l) => [
    l.name,
    l.relation ?? "",
    l.role,
    l.member_id ? "Aceitou" : "Convite enviado",
    yes(l.can_meds),
    yes(l.can_symptoms),
    yes(l.can_vitals),
    yes(l.can_appointments),
  ]);
  return {
    area: "familia",
    title: "Relatório da família",
    period: `Situação em ${fmtDate(dKey(now))}`,
    summary: [
      contacts.length
        ? `${contacts.length} pessoa(s) recebem o SOS. Primeira da lista: ${sorted[0]?.name ?? ""}.`
        : "Ninguém cadastrado para receber o SOS.",
      ...(links.length ? [`${links.length} pessoa(s) acompanham pelo app.`] : []),
    ],
    charts: [
      {
        title: "Contatos por parentesco",
        items: [...byRel.entries()].map(([k, n]) => ({ label: k, value: n })),
      },
    ],
    sheets: [
      {
        name: "Contatos do SOS",
        rows: [["Ordem", "Nome", "Parentesco", "Celular"], ...contactRows],
      },
      {
        name: "Quem acompanha",
        rows: [
          [
            "Nome",
            "Parentesco",
            "Papel",
            "Situação",
            "Remédios",
            "Sintomas",
            "Medições",
            "Consultas",
          ],
          ...linkRows,
        ],
      },
    ],
    tables: [
      {
        heading: "Contatos do SOS (na ordem)",
        head: ["Ordem", "Nome", "Parentesco", "Celular"],
        rows: contactRows,
      },
      {
        heading: "Quem acompanha pelo app",
        head: ["Nome", "Parentesco", "Situação"],
        rows: linkRows.map((r) => [r[0] ?? "", r[1] ?? "", r[3] ?? ""]),
      },
    ],
  };
}

// ---------- Arquivos ----------

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export function fileBase(r: Report, person: string | undefined, now = new Date()): string {
  return [
    "cuidar",
    slug(r.title.replace(/^Relatório( de| da|:)?\s*/i, "")),
    person ? slug(person.split(" ")[0] ?? "") : "",
    dKey(now),
  ]
    .filter(Boolean)
    .join("-");
}

/** Listas por data ("23/12/2026" na 1ª coluna): separa por mês, na ordem em que já estão. */
function splitMonths(rows: Cell[][]): { title: string; rows: Cell[][] }[] {
  const out: { title: string; rows: Cell[][] }[] = [];
  for (const row of rows) {
    const m = /^\d{2}\/(\d{2})\/(\d{4})$/.exec(String(row[0] ?? ""));
    const title = m ? monthTitle(`${m[2]}-${m[1]}`) : "";
    const last = out[out.length - 1];
    if (last?.title === title) last.rows.push(row);
    else out.push({ title, rows: [row] });
  }
  return out.length ? out : [{ title: "", rows: [] }];
}

export function reportPdf(r: Report, person: string | undefined, now = new Date()): Uint8Array {
  const blocks: PdfBlock[] = [
    { kind: "heading", text: "Resumo" },
    ...r.summary.map((t) => ({ kind: "text" as const, text: `• ${t}` })),
    ...(r.months?.length ? [{ kind: "heading" as const, text: "Mês a mês" }, ...r.months] : []),
    ...r.charts
      .filter((c) => c.items.length && !c.screenOnly)
      .map((c) => ({
        kind: "bars" as const,
        title: c.title,
        items: c.items,
        ...(c.money ? { unit: " reais" } : c.unit ? { unit: c.unit } : {}),
      })),
    ...r.tables.flatMap((t) => [
      { kind: "heading" as const, text: t.heading },
      ...(t.flat ? [{ title: "", rows: t.rows }] : splitMonths(t.rows)).flatMap((m): PdfBlock[] => [
        ...(m.title
          ? [{ kind: "subheading" as const, text: `${m.title} (${m.rows.length})` }]
          : []),
        { kind: "table", head: t.head, rows: m.rows },
      ]),
    ]),
  ];
  return buildPdf(
    { title: `${r.title}${person ? ` — ${person}` : ""}`, subtitle: r.period, blocks },
    now,
  );
}

export function reportXlsx(r: Report, person: string | undefined): Uint8Array {
  return buildXlsx([
    {
      name: "Resumo",
      rows: [
        [r.title],
        [person ? `Pessoa: ${person}` : ""],
        [`Período: ${r.period}`],
        [],
        ...r.summary.map((s) => [s]),
      ],
    },
    ...r.sheets,
  ]);
}

/** Texto curto para mandar no WhatsApp junto com o arquivo. */
export function whatsappText(r: Report, person: string | undefined): string {
  return [
    `*${r.title}${person ? ` — ${person}` : ""}*`,
    r.period,
    "",
    ...r.summary.map((s) => `• ${s}`),
    "",
    "Enviado pelo Cuidar+",
  ].join("\n");
}
