// Calendário de vacinação do SUS e a situação de cada dose. Funções puras (src/test/vaccines.test.ts).
// Fonte: Instrução Normativa do Calendário Nacional de Vacinação 2026, 4ª versão (outubro/2026),
// Ministério da Saúde. Inclui o 2º reforço da pólio aos 4 anos (Nota Técnica 64/2026).
// O app só organiza: não manda tomar. Dose atrasada tem regra própria, e quem decide é o posto.
// Ao atualizar: conferir idades no documento oficial novo e mudar CALENDAR_DATE.

export const CALENDAR_DATE = "outubro de 2026";
export const CALENDAR_URL =
  "https://www.gov.br/saude/pt-br/vacinacao/publicacoes/instrucao-normativa-que-instrui-o-calendario-nacional-de-vacinacao-2026.pdf";

export type VaccineRow = {
  id: string;
  code: string | null;
  name: string;
  dose: string | null;
  status: "tomou" | "nao" | "marcada";
  taken_on: string | null;
  /** Dia marcado para tomar ("AAAA-MM-DD") e a hora, se tiver ("HH:MM"). */
  due_on?: string | null;
  due_time?: string | null;
  place: string | null;
  /** Pagou? (vazio = não respondeu) e quanto, em reais. */
  paid?: boolean | null;
  price?: number | string | null;
};

export type Dose = {
  code: string;
  name: string;
  dose: string;
  /** Contra o quê, em palavras simples. */
  against: string;
  /** Idade recomendada, em meses. */
  at: number;
  /** Idade em meses a partir da qual a rotina do SUS não aplica mais (conversar no posto). */
  until?: number | undefined;
  note?: string;
  /** Entra no "Tomou todas"? Não: doses novas ou de campanha, que muita gente não tomou. */
  bulk?: false;
};

const Y = 12;
const PENTA = "Difteria, tétano, coqueluche, hepatite B e meningite por Hib";
const POLIO = "Paralisia infantil";
const DTP = "Difteria, tétano e coqueluche";
const SCR = "Sarampo, caxumba e rubéola";
const OLD_POLIO = "Antes era a gotinha: também vale.";
const TETRA = "A tetraviral vale por tríplice viral e catapora juntas.";

/** Do nascimento aos 14 anos. */
export const CHILD: Dose[] = [
  {
    code: "bcg",
    name: "BCG",
    dose: "Dose única",
    against: "Tuberculose grave",
    at: 0,
    until: 5 * Y,
  },
  {
    code: "hepb-0",
    name: "Hepatite B",
    dose: "Ao nascer",
    against: "Hepatite B",
    at: 0,
    until: 1,
    note: "Se perdeu, a penta também protege.",
  },
  { code: "penta-1", name: "Penta", dose: "1ª dose", against: PENTA, at: 2, until: 7 * Y },
  {
    code: "vip-1",
    name: "Poliomielite (VIP)",
    dose: "1ª dose",
    against: POLIO,
    at: 2,
    until: 5 * Y,
  },
  {
    code: "rota-1",
    name: "Rotavírus",
    dose: "1ª dose",
    against: "Diarreia grave",
    at: 2,
    until: 12,
  },
  {
    code: "pneumo-1",
    name: "Pneumocócica",
    dose: "1ª dose",
    against: "Pneumonia, meningite e otite",
    at: 2,
    until: 5 * Y,
  },
  {
    code: "menc-1",
    name: "Meningocócica C",
    dose: "1ª dose",
    against: "Meningite C",
    at: 3,
    until: 12,
  },
  { code: "penta-2", name: "Penta", dose: "2ª dose", against: PENTA, at: 4, until: 7 * Y },
  {
    code: "vip-2",
    name: "Poliomielite (VIP)",
    dose: "2ª dose",
    against: POLIO,
    at: 4,
    until: 5 * Y,
  },
  {
    code: "rota-2",
    name: "Rotavírus",
    dose: "2ª dose",
    against: "Diarreia grave",
    at: 4,
    until: 24,
  },
  {
    code: "pneumo-2",
    name: "Pneumocócica",
    dose: "2ª dose",
    against: "Pneumonia, meningite e otite",
    at: 4,
    until: 5 * Y,
  },
  {
    code: "menc-2",
    name: "Meningocócica C",
    dose: "2ª dose",
    against: "Meningite C",
    at: 5,
    until: 12,
  },
  { code: "penta-3", name: "Penta", dose: "3ª dose", against: PENTA, at: 6, until: 7 * Y },
  {
    code: "vip-3",
    name: "Poliomielite (VIP)",
    dose: "3ª dose",
    against: POLIO,
    at: 6,
    until: 5 * Y,
  },
  {
    code: "gripe-1",
    name: "Gripe",
    dose: "1ª dose da vida",
    against: "Gripe",
    at: 6,
    until: 6 * Y,
    bulk: false,
  },
  {
    code: "covid-1",
    name: "Covid-19",
    dose: "1ª dose",
    against: "Covid-19",
    at: 6,
    until: 5 * Y,
    bulk: false,
  },
  {
    code: "gripe-2",
    name: "Gripe",
    dose: "2ª dose da vida",
    against: "Gripe",
    at: 7,
    until: 6 * Y,
    bulk: false,
  },
  {
    code: "covid-2",
    name: "Covid-19",
    dose: "2ª dose",
    against: "Covid-19",
    at: 7,
    until: 5 * Y,
    bulk: false,
  },
  { code: "fa-1", name: "Febre amarela", dose: "1ª dose", against: "Febre amarela", at: 9 },
  {
    code: "covid-3",
    name: "Covid-19",
    dose: "3ª dose",
    against: "Covid-19",
    at: 9,
    until: 5 * Y,
    bulk: false,
    note: "Só com a vacina da Pfizer.",
  },
  { code: "scr-1", name: "Tríplice viral", dose: "1ª dose", against: SCR, at: 12 },
  {
    code: "pneumo-r",
    name: "Pneumocócica",
    dose: "Reforço",
    against: "Pneumonia, meningite e otite",
    at: 12,
    until: 5 * Y,
  },
  {
    code: "acwy-1",
    name: "Meningocócica ACWY",
    dose: "Reforço",
    against: "Meningites A, C, W e Y",
    at: 12,
    until: 5 * Y,
    note: "Antes o reforço era da C: também vale.",
  },
  {
    code: "vip-r1",
    name: "Poliomielite (VIP)",
    dose: "1º reforço",
    against: POLIO,
    at: 15,
    until: 5 * Y,
    note: OLD_POLIO,
  },
  { code: "dtp-r1", name: "DTP", dose: "1º reforço", against: DTP, at: 15, until: 7 * Y },
  {
    code: "hepa",
    name: "Hepatite A",
    dose: "Dose única",
    against: "Hepatite A",
    at: 15,
    until: 5 * Y,
  },
  { code: "scr-2", name: "Tríplice viral", dose: "2ª dose", against: SCR, at: 15, note: TETRA },
  {
    code: "var-1",
    name: "Catapora (varicela)",
    dose: "1ª dose",
    against: "Catapora",
    at: 15,
    until: 7 * Y,
    note: TETRA,
  },
  {
    code: "vip-r2",
    name: "Poliomielite (VIP)",
    dose: "2º reforço",
    against: POLIO,
    at: 4 * Y,
    until: 5 * Y,
    note: OLD_POLIO,
  },
  { code: "dtp-r2", name: "DTP", dose: "2º reforço", against: DTP, at: 4 * Y, until: 7 * Y },
  {
    code: "fa-2",
    name: "Febre amarela",
    dose: "Reforço",
    against: "Febre amarela",
    at: 4 * Y,
    note: "Quem tomou a 1ª com 5 anos ou mais não precisa.",
  },
  {
    code: "var-2",
    name: "Catapora (varicela)",
    dose: "2ª dose",
    against: "Catapora",
    at: 4 * Y,
    until: 7 * Y,
  },
  {
    code: "hpv",
    name: "HPV",
    dose: "Dose única",
    against: "Câncer de colo do útero e outros",
    at: 9 * Y,
    until: 15 * Y,
    note: "De 15 a 19 anos, pergunte no posto.",
  },
  {
    code: "dengue-1",
    name: "Dengue",
    dose: "1ª dose",
    against: "Dengue",
    at: 10 * Y,
    until: 15 * Y,
  },
  {
    code: "dengue-2",
    name: "Dengue",
    dose: "2ª dose",
    against: "Dengue",
    at: 10 * Y + 3,
    until: 15 * Y,
    note: "3 meses depois da 1ª.",
  },
  {
    code: "acwy-2",
    name: "Meningocócica ACWY",
    dose: "Dose do adolescente",
    against: "Meningites A, C, W e Y",
    at: 11 * Y,
    until: 15 * Y,
  },
];

/** De 20 anos em diante: vale o que a pessoa já tem na caderneta. */
export const ADULT: Dose[] = [
  {
    code: "hepb-a1",
    name: "Hepatite B",
    dose: "1ª dose",
    against: "Hepatite B",
    at: 20 * Y,
    note: "Quem tomou as 3 quando criança não precisa.",
  },
  { code: "hepb-a2", name: "Hepatite B", dose: "2ª dose", against: "Hepatite B", at: 20 * Y },
  { code: "hepb-a3", name: "Hepatite B", dose: "3ª dose", against: "Hepatite B", at: 20 * Y },
  {
    code: "fa-1",
    name: "Febre amarela",
    dose: "Dose única",
    against: "Febre amarela",
    at: 20 * Y,
    until: 60 * Y,
  },
  {
    code: "scr-1",
    name: "Tríplice viral",
    dose: "1ª dose",
    against: SCR,
    at: 20 * Y,
    until: 60 * Y,
  },
  {
    code: "scr-2",
    name: "Tríplice viral",
    dose: "2ª dose",
    against: SCR,
    at: 20 * Y,
    until: 30 * Y,
  },
];

/** Qual caderneta: a do SUS ou a das clínicas particulares. */
export type Cal = "sus" | "privada";

// Calendário das clínicas. Fonte: calendários de vacinação SBIm 2026/2027 (criança, adolescente,
// adulto e idoso, 20/07/2026). Idades que a SBIm dá só na tabela foram conferidas com o calendário
// da SBP 2026/2027 (Documento Científico 56, 28/07/2026).
// O código da dose é o MESMO do SUS quando é a mesma proteção: anotou numa caderneta, vale na outra.
export const PRIVATE_DATE = "2026/2027, julho de 2026";
export const PRIVATE_URL =
  "https://sbim.org.br/images/livreto-Calend-SBIm-2026-27-260720.pdf_2026-07-22.pdf";

const sus = (code: string, patch: Partial<Dose> = {}): Dose => {
  const d = CHILD.find((x) => x.code === code);
  if (!d) throw new Error(`Dose fora do calendário: ${code}`);
  return { ...d, ...patch };
};
const HEXA = "A hexa da clínica vale por penta e pólio juntas: escolha as duas.";
const PNEUMO = "Pneumonia, meningite e otite";
const ACWY = "Meningocócica ACWY ou C";
const MENB = { name: "Meningocócica B", against: "Meningite B", bulk: false } as const;

export const PRIVATE_CHILD: Dose[] = [
  sus("bcg"),
  sus("hepb-0"),
  {
    code: "vsr",
    name: "VSR (nirsevimabe)",
    dose: "Dose única",
    against: "Bronquiolite",
    at: 0,
    until: 12,
    bulk: false,
    note: "Se a mãe tomou a vacina na gestação, pergunte ao pediatra.",
  },
  sus("penta-1", { note: HEXA }),
  sus("vip-1"),
  sus("rota-1"),
  sus("pneumo-1"),
  sus("menc-1", { name: ACWY, against: "Meningites A, C, W e Y" }),
  { ...MENB, code: "menb-1", dose: "1ª dose", at: 3 },
  sus("penta-2", { note: HEXA }),
  sus("vip-2"),
  sus("rota-2"),
  sus("pneumo-2"),
  sus("menc-2", { name: ACWY, against: "Meningites A, C, W e Y" }),
  { ...MENB, code: "menb-2", dose: "2ª dose", at: 5 },
  sus("penta-3", { note: HEXA }),
  sus("vip-3"),
  {
    code: "rota-3",
    name: "Rotavírus",
    dose: "3ª dose",
    against: "Diarreia grave",
    at: 6,
    until: 24,
    bulk: false,
    note: "Só com a vacina pentavalente (RV5).",
  },
  { code: "pneumo-3", name: "Pneumocócica", dose: "3ª dose", against: PNEUMO, at: 6, until: 5 * Y },
  sus("gripe-1", { until: 9 * Y }),
  sus("covid-1"),
  sus("gripe-2", { until: 9 * Y }),
  sus("covid-2"),
  sus("fa-1"),
  sus("covid-3"),
  sus("scr-1"),
  sus("var-1", { at: 12, until: undefined }),
  sus("pneumo-r"),
  sus("acwy-1", { name: ACWY }),
  { ...MENB, code: "menb-r", dose: "Reforço", at: 12 },
  sus("hepa", { dose: "1ª dose", at: 12, until: undefined }),
  sus("vip-r1"),
  sus("dtp-r1", { name: "DTPa" }),
  {
    code: "hib-r",
    name: "Hib",
    dose: "Reforço",
    against: "Meningite por Hib",
    at: 15,
    until: 5 * Y,
    bulk: false,
    note: "Vem junto na penta da clínica.",
  },
  sus("scr-2"),
  sus("var-2", { at: 15, until: undefined, note: "3 meses depois da 1ª." }),
  { code: "hepa-2", name: "Hepatite A", dose: "2ª dose", against: "Hepatite A", at: 18 },
  sus("vip-r2", { until: 7 * Y }),
  sus("dtp-r2", { name: "DTPa" }),
  sus("fa-2"),
  sus("dengue-1", { at: 4 * Y, until: undefined, bulk: false }),
  sus("dengue-2", { at: 4 * Y + 3, until: undefined, bulk: false }),
  {
    code: "acwy-5",
    name: "Meningocócica ACWY",
    dose: "Reforço dos 5 anos",
    against: "Meningites A, C, W e Y",
    at: 5 * Y,
    until: 11 * Y,
    bulk: false,
  },
  sus("hpv", { dose: "1ª dose", until: undefined, note: "Na clínica é a HPV9, em 2 doses." }),
  {
    code: "hpv-2",
    name: "HPV",
    dose: "2ª dose",
    against: "Câncer de colo do útero e outros",
    at: 9 * Y + 6,
    note: "6 meses depois da 1ª.",
  },
  sus("acwy-2", { until: undefined }),
];

const ADULT_HPV = { name: "HPV", against: "Câncer de colo do útero e outros", until: 46 * Y };
const NOT_IF = "Quem já teve a doença ou já tomou não precisa.";
/** Só a rotina: as que dependem da situação (meningites, viagem, risco) ficam em "Outra vacina". */
export const PRIVATE_ADULT: Dose[] = [
  ...ADULT.map((d) => (d.code === "scr-2" ? { ...d, until: 60 * Y } : d)).map((d) =>
    d.code === "fa-1" ? { ...d, dose: "1ª dose", note: "A SBIm indica outra 10 anos depois." } : d,
  ),
  ...["1ª dose", "2ª dose"].flatMap((dose, i): Dose[] => [
    {
      code: i ? "hepa-2" : "hepa",
      name: "Hepatite A",
      dose,
      against: "Hepatite A",
      at: 20 * Y,
      until: 60 * Y,
      note: NOT_IF,
    },
    {
      code: `var-${i + 1}`,
      name: "Catapora (varicela)",
      dose,
      against: "Catapora",
      at: 20 * Y,
      until: 60 * Y,
      note: NOT_IF,
    },
    {
      code: `dengue-${i + 1}`,
      name: "Dengue",
      dose,
      against: "Dengue",
      at: 20 * Y,
      until: 60 * Y,
    },
  ]),
  { ...ADULT_HPV, code: "hpv", dose: "1ª dose", at: 20 * Y },
  { ...ADULT_HPV, code: "hpv-2", dose: "2ª dose", at: 20 * Y },
  { ...ADULT_HPV, code: "hpv-3", dose: "3ª dose", at: 20 * Y },
  {
    code: "zoster-1",
    name: "Herpes-zóster",
    dose: "1ª dose",
    against: "Cobreiro (herpes-zóster)",
    at: 50 * Y,
  },
  {
    code: "zoster-2",
    name: "Herpes-zóster",
    dose: "2ª dose",
    against: "Cobreiro (herpes-zóster)",
    at: 50 * Y,
    note: "2 meses depois da 1ª.",
  },
  {
    code: "pneumo-a",
    name: "Pneumocócica 20",
    dose: "Dose única",
    against: "Pneumonia e meningite",
    at: 50 * Y,
  },
  {
    code: "vsr-a",
    name: "VSR (bronquiolite)",
    dose: "Dose única",
    against: "Vírus que causa pneumonia e bronquiolite",
    at: 70 * Y,
    note: "Dos 18 aos 69 anos, só quem tem mais risco: pergunte ao médico.",
  },
];

/** Repete: a próxima conta da última que tomou. */
export type Repeat = {
  base: string;
  name: string;
  dose: string;
  against: string;
  /** Faixas de idade (meses) em que o SUS oferece na rotina. */
  ages: [number, number][];
  every: number;
  everyText: string;
};
export const REPEATS: Repeat[] = [
  {
    base: "gripe",
    name: "Gripe",
    dose: "Todo ano",
    against: "Gripe",
    ages: [
      [19, 6 * Y],
      [60 * Y, 200 * Y],
    ],
    every: 12,
    everyText: "todo ano",
  },
  {
    base: "covid",
    name: "Covid-19",
    dose: "A cada 6 meses",
    against: "Covid-19",
    ages: [[60 * Y, 200 * Y]],
    every: 6,
    everyText: "a cada 6 meses",
  },
  {
    base: "dt",
    name: "dT (tétano e difteria)",
    dose: "A cada 10 anos",
    against: "Tétano e difteria",
    ages: [[14 * Y, 200 * Y]],
    every: 120,
    everyText: "a cada 10 anos",
  },
];

/** Na clínica: gripe para todas as idades e dTpa a partir dos 9 anos. */
export const PRIVATE_REPEATS: Repeat[] = REPEATS.map((r) =>
  r.base === "gripe"
    ? { ...r, ages: [[19, 200 * Y]] }
    : r.base === "dt"
      ? {
          ...r,
          name: "dTpa (ou dT)",
          against: "Tétano, difteria e coqueluche",
          ages: [[9 * Y, 200 * Y]],
        }
      : r,
);

/**
 * Fora da lista da idade: as que se repetem e as de clínica, campanha, viagem ou gestação.
 * Só nomes, para marcar com um toque. Quem indica é o posto ou o médico.
 */
export const OTHERS: { base: string | null; name: string }[] = [
  { base: "gripe", name: "Gripe" },
  { base: "covid", name: "Covid-19" },
  { base: "dt", name: "dT (tétano e difteria)" },
  { base: null, name: "dTpa (gestante)" },
  { base: null, name: "VSR (bronquiolite)" },
  { base: null, name: "Meningocócica B" },
  { base: null, name: "Meningocócica ACWY" },
  { base: null, name: "Pneumocócica" },
  { base: null, name: "Hepatite A" },
  { base: null, name: "Hepatite B" },
  { base: null, name: "Febre amarela" },
  { base: null, name: "Tríplice viral" },
  { base: null, name: "Tetraviral" },
  { base: null, name: "Catapora (varicela)" },
  { base: null, name: "HPV" },
  { base: null, name: "Dengue" },
  { base: null, name: "Herpes-zóster" },
  { base: null, name: "Raiva" },
  { base: null, name: "Febre tifoide" },
];

const pad = (n: number) => String(n).padStart(2, "0");
export const isoDay = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Soma meses a um dia "AAAA-MM-DD" (31/01 + 1 mês = 28/02). */
export function addMonths(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const t = new Date(y, m - 1 + n, 1, 12);
  const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(Math.min(d, last))}`;
}
/** Meses completos de vida. */
export function ageMonths(birth: string, today: string): number {
  const [y, m, d] = birth.split("-").map(Number) as [number, number, number];
  const [y2, m2, d2] = today.split("-").map(Number) as [number, number, number];
  const n = (y2 - y) * 12 + (m2 - m);
  const lastDay = new Date(y2, m2, 0).getDate();
  return d2 >= Math.min(d, lastDay) ? n : n - 1;
}

export type State =
  /** Anotada como tomada. */
  | "tomou"
  /** Já está na idade e não foi marcada. */
  | "falta"
  /** A pessoa marcou "não tomou" e ainda dá na rotina. */
  | "nao"
  /** Tem dia marcado para tomar. */
  | "marcada"
  /** Ainda vai chegar a idade. */
  | "proxima"
  /** Era para antes e a rotina não aplica mais: conferir a caderneta. */
  | "antes";

export type Item = Dose & { state: State; due: string; row?: VaccineRow };
export type Group = { at: number; title: string; items: Item[] };
export type RepeatItem = Repeat & {
  due: string | null;
  state: "falta" | "proxima" | "nao" | "marcada";
  last: string | null;
  noRow?: VaccineRow;
  marked?: VaccineRow;
};

export function ageTitle(at: number): string {
  if (at === 0) return "Ao nascer";
  if (at < 24) return at === 1 ? "1 mês" : `${at} meses`;
  if (at === 20 * Y) return "Adulto";
  const y = Math.floor(at / 12);
  return at % 12 ? `${y} anos e ${at % 12} meses` : `${y} anos`;
}

function stateOf(d: Dose, age: number, row: VaccineRow | undefined): State {
  if (row?.status === "tomou") return "tomou";
  if (age < d.at) return "proxima";
  if (row?.status === "marcada") return "marcada";
  if (d.until !== undefined && age >= d.until) return "antes";
  return row ? "nao" : "falta";
}

/** Caderneta de uma pessoa: doses por idade + as que se repetem. */
export function schedule(birth: string, rows: VaccineRow[], today: string, cal: Cal = "sus") {
  const priv = cal === "privada";
  const age = ageMonths(birth, today);
  const byCode = new Map(rows.filter((r) => r.code).map((r) => [r.code as string, r]));
  const groups: Group[] = [];
  for (const d of age < 20 * Y ? (priv ? PRIVATE_CHILD : CHILD) : priv ? PRIVATE_ADULT : ADULT) {
    const row = byCode.get(d.code);
    const state = stateOf(d, age, row);
    // Adulto: dose que já não é da idade dele não vira pendência.
    if (age >= 20 * Y && state === "antes") continue;
    const item: Item = { ...d, state, due: addMonths(birth, d.at), ...(row ? { row } : {}) };
    const g = groups.find((x) => x.at === d.at);
    if (g) g.items.push(item);
    else groups.push({ at: d.at, title: ageTitle(d.at), items: [item] });
  }
  const repeats: RepeatItem[] = [];
  for (const r of priv ? PRIVATE_REPEATS : REPEATS) {
    const start = r.ages.find(([, b]) => age < b);
    if (!start) continue;
    if (age < start[0] - 12) continue;
    const last =
      rows
        .filter(
          (x) =>
            x.status === "tomou" && x.taken_on && new RegExp(`^${r.base}[-@]`).test(x.code ?? ""),
        )
        .map((x) => x.taken_on as string)
        .sort()
        .at(-1) ?? null;
    const first = addMonths(birth, start[0]);
    const next = last ? addMonths(last, r.every) : first;
    const due = next > first ? next : first;
    const noRow = byCode.get(`${r.base}@nao`);
    const marked = byCode.get(`${r.base}@marcada`);
    repeats.push({
      ...r,
      last,
      due,
      state: marked ? "marcada" : due > today ? "proxima" : noRow ? "nao" : "falta",
      ...(noRow ? { noRow } : {}),
      ...(marked ? { marked } : {}),
    });
  }
  return { age, groups, repeats };
}

export const isPending = (s: State | RepeatItem["state"]) => s === "falta" || s === "nao";

/** Separa os grupos: o que resolver, o que vem, o de antes e o que já está completo. */
export function split(groups: Group[]) {
  const has = (g: Group, ...s: State[]) => g.items.some((i) => s.includes(i.state));
  const todo = groups.filter((g) => has(g, "falta", "nao", "marcada"));
  const rest = groups.filter((g) => !todo.includes(g));
  const next = rest.filter((g) => has(g, "proxima"));
  const before = rest.filter((g) => !next.includes(g) && has(g, "antes"));
  const done = rest.filter((g) => !next.includes(g) && !before.includes(g));
  return { todo, next, before, done };
}

/** Doses que o "Tomou todas" marca (só as já passadas, sem as novas e de campanha). */
export const bulkOf = (groups: Group[]) =>
  groups.flatMap((g) =>
    g.items.filter((i) => i.bulk !== false && (isPending(i.state) || i.state === "antes")),
  );

export const brDay = (d: string) => d.split("-").reverse().join("/");
/** Mês e ano: a data exata depende do posto. */
export const brMonth = (d: string) => `${d.slice(5, 7)}/${d.slice(0, 4)}`;

/** Uma vacina que dá para escolher ao agendar. */
export type Option = {
  key: string;
  /** Código da dose; nas que se repetem, só a base ("gripe"). */
  code: string | null;
  base: string | null;
  name: string;
  dose: string | null;
  /** Já anotada como "não tomou" ou marcada para outro dia: muda a mesma linha. */
  row?: VaccineRow;
};
export type OptionGroup = { key: string; title: string; options: Option[] };

/** Opções na ordem do que importa para a idade: agora, próximas, de antes e outras. */
export function optionGroups(
  birth: string | null,
  rows: VaccineRow[],
  today: string,
  cal: Cal = "sus",
): OptionGroup[] {
  const now: Option[] = [];
  const next: Option[] = [];
  const old: Option[] = [];
  if (birth) {
    const { groups, repeats } = schedule(birth, rows, today, cal);
    for (const i of groups.flatMap((g) => g.items)) {
      if (i.state === "tomou") continue;
      const list = i.state === "proxima" ? next : i.state === "antes" ? old : now;
      list.push({
        key: i.code,
        code: i.code,
        base: null,
        name: i.name,
        dose: i.dose,
        ...(i.row ? { row: i.row } : {}),
      });
    }
    for (const r of repeats) {
      const row = r.marked ?? r.noRow;
      (r.state === "proxima" ? next : now).push({
        key: `rep-${r.base}`,
        code: null,
        base: r.base,
        name: r.name,
        dose: null,
        ...(row ? { row } : {}),
      });
    }
  }
  // A dose da idade mais perto de hoje vem primeiro (a lista de bebê fica no fim).
  now.reverse();
  const used = new Set([...now, ...next].map((o) => o.base).filter(Boolean));
  // Vacina que já está na lista da idade não aparece de novo com outro registro.
  const listed = new Set([...now, ...next, ...old].map((o) => o.name));
  const others: Option[] = OTHERS.filter((o) =>
    o.base ? !used.has(o.base) : !listed.has(o.name),
  ).map((o) => {
    const row = o.base ? rows.find((r) => r.code === `${o.base}@marcada`) : undefined;
    return {
      key: `outra-${o.name}`,
      code: null,
      base: o.base,
      name: o.name,
      dose: null,
      ...(row ? { row } : {}),
    };
  });
  return [
    { key: "agora", title: "Da idade agora", options: now },
    { key: "proximas", title: "Próximas da idade", options: next },
    { key: "antes", title: "De quando era menor", options: old },
    { key: "outras", title: "Todas as outras", options: others },
  ].filter((g) => g.options.length);
}

/** Para a voz: as do SUS e, na caderneta privada, também as doses que só ela tem. */
export function voiceOptions(
  birth: string | null,
  rows: VaccineRow[],
  today: string,
  cal: Cal,
): Option[] {
  const all = optionGroups(birth, rows, today).flatMap((g) => g.options);
  if (cal === "sus") return all;
  const known = new Set([
    ...all.map((o) => o.code),
    ...rows.filter((r) => r.status === "tomou").map((r) => r.code),
  ]);
  const extra = optionGroups(birth, rows, today, cal)
    .flatMap((g) => g.options)
    .filter((o) => o.code && !known.has(o.code));
  const names = new Set(extra.map((o) => o.name));
  return [...all.filter((o) => o.code || o.base || !names.has(o.name)), ...extra];
}

/** Código da linha: dose do calendário tem um só; as que se repetem, um por dia. */
export const codeFor = (o: Pick<Option, "code" | "base">, day: string | null) =>
  o.code ?? (o.base ? `${o.base}@${day ?? "marcada"}` : null);

/** "gripe@marcada" → "gripe". */
export const baseOf = (code: string | null) => /^(gripe|covid|dt)@/.exec(code ?? "")?.[1] ?? null;

export type Visit = {
  key: string;
  day: string;
  time: string | null;
  place: string | null;
  rows: VaccineRow[];
};

/** Vacinas marcadas para o mesmo dia, hora e lugar formam uma ida só ao posto. */
export function visits(rows: VaccineRow[]): Visit[] {
  const out: Visit[] = [];
  for (const r of rows) {
    if (r.status !== "marcada" || !r.due_on) continue;
    const key = [r.due_on, r.due_time ?? "", r.place ?? ""].join("|");
    const v = out.find((x) => x.key === key);
    if (v) v.rows.push(r);
    else out.push({ key, day: r.due_on, time: r.due_time ?? null, place: r.place, rows: [r] });
  }
  return out.sort((a, b) => a.key.localeCompare(b.key));
}

/** "Hoje", "Amanhã", "Em 6 dias" ou "Já passou". */
export function inDays(day: string, today: string): string {
  const n = Math.round((Date.parse(`${day}T12:00Z`) - Date.parse(`${today}T12:00Z`)) / 86400000);
  return n < 0 ? "Já passou" : n === 0 ? "Hoje" : n === 1 ? "Amanhã" : `Em ${n} dias`;
}
export const brHour = (t: string | null) => (t ? t.replace(":", "h") : "");
