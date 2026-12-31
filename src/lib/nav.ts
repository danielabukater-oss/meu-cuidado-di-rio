// Navegação simples em 2 níveis.
// Nível 1: barra fixa embaixo (Remédios, Como estou, Consultas, Vacinas, Exercício, Relatórios).
// Nível 2: até 3 abas logo abaixo do título da parte aberta. Só 1 item de cada nível ativo.
// A Rede de Apoio fica dentro do Perfil.
// Funções puras (testadas em src/test/nav.test.ts).

import type { ModId } from "./visible-mods";
import { reportModsFor } from "./visible-mods";

export type L1Key = "remedios" | "como" | "consultas" | "atividades" | "relatorios" | "vacinas";

export type NavTarget = { to: string; search?: Record<string, string | number> };

export type L2Item = {
  key: string;
  label: string;
  target: NavTarget;
  /** Parte que precisa estar visível para a pessoa (Relatórios). */
  needs?: ModId;
  /** Itens da busca atual que continuam ao trocar de aba (ex.: o período dos relatórios). */
  keep?: readonly string[];
  /** Cor própria da aba (Relatórios usa a cor de cada parte). */
  mod?: string;
};

export type L1Item = {
  key: L1Key;
  label: string;
  /** Classe de cor (mod-*), a mesma de sempre. */
  mod: string;
  /** Parte do app que liga/desliga este item (Perfil → App e conta). */
  part: ModId | "relatorios";
  /** Fica na barra de baixo? */
  bar: boolean;
  sub: L2Item[];
};

export const NAV: L1Item[] = [
  {
    key: "remedios",
    bar: true,
    label: "Remédios",
    mod: "remedios",
    part: "remedios",
    sub: [
      {
        key: "agenda",
        label: "Agenda e registro",
        target: { to: "/remedios", search: { v: "agenda" } },
      },
      {
        key: "lista",
        label: "Cadastro remédio",
        target: { to: "/remedios", search: { v: "lista" } },
      },
      {
        key: "historico",
        label: "Histórico",
        target: { to: "/remedios", search: { v: "historico" } },
      },
    ],
  },
  {
    key: "como",
    bar: true,
    label: "Como estou",
    mod: "como",
    part: "como",
    sub: [
      {
        key: "registrar",
        label: "Registrar medições",
        target: { to: "/como-estou", search: { v: "medir" } },
      },
      {
        key: "sintomas",
        label: "Registrar sintomas",
        target: { to: "/como-estou", search: { v: "sentir" } },
      },
      {
        key: "evolucao",
        label: "Evolução",
        target: { to: "/como-estou", search: { v: "historico" } },
      },
    ],
  },
  {
    key: "consultas",
    bar: true,
    label: "Consultas",
    mod: "consultas",
    part: "consultas",
    sub: [
      {
        key: "proximas",
        label: "Agenda consulta",
        target: { to: "/consultas", search: { tab: "proximas" } },
      },
      {
        key: "medicos",
        label: "Cadastro médico",
        target: { to: "/consultas", search: { v: "medico" } },
      },
      {
        key: "historico",
        label: "Histórico",
        target: { to: "/consultas", search: { tab: "historico" } },
      },
    ],
  },
  {
    key: "vacinas",
    bar: true,
    label: "Vacinas",
    mod: "vacinas",
    part: "vacinas",
    sub: [
      {
        key: "agenda",
        label: "Agenda vacina",
        target: { to: "/vacinas", search: { v: "agendar" } },
      },
      {
        key: "caderneta",
        label: "Caderneta e registro",
        target: { to: "/vacinas", search: { v: "caderneta" } },
      },
      {
        key: "historico",
        label: "Histórico",
        target: { to: "/vacinas", search: { v: "historico" } },
      },
    ],
  },
  {
    key: "atividades",
    bar: true,
    label: "Exercício",
    mod: "atividades",
    part: "atividades",
    sub: [
      {
        key: "proximos",
        label: "Próximos",
        target: { to: "/atividades", search: { v: "proximos" } },
      },
      {
        key: "registrar",
        label: "Registrar",
        target: { to: "/atividades", search: { v: "registrar" } },
      },
      {
        key: "historico",
        label: "Histórico",
        target: { to: "/atividades", search: { v: "historico" } },
      },
    ],
  },
  {
    key: "relatorios",
    bar: true,
    label: "Relatórios",
    mod: "neutro",
    part: "relatorios",
    // Nível 2 = tipo de relatório; Nível 3 = período (ver REPORT_PERIODS).
    sub: (
      [
        ["remedios", "Remédios"],
        ["como", "Como estou"],
        ["consultas", "Consultas"],
        ["vacinas", "Vacinas"],
        ["atividades", "Exercício"],
      ] as const
    ).map(([k, label]) => ({
      key: k,
      label,
      target: { to: "/relatorios", search: { p: k } },
      needs: k,
      mod: k,
      keep: ["d"],
    })),
  },
];

export const navItem = (k: L1Key): L1Item => NAV.find((n) => n.key === k) as L1Item;

/** Itens da barra de baixo que a pessoa vê (Perfil → App e conta → Partes que aparecem). */
export function l1For(visible: ModId[]): L1Item[] {
  return NAV.filter(
    (n) =>
      n.bar &&
      (n.part === "relatorios" ? reportModsFor(visible).length > 0 : visible.includes(n.part)),
  );
}

/** Subitens do Nível 2 que a pessoa vê (sempre na mesma ordem). */
export function l2For(item: L1Item, visible: ModId[]): L2Item[] {
  return item.sub.filter((s) => !s.needs || visible.includes(s.needs));
}

/** Primeiro destino de um item do Nível 1 (para a tela inicial e para a barra). */
export function l1Target(item: L1Item, visible: ModId[]): NavTarget {
  return (l2For(item, visible)[0] ?? (item.sub[0] as L2Item)).target;
}

export type ActiveNav = { l1: L1Key; l2: string } | null;

const s = (v: unknown) => (typeof v === "string" ? v : undefined);

/** Qual item (Nível 1) e subitem (Nível 2) ficam ativos para a tela aberta. */
export function resolveNav(pathname: string, search: Record<string, unknown> = {}): ActiveNav {
  const p = pathname.replace(/\/+$/, "") || "/";
  const v = s(search["v"]);
  switch (p) {
    case "/remedios":
      return {
        l1: "remedios",
        l2: v === "lista" || v === "novo" ? "lista" : v === "historico" ? "historico" : "agenda",
      };
    case "/como-estou":
      return {
        l1: "como",
        l2: v === "medir" ? "registrar" : v === "historico" ? "evolucao" : "sintomas",
      };
    case "/consultas": {
      if (v === "medico") return { l1: "consultas", l2: "medicos" };
      if (v === "nova") return { l1: "consultas", l2: "proximas" };
      const tab = s(search["tab"]);
      const past =
        tab === "historico" ||
        tab === "medicos" ||
        tab === "registrar" ||
        v === "registrar" ||
        v === "anotar" ||
        v === "resumo";
      return { l1: "consultas", l2: past ? "historico" : "proximas" };
    }
    case "/atividades":
      return {
        l1: "atividades",
        l2:
          v === "registrar" || v === "fiz"
            ? "registrar"
            : v === "historico"
              ? "historico"
              : "proximos",
      };
    case "/relatorios":
      return { l1: "relatorios", l2: reportType(search) };
    case "/vacinas":
      return {
        l1: "vacinas",
        l2: v === "historico" ? "historico" : !v || v === "agendar" ? "agenda" : "caderneta",
      };
    default:
      return null;
  }
}

export type ReportType = "remedios" | "como" | "consultas" | "vacinas" | "atividades";
const REPORT_TYPES: ReportType[] = ["remedios", "como", "consultas", "vacinas", "atividades"];

/** Tipo de relatório pedido (links antigos: Adesão = Remédios, Semanal = Como estou). */
export function reportType(search: Record<string, unknown>): ReportType {
  const p = s(search["p"]);
  if (REPORT_TYPES.includes(p as ReportType)) return p as ReportType;
  const v = s(search["v"]);
  if (v === "semanal") return "como";
  return "remedios";
}

/** Nível 3 dos Relatórios: período. 0 = outro período (escolher as datas). */
export const REPORT_PERIODS = [
  { d: 7, label: "7 dias" },
  { d: 15, label: "15 dias" },
  { d: 30, label: "30 dias" },
  { d: 90, label: "90 dias" },
  { d: 0, label: "Escolher datas" },
] as const;

/** Período pedido (padrão 30 dias). */
export function reportPeriod(search: Record<string, unknown>): 7 | 15 | 30 | 90 | 0 {
  const d = search["d"];
  return d === 7 || d === 15 || d === 90 || d === 0 ? d : 30;
}
