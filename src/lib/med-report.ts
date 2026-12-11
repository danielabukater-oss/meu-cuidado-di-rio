// Relatório de remédios para o médico (PDF, Excel e texto do WhatsApp).
// Usa as doses já filtradas (período, remédios e situação escolhidos na tela).

import {
  STATE_TEXT,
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
  const asNeeded = doses.filter((d) => d.asNeeded && d.state === "taken").length;
  return [
    `Doses previstas até agora: ${s.expected}`,
    `Tomadas: ${s.taken}`,
    `Não tomadas (a pessoa informou): ${s.skipped}`,
    `Não respondidas (sem confirmação): ${s.missed}`,
    `Adesão (tomadas ÷ previstas): ${fmtPct(s.adherence)}`,
    ...(s.late ? [`Respostas dadas depois do dia (tardias): ${s.late}`] : []),
    ...(s.pending ? [`Ainda pendentes hoje (fora do cálculo): ${s.pending}`] : []),
    ...(asNeeded ? [`Remédios "só quando precisar" tomados: ${asNeeded}`] : []),
  ];
}

const DAILY_HEAD = ["Data", "Medicamento", "Dose", "Horário previsto", "Situação", "Confirmação"];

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
      text: 'Obs.: "Não respondido" quer dizer que ninguém confirmou a dose; não é o mesmo que "Não tomado". Doses futuras não entram no cálculo.',
    },
    { kind: "heading", text: "3. Detalhamento diário" },
  ];
  const days = byDay(doses, true);
  if (!days.length)
    blocks.push({ kind: "text", text: "Nenhuma dose no período e filtros escolhidos." });
  for (const d of days) {
    const s = d.summary;
    blocks.push({
      kind: "text",
      text: `${weekday(d.date)}, ${brDate(d.date)} — tomadas ${s.taken} · não tomadas ${s.skipped} · não respondidas ${s.missed}`,
    });
    blocks.push({
      kind: "table",
      head: DAILY_HEAD,
      widths: [1.2, 2, 1, 1.6, 1.6, 2.2],
      rows: d.doses.map((x) => [
        brDate(x.date),
        x.asNeeded ? `${x.name} (se precisar)` : x.name,
        x.dosage,
        x.asNeeded ? "—" : brTime(x.time),
        STATE_TEXT[x.state],
        answerText(x),
      ]),
    });
  }
  const meds = byMed(doses.filter((d) => !d.asNeeded));
  blocks.push(
    { kind: "heading", text: "4. Resumo por medicamento" },
    {
      kind: "table",
      head: ["Medicamento", "Previstas", "Tomadas", "Não tomadas", "Não respondidas", "Adesão"],
      widths: [2.6, 1, 1, 1.2, 1.4, 1],
      rows: meds.map((m) => [
        `${m.name} ${m.dosage}`,
        m.expected,
        m.taken,
        m.skipped,
        m.missed,
        fmtPct(m.adherence),
      ]),
    },
  );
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
          "Horário previsto",
          "Situação",
          "Confirmado em",
          "Resposta tardia",
        ],
        ...doses.map((x) => [
          brDate(x.date),
          weekday(x.date),
          x.name,
          x.dosage,
          x.asNeeded ? "Quando precisar" : x.time,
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
          d.summary.taken,
          d.summary.skipped,
          d.summary.missed,
          fmtPct(d.summary.adherence),
        ]),
      ],
    },
    {
      name: "Por medicamento",
      rows: [
        ["Medicamento", "Dose", "Previstas", "Tomadas", "Não tomadas", "Não respondidas", "Adesão"],
        ...byMed(doses.filter((d) => !d.asNeeded)).map((m) => [
          m.name,
          m.dosage,
          m.expected,
          m.taken,
          m.skipped,
          m.missed,
          fmtPct(m.adherence),
        ]),
      ],
    },
  ]);
}

export function medReportText(i: MedReportInput): string {
  const doses = reportable(i.doses);
  const meds = byMed(doses.filter((d) => !d.asNeeded));
  return [
    `*Relatório de medicamentos${i.person ? ` — ${i.person}` : ""}*`,
    `${brDate(i.from)} a ${brDate(i.to)}`,
    filtersText(i),
    "",
    ...summaryLines(doses).map((s) => `• ${s}`),
    ...(meds.length ? ["", "*Por medicamento*"] : []),
    ...meds.map(
      (m) =>
        `• ${m.name}: ${m.taken}/${m.expected} tomadas (${fmtPct(m.adherence)}), ${m.skipped} não tomadas, ${m.missed} sem resposta`,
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
