import { beforeEach, describe, expect, it } from "vitest";
import { patchLink, readLink } from "@/lib/health-link";
import { applyChoice, parseChoice } from "@/lib/phone-choice";

const lia = { account: "eu", person: "lia", name: "Lia", at: "2026-12-27T15:00:00.000Z" };

describe("de quem é este celular (guardado na conta)", () => {
  beforeEach(() => localStorage.clear());
  it("escolha feita no navegador chega ao app antes de conectar, sem cortar os 30 dias", () => {
    expect(applyChoice(lia, "eu")).toBe(true);
    expect(readLink().target).toEqual({ account: "eu", person: "lia", name: "Lia" });
  });
  it("app já ligado ao titular: passa para a Lia só daquele dia em diante", () => {
    patchLink({ on: true, owner: "eu" });
    expect(applyChoice(lia, "eu")).toBe(true);
    expect(readLink().target?.person).toBe("lia");
    expect(new Date(readLink().target!.since!).getHours()).toBe(0);
  });
  it("escolha antiga não desfaz a nova", () => {
    applyChoice(lia, "eu");
    expect(applyChoice({ ...lia, person: null, at: "2026-12-26T00:00:00.000Z" }, "eu")).toBe(false);
    expect(readLink().target?.person).toBe("lia");
  });
  it("dado estranho na conta é ignorado", () => {
    expect(parseChoice({ person: 1 })).toBeNull();
    expect(parseChoice(null)).toBeNull();
  });
});
