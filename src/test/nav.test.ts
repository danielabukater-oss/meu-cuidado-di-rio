import { describe, expect, it } from "vitest";
import { NAV, l1For, l2For, navItem, reportPeriod, resolveNav } from "@/lib/nav";
import { ALL_MODS } from "@/lib/visible-mods";

describe("navegação em 2 níveis", () => {
  it("barra de baixo com 5 partes, sem Relatórios, e até 3 abas em cada uma (só o que já funciona)", () => {
    expect(l1For([...ALL_MODS]).map((n) => n.label)).toEqual([
      "Remédios",
      "Como estou",
      "Consultas",
      "Vacinas",
      "Exercício",
    ]);
    const subs = Object.fromEntries(NAV.map((n) => [n.label, n.sub.map((x) => x.label)]));
    expect(subs).toEqual({
      Remédios: ["Agenda e registro", "Cadastro remédio", "Histórico"],
      "Como estou": ["Registrar medições", "Registrar sintomas", "Evolução"],
      Consultas: ["Agenda consulta", "Cadastro médico", "Histórico"],
      Exercício: ["Próximos", "Registrar", "Histórico"],
      Compartilhar: ["Remédios", "Como estou", "Consultas", "Vacinas", "Exercício"],
      Vacinas: ["Agenda vacina", "Caderneta e registro", "Histórico"],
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
    expect(resolveNav("/atividades", {})).toEqual({ l1: "atividades", l2: "proximos" });
    expect(resolveNav("/relatorios", { v: "adesao" })).toEqual({
      l1: "relatorios",
      l2: "remedios",
    });
    expect(resolveNav("/relatorios", { v: "semanal" })).toEqual({ l1: "relatorios", l2: "como" });
    expect(resolveNav("/relatorios", {})).toEqual({ l1: "relatorios", l2: "remedios" });
    expect(resolveNav("/vacinas", {})).toEqual({ l1: "vacinas", l2: "agenda" });
    expect(resolveNav("/vacinas", { v: "registrar" })?.l2).toBe("caderneta");
    expect(resolveNav("/familia", { voz: 1 })).toBeNull();
    expect(resolveNav("/configuracoes", {})).toBeNull();
    expect(resolveNav("/app", {})).toBeNull();
    expect(resolveNav("/exames", {})).toBeNull();
  });

  it("respeita as partes escolhidas para a pessoa", () => {
    const so = l1For(["como"]);
    expect(so.map((n) => n.key)).toEqual(["como"]);
    expect(l2For(navItem("relatorios"), ["como"]).map((x) => x.key)).toEqual(["como"]);
  });

  it("relatórios: 7, 15, 30 ou 90 dias; sem pedido, o do Histórico", () => {
    expect(reportPeriod({})).toBeUndefined();
    expect(reportPeriod({ d: 7 })).toBe(7);
    expect(reportPeriod({ d: 15 })).toBe(15);
    expect(reportPeriod({ d: 30 })).toBe(30);
    expect(reportPeriod({ d: 45 })).toBeUndefined();
  });
});
