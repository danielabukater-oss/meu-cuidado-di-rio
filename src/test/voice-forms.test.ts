import { describe, expect, it } from "vitest";
import { parseDate, parsePhone, routeVoice } from "@/lib/voice-tools";

// Quinta-feira, 10 de dezembro de 2026.
const NOW = new Date(2026, 11, 10, 9, 0);

describe("assistente: celular falado", () => {
  it("aceita dígitos com espaço, traço e parênteses", () => {
    expect(parsePhone("15 99999 8888")).toBe("15999998888");
    expect(parsePhone("(15) 99999-8888")).toBe("15999998888");
    expect(parsePhone("+55 11 3333 4444")).toBe("1133334444");
  });
  it("aceita número falado por extenso", () => {
    expect(parsePhone("um cinco nove nove nove nove nove oito oito oito oito")).toBe("15999998888");
  });
  it("recusa número curto demais", () => {
    expect(parsePhone("99999")).toBeUndefined();
  });
});

describe("assistente: dia falado", () => {
  it("hoje, amanhã e depois de amanhã", () => {
    expect(parseDate("hoje", NOW)).toBe("2026-12-10");
    expect(parseDate("amanhã", NOW)).toBe("2026-12-11");
    expect(parseDate("depois de amanhã", NOW)).toBe("2026-12-12");
  });
  it("dia da semana: sempre o próximo", () => {
    expect(parseDate("segunda-feira", NOW)).toBe("2026-12-14");
    expect(parseDate("quinta", NOW)).toBe("2026-12-17");
  });
  it("dia e mês", () => {
    expect(parseDate("15 de março", NOW)).toBe("2027-03-15");
    expect(parseDate("dia vinte e dois de dezembro", NOW)).toBe("2026-12-22");
    expect(parseDate("20/12", NOW)).toBe("2026-12-20");
  });
  it("só o dia: este mês ou o próximo", () => {
    expect(parseDate("dia 15", NOW)).toBe("2026-12-15");
    expect(parseDate("dia 5", NOW)).toBe("2027-01-05");
  });
  it("não entende → undefined", () => {
    expect(parseDate("não sei", NOW)).toBeUndefined();
    expect(parseDate("31 de abril", NOW)).toBeUndefined();
  });
});

describe("pedido por voz abre o assistente certo", () => {
  it("consulta, família e atividade", () => {
    expect(routeVoice("estou com coriza")?.search).toEqual({ v: "sentir", voz: 1 });
    expect(routeVoice("minha garganta está ruim")?.search).toEqual({ v: "sentir", voz: 1 });
    expect(routeVoice("quero marcar uma consulta")?.search).toEqual({ v: "nova", voz: 1 });
    expect(routeVoice("cadastrar um contato da família")).toMatchObject({
      to: "/familia",
      search: { voz: 1 },
    });
    expect(routeVoice("marcar uma caminhada")).toMatchObject({
      to: "/atividades",
      search: { voz: 1 },
    });
    expect(routeVoice("abrir minhas consultas")?.search).toBeUndefined();
  });
});
