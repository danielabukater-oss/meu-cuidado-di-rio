import { describe, it, expect } from "vitest";
import { healthStatus, isNativeApp, KINDS, HEALTH_KINDS } from "@/lib/native-health";
import { VITAL_NAMES } from "@/lib/health-history";

describe("saúde do celular", () => {
  it("no navegador fica indisponível", async () => {
    expect(isNativeApp()).toBe(false);
    expect(await healthStatus()).toEqual({ available: false, platform: "web", reason: "web" });
  });
  it("todo indicador tem nome nas telas", () => {
    for (const k of KINDS) expect(HEALTH_KINDS[k].label).toBe(VITAL_NAMES[k]);
  });
});
