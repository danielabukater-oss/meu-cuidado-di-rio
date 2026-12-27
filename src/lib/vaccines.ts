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
  status: "tomou" | "nao";
  taken_on: string | null;
  place: string | null;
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
  until?: number;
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

/** O que dá para anotar fora do calendário, com um toque. */
export const QUICK = [
  { base: "gripe", name: "Gripe" },
  { base: "covid", name: "Covid-19" },
  { base: "dt", name: "dT (tétano e difteria)" },
  { base: null, name: "Febre amarela" },
] as const;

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
  /** Ainda vai chegar a idade. */
  | "proxima"
  /** Era para antes e a rotina não aplica mais: conferir a caderneta. */
  | "antes";

export type Item = Dose & { state: State; due: string; row?: VaccineRow };
export type Group = { at: number; title: string; items: Item[] };
export type RepeatItem = Repeat & {
  due: string | null;
  state: "falta" | "proxima" | "nao";
  last: string | null;
  noRow?: VaccineRow;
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
  if (d.until !== undefined && age >= d.until) return "antes";
  return row ? "nao" : "falta";
}

/** Caderneta de uma pessoa: doses por idade + as que se repetem. */
export function schedule(birth: string, rows: VaccineRow[], today: string) {
  const age = ageMonths(birth, today);
  const byCode = new Map(rows.filter((r) => r.code).map((r) => [r.code as string, r]));
  const groups: Group[] = [];
  for (const d of age < 20 * Y ? CHILD : ADULT) {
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
  for (const r of REPEATS) {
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
    repeats.push({
      ...r,
      last,
      due,
      state: due > today ? "proxima" : noRow ? "nao" : "falta",
      ...(noRow ? { noRow } : {}),
    });
  }
  return { age, groups, repeats };
}

export const isPending = (s: State | RepeatItem["state"]) => s === "falta" || s === "nao";

/** Separa os grupos: o que resolver, o que vem, o de antes e o que já está completo. */
export function split(groups: Group[]) {
  const has = (g: Group, ...s: State[]) => g.items.some((i) => s.includes(i.state));
  const todo = groups.filter((g) => has(g, "falta", "nao"));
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
