// Navegação em 2 níveis.
// Nível 1: barra rolável no topo (Remédios, Como estou, Consultas, Exercício, Relatórios,
// Exames, Rotina, Rede de Apoio). Nível 2: 3 abas logo abaixo do título, conforme o Nível 1.
// Só 1 item de cada nível fica ativo por vez. Funções puras (testadas em src/test/nav.test.ts).

import type { ModId } from "./visible-mods";
import { reportModsFor } from "./visible-mods";

export type L1Key =
  "remedios" | "como" | "consultas" | "atividades" | "relatorios" | "exames" | "rotina" | "rede";

export type NavTarget = { to: string; search?: Record<string, string | number> };

export type L2Item = {
  key: string;
  label: string;
  target: NavTarget;
  /** Parte que precisa estar visível para a pessoa (Relatórios). */
  needs?: ModId;
};

export type L1Item = {
  key: L1Key;
  label: string;
  /** Classe de cor (mod-*), a mesma de sempre. */
  mod: string;
  /** Parte do app que liga/desliga este item (Perfil → App e conta). */
  part: ModId | "relatorios";
  sub: [L2Item, L2Item, L2Item];
};

const soon = (t: string): NavTarget => ({ to: "/em-breve", search: { t } });

export const NAV: L1Item[] = [
  {
    key: "remedios",
    label: "Remédios",
    mod: "remedios",
    part: "remedios",
    sub: [
      { key: "agenda", label: "Agenda", target: { to: "/remedios", search: { v: "agenda" } } },
      { key: "lista", label: "Meus remédios", target: { to: "/remedios", search: { v: "lista" } } },
      {
        key: "historico",
        label: "Histórico",
        target: { to: "/remedios", search: { v: "historico" } },
      },
    ],
  },
  {
    key: "como",
    label: "Como estou",
    mod: "como",
    part: "como",
    sub: [
      {
        key: "registrar",
        label: "Registrar",
        target: { to: "/como-estou", search: { v: "medir" } },
      },
      {
        key: "sintomas",
        label: "Sintomas",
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
    label: "Consultas",
    mod: "consultas",
    part: "consultas",
    sub: [
      {
        key: "proximas",
        label: "Próximas",
        target: { to: "/consultas", search: { tab: "proximas" } },
      },
      { key: "agendar", label: "Agendar", target: { to: "/consultas", search: { v: "nova" } } },
      {
        key: "historico",
        label: "Histórico",
        target: { to: "/consultas", search: { tab: "historico" } },
      },
    ],
  },
  {
    key: "atividades",
    label: "Exercício",
    mod: "atividades",
    part: "atividades",
    sub: [
      { key: "meta", label: "Meta", target: { to: "/atividades", search: { v: "proximos" } } },
      {
        key: "registrar",
        label: "Registrar",
        target: { to: "/atividades", search: { v: "marcar" } },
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
    label: "Relatórios",
    mod: "neutro",
    part: "relatorios",
    sub: [
      {
        key: "semanal",
        label: "Semanal",
        target: { to: "/relatorios", search: { v: "semanal" } },
        needs: "como",
      },
      {
        key: "adesao",
        label: "Adesão",
        target: { to: "/relatorios", search: { v: "adesao" } },
        needs: "remedios",
      },
      {
        key: "exportar",
        label: "Exportar",
        target: { to: "/relatorios", search: { v: "exportar" } },
      },
    ],
  },
  {
    key: "exames",
    label: "Exames",
    mod: "exames",
    part: "exames",
    sub: [
      { key: "agendados", label: "Agendados", target: soon("Exames agendados") },
      { key: "resultados", label: "Resultados", target: { to: "/exames" } },
      { key: "pedidos", label: "Pedidos", target: soon("Pedidos de exame") },
    ],
  },
  {
    key: "rotina",
    label: "Rotina",
    mod: "rotina",
    part: "rotina",
    sub: [
      { key: "agua", label: "Água", target: soon("Água") },
      { key: "sono", label: "Sono", target: soon("Sono") },
      { key: "lembretes", label: "Lembretes", target: soon("Lembretes") },
    ],
  },
  {
    key: "rede",
    label: "Rede de Apoio",
    mod: "familia",
    part: "familia",
    sub: [
      { key: "familia", label: "Família", target: { to: "/familia", search: { v: "familia" } } },
      { key: "medicos", label: "Médicos", target: { to: "/familia", search: { v: "medicos" } } },
      {
        key: "emergencia",
        label: "Emergência",
        target: { to: "/familia", search: { v: "emergencia" } },
      },
    ],
  },
];

export const navItem = (k: L1Key): L1Item => NAV.find((n) => n.key === k) as L1Item;

/** Itens do Nível 1 que a pessoa vê (Perfil → App e conta → Partes que aparecem). */
export function l1For(visible: ModId[]): L1Item[] {
  return NAV.filter((n) =>
    n.part === "relatorios" ? reportModsFor(visible).length > 0 : visible.includes(n.part),
  );
}

/** Subitens do Nível 2 que a pessoa vê (sempre na mesma ordem). */
export function l2For(item: L1Item, visible: ModId[]): L2Item[] {
  return item.sub.filter((s) => !s.needs || visible.includes(s.needs));
}

/** Primeiro destino de um item do Nível 1 (para a tela inicial e para a barra). */
export function l1Target(item: L1Item, visible: ModId[]): NavTarget {
  return (l2For(item, visible)[0] ?? item.sub[0]).target;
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
      if (v === "nova") return { l1: "consultas", l2: "agendar" };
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
          v === "marcar" || v === "registrar"
            ? "registrar"
            : v === "historico"
              ? "historico"
              : "meta",
      };
    case "/relatorios": {
      const pp = s(search["p"]);
      const l2 =
        v === "semanal" || v === "adesao" || v === "exportar"
          ? v
          : pp === "remedios"
            ? "adesao"
            : pp === "como" || pp === "consultas" || pp === "atividades"
              ? "semanal"
              : "semanal";
      return { l1: "relatorios", l2 };
    }
    case "/exames":
      return { l1: "exames", l2: "resultados" };
    case "/familia":
      return { l1: "rede", l2: v === "medicos" || v === "emergencia" ? v : "familia" };
    case "/em-breve": {
      const t = s(search["t"]);
      for (const n of NAV)
        for (const x of n.sub)
          if (x.target.to === "/em-breve" && x.target.search?.["t"] === t)
            return { l1: n.key, l2: x.key };
      return null;
    }
    default:
      return null;
  }
}

/** Título do subitem ativo (para telas "em breve"). */
export function l2Label(a: ActiveNav): string | undefined {
  if (!a) return undefined;
  return navItem(a.l1).sub.find((x) => x.key === a.l2)?.label;
}
