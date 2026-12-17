import { describe, expect, it } from "vitest";
import { NAV, l1For, l2For, navItem, resolveNav } from "@/lib/nav";
import { ALL_MODS } from "@/lib/visible-mods";

describe("navegação em 2 níveis", () => {
  it("Nível 1 na ordem pedida, cada um com 3 subitens", () => {
    expect(NAV.map((n) => n.label)).toEqual([
      "Remédios",
      "Como estou",
      "Consultas",
      "Exercício",
      "Relatórios",
      "Exames",
      "Rotina",
      "Rede de Apoio",
    ]);
    const subs = Object.fromEntries(NAV.map((n) => [n.label, n.sub.map((x) => x.label)]));
    expect(subs).toEqual({
      Remédios: ["Agenda", "Meus remédios", "Histórico"],
      "Como estou": ["Registrar", "Sintomas", "Evolução"],
      Consultas: ["Próximas", "Agendar", "Histórico"],
      Exercício: ["Meta", "Registrar", "Histórico"],
      Relatórios: ["Semanal", "Adesão", "Exportar"],
      Exames: ["Agendados", "Resultados", "Pedidos"],
      Rotina: ["Água", "Sono", "Lembretes"],
      "Rede de Apoio": ["Família", "Médicos", "Emergência"],
    });
  });

  it("cada subitem leva a uma tela que acende ele mesmo (só 1 ativo por nível)", () => {
    for (const n of NAV)
      for (const x of n.sub)
        expect(resolveNav(x.target.to, x.target.search ?? {})).toEqual({ l1: n.key, l2: x.key });
  });

  it("links antigos e da voz acendem o item certo", () => {
    expect(resolveNav("/remedios", { v: "hoje" })).toEqual({ l1: "remedios", l2: "agenda" });
    expect(resolveNav("/remedios", {})).toEqual({ l1: "remedios", l2: "agenda" });
    expect(resolveNav("/como-estou", { voz: 1 })).toEqual({ l1: "como", l2: "sintomas" });
    expect(resolveNav("/consultas", { v: "registrar" })).toEqual({
      l1: "consultas",
      l2: "historico",
    });
    expect(resolveNav("/atividades", {})).toEqual({ l1: "atividades", l2: "meta" });
    expect(resolveNav("/relatorios", { p: "remedios" })).toEqual({
      l1: "relatorios",
      l2: "adesao",
    });
    expect(resolveNav("/familia", { voz: 1 })).toEqual({ l1: "rede", l2: "familia" });
    expect(resolveNav("/configuracoes", {})).toBeNull();
    expect(resolveNav("/app", {})).toBeNull();
  });

  it("respeita as partes escolhidas para a pessoa", () => {
    expect(l1For([...ALL_MODS]).length).toBe(8);
    const so = l1For(["como"]);
    expect(so.map((n) => n.key)).toEqual(["como", "relatorios"]);
    expect(l2For(navItem("relatorios"), ["como"]).map((x) => x.key)).toEqual([
      "semanal",
      "exportar",
    ]);
    expect(l1For(["exames"]).map((n) => n.key)).toEqual(["exames"]);
  });
});
