import { describe, it, expect } from "vitest";
import { fromSample, mergeReadings, healthStatus, isNativeApp } from "@/lib/native-health";

describe("saúde do celular", () => {
  it("no navegador fica indisponível", async () => {
    expect(isNativeApp()).toBe(false);
    expect(await healthStatus()).toEqual({ available: false, platform: "web", reason: "web" });
  });
  it("converte pressão e glicemia", () => {
    const p = fromSample(
      "pressao",
      {
        dataType: "bloodPressure",
        value: 0,
        unit: "mmHg",
        startDate: "2026-12-09T10:00:00Z",
        endDate: "2026-12-09T10:00:00Z",
        systolic: 130,
        diastolic: 85,
        platformId: "x1",
      },
      "health_connect",
    );
    expect(p).toEqual({
      tipo: "pressao",
      valor: 130,
      valor2: 85,
      unidade: "mmHg",
      medido_em: "2026-12-09T10:00:00Z",
      origem: "health_connect",
      id_externo: "x1",
    });
    const g = fromSample(
      "glicemia",
      { dataType: "bloodGlucose", value: 98.46, unit: "mg/dL", startDate: "a", endDate: "a" },
      "apple_health",
    );
    expect(g.valor).toBe(98.5);
  });
  it("não duplica medições", () => {
    const a = {
      tipo: "peso" as const,
      valor: 70,
      unidade: "kg",
      medido_em: "t1",
      origem: "manual" as const,
    };
    const b = { ...a, origem: "health_connect" as const, id_externo: "z" };
    expect(mergeReadings([a], [a, b])).toHaveLength(2);
  });
});
