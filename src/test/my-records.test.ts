import { describe, expect, it } from "vitest";
import {
  describe as text,
  duplicateIds,
  inPeriodRec,
  periodFilters,
  recOf,
} from "@/lib/my-records";

describe("Meus registros", () => {
  it("acha os repetidos e deixa o primeiro", () => {
    const rows = [
      {
        id: "a",
        tipo: "pressao",
        valor: 130,
        valor2: 85,
        medido_em: "2026-12-10T12:00:00.000Z",
        created_at: "1",
      },
      {
        id: "b",
        tipo: "pressao",
        valor: 130,
        valor2: 85,
        medido_em: "2026-12-10T12:00:20.000Z",
        created_at: "2",
      },
      {
        id: "c",
        tipo: "pressao",
        valor: 120,
        valor2: 80,
        medido_em: "2026-12-10T12:00:00.000Z",
        created_at: "3",
      },
    ];
    expect(duplicateIds("medicoes", rows)).toEqual(["b"]);
    const sym = [
      {
        id: "x",
        symptom: "Tontura",
        body_region: null,
        intensity: 6,
        logged_at: "2026-12-10T10:00:00Z",
      },
      {
        id: "y",
        symptom: "Tontura",
        body_region: null,
        intensity: 6,
        logged_at: "2026-12-10T10:00:00Z",
      },
    ];
    expect(duplicateIds("sintomas", sym)).toEqual(["y"]);
  });
  it("descreve cada tipo e filtra o período", () => {
    const n = () => "Losartana";
    expect(text("medicoes", { id: "1", tipo: "peso", valor: 78, unidade: "kg" }, n)).toBe(
      "Peso 78 kg",
    );
    expect(
      text("sintomas", { id: "1", symptom: "Tontura", body_region: "Cabeça", intensity: 6 }, n),
    ).toBe("Tontura (Cabeça) — 3/5");
    expect(text("doses", { id: "1", medication_id: "m", status: "taken" }, n)).toBe(
      "Losartana — tomou",
    );
    const cfg = recOf("doses");
    expect(periodFilters(cfg, "2026-12-01", "2026-12-10").map((f) => f.val)).toEqual([
      "2026-12-01T00:00",
      "2026-12-10T23:59",
    ]);
    const rows = [
      { id: "1", scheduled_for: "2026-11-30T08:00" },
      { id: "2", scheduled_for: "2026-12-05T08:00" },
      { id: "3", scheduled_for: "2026-12-09T20:00" },
    ];
    expect(inPeriodRec(cfg, rows, "2026-12-01", "2026-12-10").map((r) => r.id)).toEqual(["3", "2"]);
  });
});
