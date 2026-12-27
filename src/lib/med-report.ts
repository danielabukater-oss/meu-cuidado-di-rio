// Relatório de remédios para o médico (PDF, Excel e texto do WhatsApp).
// Usa as doses já filtradas (período, remédios e situação escolhidos na tela).

import {
  STATE_TEXT,
  adherenceText,
  answerText,
  brDate,
  brTime,
  byDay,
  byMed,
  fmtPct,
  summarize,
  type DoseEntry,
  type DoseState,
} from "@/lib/med-doses";
import { BLANK_NOTE, MED_LEGEND, medMonth, monthTitle, monthsBetween } from "@/lib/month-grid";
import { buildPdf, buildXlsx, type PdfBlock } from "@/lib/report-files";

export type MedReportInput = {
  person?: string | undefined;
  from: string;
  to: string;
  /** Doses já filtradas. */
  doses: DoseEntry[];
  /** Nomes dos remédios escolhidos (vazio = todos). */
  medNames: string[];
  states: DoseState[];
  now?: Date;
};

const pad = (n: number) => String(n).padStart(2, "0");
const stamp = (d: Date) =>
  `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} às ${pad(d.getHours())}h${pad(d.getMinutes())}`;

const weekday = (k: string) => {
  const [y, m, d] = k.split("-").map(Number);
  const w = new Date(y ?? 2000, (m ?? 1) - 1, d ?? 1, 12).toLocaleDateString("pt-BR", {
    weekday: "short",
  });
  const s = w.replace(".", "");
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** Doses que entram no relatório: sem as futuras. */
export const reportable = (doses: DoseEntry[]) => doses.filter((d) => !d.future);

export function filtersText(i: MedReportInput): string {
  const meds = i.medNames.length ? i.medNames.join(", ") : "Todos";
  const st = i.states.length ? i.states.map((s) => STATE_TEXT[s]).join(", ") : "Todas";
  return `Remédios: ${meds} · Situação: ${st}`;
}

export function summaryLines(doses: DoseEntry[]): string[] {
  const s = summarize(doses);
  return [
    `Tomadas: ${s.takenAll}${s.extra ? ` (${s.taken} com horário e ${s.extra} só quando precisou)` : ""}`,
    `Doses previstas até agora: ${s.expected}`,
    `Não tomadas (a pessoa informou): ${s.skipped}`,
    `Sem registro (ninguém respondeu): ${s.missed}`,
    ...(s.expected ? [`Adesão (tomadas ÷ previstas): ${fmtPct(s.adherence)}`] : []),
    ...(s.late ? [`Respostas dadas depois do dia (tardias): ${s.late}`] : []),
    ...(s.pending ? [`Ainda pendentes hoje (fora do cálculo): ${s.pending}`] : []),
  ];
}

export function medReportPdf(i: MedReportInput): Uint8Array {
  const now = i.now ?? new Date();
  const doses = reportable(i.doses);
  const blocks: PdfBlock[] = [
    { kind: "heading", text: "1. Identificação" },
    { kind: "text", text: `Paciente: ${i.person || "não informado"}` },
    { kind: "text", text: `Período: ${brDate(i.from)} a ${brDate(i.to)}` },
    { kind: "text", text: `Emitido em: ${stamp(now)}` },
    { kind: "text", text: filtersText(i) },
    { kind: "heading", text: "2. Resumo geral" },
    ...summaryLines(doses).map((t) => ({ kind: "text" as const, text: `• ${t}` })),
    {
      kind: "text",
      text: 'Obs.: "Sem registro" quer dizer que ninguém confirmou a dose; não é o mesmo que "Não tomado". Doses futuras não entram no cálculo. Remédio "só quando precisar" conta em Tomadas, mas não na adesão.',
    },
  ];
  const months = monthsBetween(i.from, i.to);
  const line = (x: ReturnType<typeof summarize>) => [
    x.expected,
    x.takenAll,
    x.skipped,
    x.missed,
    adherenceText(x),
  ];
  const HEAD = ["Previstas", "Tomadas", "Não tomadas", "Sem registro", "Adesão"];
  blocks.push({ kind: "heading", text: "3. Mês a mês" });
  if (!doses.length)
    blocks.push({ kind: "text", text: "Nenhuma dose no período e filtros escolhidos." });
  else {
    blocks.push(
      {
        kind: "table",
        head: ["Mês", ...HEAD],
        widths: [1.9, 1, 1, 1.2, 1.3, 1],
        rows: months.map((ym) => [
          monthTitle(ym),
          ...line(summarize(doses.filter((d) => d.date.startsWith(ym)))),
        ]),
      },
      { kind: "legend", items: MED_LEGEND },
      { kind: "text", text: BLANK_NOTE },
    );
    for (const ym of months)
      blocks.push({ kind: "subheading", text: monthTitle(ym) }, medMonth(doses, ym, i.from, i.to));
  }
  const meds = byMed(doses);
  blocks.push(
    { kind: "heading", text: "4. Resumo por medicamento" },
    {
      kind: "table",
      head: ["Medicamento", ...HEAD],
      widths: [2.6, 1, 1, 1.2, 1.3, 1],
      rows: meds.map((m) => [
        `${m.name} ${m.dosage}`,
        m.expected || "Se precisar",
        m.takenAll,
        m.skipped,
        m.missed,
        adherenceText(m),
      ]),
    },
  );
  // Quando precisou: o médico quer ver o dia e a hora de cada vez.
  const extra = doses.filter((d) => d.asNeeded && d.state === "taken");
  if (extra.length)
    blocks.push(
      { kind: "subheading", text: `Só quando precisou (${extra.length})` },
      {
        kind: "table",
        head: ["Dia", "Hora", "Medicamento", "Dose", "Para quê"],
        widths: [1.3, 0.9, 2.2, 1.1, 1.5],
        rows: extra.map((d) => [
          `${weekday(d.date)}, ${brDate(d.date).slice(0, 5)}`,
          brTime(d.time),
          d.name,
          d.dosage,
          d.purpose ?? "",
        ]),
      },
    );
  // Só o que falhou: o que foi tomado já está no calendário (e a lista inteira, no Excel).
  const failed = doses.filter((d) => d.state === "skipped" || d.state === "missed");
  blocks.push(
    { kind: "heading", text: "5. Doses não tomadas ou sem registro" },
    { kind: "text", text: "A lista completa, com a hora de cada resposta, está no arquivo Excel." },
  );
  if (!failed.length) blocks.push({ kind: "text", text: "Nenhuma." });
  for (const ym of months) {
    const l = failed.filter((d) => d.date.startsWith(ym));
    if (!l.length) continue;
    blocks.push(
      { kind: "subheading", text: `${monthTitle(ym)} (${l.length})` },
      {
        kind: "table",
        head: ["Dia", "Horário", "Medicamento", "Dose", "Situação"],
        widths: [1.3, 0.9, 2.2, 1.1, 1.5],
        rows: l
          .slice()
          .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))
          .map((d) => [
            `${weekday(d.date)}, ${brDate(d.date).slice(0, 5)}`,
            brTime(d.time),
            d.name,
            d.dosage,
            d.state === "skipped" ? "Não tomou" : "Sem registro",
          ]),
      },
    );
  }
  return buildPdf(
    {
      title: "Relatório de uso de medicamentos",
      subtitle: `${i.person ? `${i.person} · ` : ""}${brDate(i.from)} a ${brDate(i.to)}`,
      blocks,
    },
    now,
  );
}

export function medReportXlsx(i: MedReportInput): Uint8Array {
  const now = i.now ?? new Date();
  const doses = reportable(i.doses);
  return buildXlsx([
    {
      name: "Resumo",
      rows: [
        ["Relatório de uso de medicamentos"],
        [`Paciente: ${i.person || "não informado"}`],
        [`Período: ${brDate(i.from)} a ${brDate(i.to)}`],
        [`Emitido em: ${stamp(now)}`],
        [filtersText(i)],
        [],
        ...summaryLines(doses).map((s) => [s]),
      ],
    },
    {
      name: "Doses",
      rows: [
        [
          "Data",
          "Dia",
          "Medicamento",
          "Dose",
          "Horário",
          "Situação",
          "Confirmado em",
          "Resposta tardia",
        ],
        ...doses.map((x) => [
          brDate(x.date),
          weekday(x.date),
          x.name,
          x.dosage,
          x.asNeeded ? `Quando precisou, às ${x.time}` : x.time,
          STATE_TEXT[x.state],
          x.answeredAt ? new Date(x.answeredAt).toLocaleString("pt-BR") : "",
          x.late ? "Sim" : "",
        ]),
      ],
    },
    {
      name: "Por dia",
      rows: [
        ["Data", "Previstas", "Tomadas", "Não tomadas", "Não respondidas", "Adesão"],
        ...byDay(doses, true).map((d) => [
          brDate(d.date),
          d.summary.expected,
          d.summary.takenAll,
          d.summary.skipped,
          d.summary.missed,
          adherenceText(d.summary),
        ]),
      ],
    },
    {
      name: "Por medicamento",
      rows: [
        ["Medicamento", "Dose", "Previstas", "Tomadas", "Não tomadas", "Não respondidas", "Adesão"],
        ...byMed(doses).map((m) => [
          m.name,
          m.dosage,
          m.expected || "Se precisar",
          m.takenAll,
          m.skipped,
          m.missed,
          adherenceText(m),
        ]),
      ],
    },
  ]);
}

export function medReportText(i: MedReportInput): string {
  const doses = reportable(i.doses);
  const meds = byMed(doses);
  return [
    `*Relatório de medicamentos${i.person ? ` — ${i.person}` : ""}*`,
    `${brDate(i.from)} a ${brDate(i.to)}`,
    filtersText(i),
    "",
    ...summaryLines(doses).map((s) => `• ${s}`),
    ...(meds.length ? ["", "*Por medicamento*"] : []),
    ...meds.map((m) =>
      !m.expected
        ? `• ${m.name}: tomou ${m.takenAll} ${m.takenAll === 1 ? "vez" : "vezes"} (só quando precisa)`
        : `• ${m.name}: ${m.taken}/${m.expected} tomadas (${fmtPct(m.adherence)}), ${m.skipped} não tomadas, ${m.missed} sem resposta`,
    ),
    "",
    "Enviado pelo Cuidar+",
  ].join("\n");
}

export const medReportFile = (i: MedReportInput, ext: "pdf" | "xlsx") => {
  const who = (i.person ?? "")
    .split(" ")[0]
    ?.toLowerCase()
    .normalize("NFD")
    .replace(/[^a-z]/g, "");
  return `cuidar-remedios${who ? `-${who}` : ""}-${i.from}-a-${i.to}.${ext}`;
};
