import { describe, expect, it } from "vitest";
import {
  parseChoice,
  parseCommand,
  parseMulti,
  parseNumber,
  parseTimes,
  parseYesNo,
  routeVoice,
} from "@/lib/voice-tools";

const SINTOMAS = [
  { value: "Dor de estômago", label: "Dor de estômago", aliases: ["dor no estomago"] },
  { value: "Dor de barriga", label: "Dor de barriga", aliases: ["dor na barriga"] },
  { value: "Dor lombar", label: "Dor lombar", aliases: ["dor na lombar"] },
  { value: "Dor nas costas", label: "Dor nas costas", aliases: ["costas"] },
  { value: "Dor de cabeça", label: "Dor de cabeça", aliases: ["cabeca"] },
  { value: "Tontura", label: "Tontura", aliases: ["tonto", "tonta"] },
];

describe("assistente guiado: entender a fala", () => {
  it("vários sintomas na mesma frase, na ordem falada", () => {
    expect(
      parseMulti("estou com dor nas costas, dor de cabeça e um pouco tonta", SINTOMAS),
    ).toEqual(["Dor nas costas", "Dor de cabeça", "Tontura"]);
    expect(parseMulti("dor no estômago e dor na lombar", SINTOMAS)).toEqual([
      "Dor de estômago",
      "Dor lombar",
    ]);
  });
  it("não confunde 'dor nas costas' com o apelido 'costas' duas vezes", () => {
    expect(parseMulti("dor nas costas", SINTOMAS)).toEqual(["Dor nas costas"]);
  });
  it("escolha única", () => {
    expect(
      parseChoice("só quando precisar", [
        { value: "continuous", label: "uso contínuo", aliases: ["todo dia", "sempre"] },
        {
          value: "as_needed",
          label: "só quando precisar",
          aliases: ["quando precisar", "se precisar"],
        },
      ]),
    ).toBe("as_needed");
  });
  it("números falados", () => {
    expect(parseNumber("50 miligramas")).toBe(50);
    expect(parseNumber("dois")).toBe(2);
    expect(parseNumber("um e meio")).toBe(1.5);
    expect(parseNumber("meio comprimido")).toBe(0.5);
    expect(parseNumber("vinte e cinco")).toBe(25);
    expect(parseNumber("7,5")).toBe(7.5);
    expect(parseNumber("nada")).toBeUndefined();
  });
  it("vários horários", () => {
    expect(parseTimes("às 8 e às 20")).toEqual(["08:00", "20:00"]);
    expect(parseTimes("oito da manhã e oito da noite")).toEqual(["08:00", "20:00"]);
    expect(parseTimes("8h, 14h e 22h")).toEqual(["08:00", "14:00", "22:00"]);
    expect(parseTimes("às 7 e meia")).toEqual(["07:30"]);
    expect(parseTimes("meio-dia")).toEqual(["12:00"]);
  });
  it("sim, não e comandos", () => {
    expect(parseYesNo("sim, está certo")).toBe(true);
    expect(parseYesNo("não")).toBe(false);
    expect(parseYesNo("banana")).toBeUndefined();
    expect(parseCommand("voltar")).toBe("voltar");
    expect(parseCommand("repete por favor")).toBe("repetir");
    expect(parseCommand("pular")).toBe("pular");
    expect(parseCommand("cancelar")).toBe("cancelar");
    expect(parseCommand("pronto, só isso")).toBe("pronto");
    expect(parseCommand("dor de cabeça")).toBeUndefined();
  });
});

describe("pedido por voz em qualquer tela", () => {
  it("abre a função certa", () => {
    expect(routeVoice("quero cadastrar um remédio novo")?.search).toEqual({ v: "novo", voz: 1 });
    expect(routeVoice("já tomei o remédio")?.to).toBe("/remedios");
    expect(routeVoice("estou com dor nas costas")?.search).toEqual({ v: "sentir", voz: 1 });
    expect(routeVoice("medir a pressão")?.search).toEqual({ v: "medir", voz: 1 });
    expect(routeVoice("marcar consulta com o médico")?.to).toBe("/consultas");
    expect(routeVoice("socorro")?.to).toBe("/sos");
    expect(routeVoice("caminhada amanhã")?.to).toBe("/atividades");
    expect(routeVoice("abacaxi")).toBeUndefined();
  });
});
