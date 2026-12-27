import { describe, expect, it } from "vitest";
import {
  ALL_MODS,
  navModsFor,
  normalizeMods,
  parseVisibleMap,
  pathAllowed,
  pruneVisibleMap,
  readSavedMap,
  reportModsFor,
  setVisibleFor,
  toSaved,
  visibleFor,
} from "@/lib/visible-mods";
import { cleanPhone } from "@/lib/profile";
import { isNetworkError, storedSessionExists } from "@/lib/auth-session";

describe("partes que aparecem por pessoa", () => {
  it("sem escolha, a pessoa vê tudo", () => {
    expect(visibleFor({}, null)).toEqual(ALL_MODS);
    expect(visibleFor({}, "p1")).toEqual(ALL_MODS);
  });

  it("só Como estou: início, barra de baixo e relatórios só com Como estou", () => {
    const map = setVisibleFor({}, "p1", ["como"]);
    const v = visibleFor(map, "p1");
    expect(v).toEqual(["como"]);
    expect(navModsFor(v)).toEqual(["como", "relatorios"]);
    expect(reportModsFor(v)).toEqual(["como"]);
    // as outras pessoas continuam vendo tudo
    expect(visibleFor(map, null)).toEqual(ALL_MODS);
  });

  it("Como estou e remédios: duas partes, na ordem do app", () => {
    const v = visibleFor(setVisibleFor({}, null, ["como", "remedios"]), null);
    expect(v).toEqual(["remedios", "como"]);
    expect(navModsFor(v)).toEqual(["remedios", "como", "relatorios"]);
    expect(reportModsFor(v)).toEqual(["remedios", "como"]);
  });

  it("parte sem relatório (exames) não mostra Relatórios", () => {
    const v = visibleFor(setVisibleFor({}, null, ["exames"]), null);
    expect(navModsFor(v)).toEqual([]);
    expect(pathAllowed("/relatorios", v)).toBe(false);
  });

  it("escolha antiga ganha Vacinas ligada; depois de salvar, vale o que a pessoa escolheu", () => {
    expect(readSavedMap({ p1: ["como", "familia"] })).toEqual({ p1: ["como", "vacinas"] });
    expect(readSavedMap(toSaved({ p1: ["como"] }))).toEqual({ p1: ["como"] });
    expect(readSavedMap(null)).toEqual({});
    expect(pathAllowed("/vacinas", ["como"])).toBe(false);
  });

  it("escolher todas volta ao padrão e lista vazia vira todas", () => {
    const map = setVisibleFor({ titular: ["como"] }, null, [...ALL_MODS]);
    expect(map).toEqual({});
    expect(normalizeMods([])).toEqual(ALL_MODS);
  });

  it("rotas escondidas ficam bloqueadas; rotas comuns sempre abrem", () => {
    const v = ["como"] as const;
    expect(pathAllowed("/como-estou", [...v])).toBe(true);
    expect(pathAllowed("/remedios", [...v])).toBe(false);
    expect(pathAllowed("/relatorios", [...v])).toBe(true);
    expect(pathAllowed("/app", [...v])).toBe(true);
    expect(pathAllowed("/configuracoes", [...v])).toBe(true);
    expect(pathAllowed("/sos", [...v])).toBe(true);
  });

  it("lê dados guardados com lixo e tira pessoas apagadas", () => {
    const map = parseVisibleMap({ titular: ["como", "xyz"], p1: "x", p2: [], p3: ["remedios"] });
    expect(map).toEqual({ titular: ["como"], p3: ["remedios"] });
    expect(pruneVisibleMap(map, [])).toEqual({ titular: ["como"] });
    expect(parseVisibleMap(null)).toEqual({});
  });
});

describe("cadastro inicial: celular", () => {
  it("aceita com +55, com 0 e com espaços", () => {
    expect(cleanPhone("+55 (11) 98765-4321")).toBe("11987654321");
    expect(cleanPhone("011 98765-4321")).toBe("11987654321");
    expect(cleanPhone("15 3222-1111")).toBe("1532221111");
  });
});

describe("login que não cai", () => {
  it("reconhece a sessão guardada", () => {
    const store = (entries: Record<string, string>) => {
      const keys = Object.keys(entries);
      return {
        length: keys.length,
        key: (i: number) => keys[i] ?? null,
        getItem: (k: string) => entries[k] ?? null,
      };
    };
    expect(storedSessionExists(store({ "sb-abc-auth-token": "{}" }))).toBe(true);
    expect(storedSessionExists(store({ outra: "1" }))).toBe(false);
    expect(storedSessionExists(null)).toBe(false);
  });

  it("erro de rede não tira do app; senha inválida tira", () => {
    expect(isNetworkError({ name: "AuthRetryableFetchError", message: "x" })).toBe(true);
    expect(isNetworkError({ message: "Failed to fetch" })).toBe(true);
    expect(
      isNetworkError({ name: "AuthApiError", status: 400, message: "Invalid Refresh Token" }),
    ).toBe(false);
    expect(isNetworkError(null)).toBe(false);
  });
});
