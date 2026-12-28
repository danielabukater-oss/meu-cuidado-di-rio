import { describe, expect, it } from "vitest";
import { PERSON_TABLES } from "@/lib/person";
import {
  ALL_FROM,
  ALL_TO,
  REC_KINDS,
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
  it("toda parte que guarda dados pode ser apagada aqui", () => {
    const tables = REC_KINDS.map((k) => k.table);
    for (const t of [...PERSON_TABLES, "dose_logs", "doctors", "emergency_contacts"])
      expect(tables).toContain(t);
  });
  it("vacinas: tomada, marcada e sem data", () => {
    const cfg = recOf("vacinas");
    const rows = [
      { id: "1", name: "Gripe", status: "tomou", taken_on: "2026-12-05" },
      { id: "2", name: "BCG", dose: "Dose única", status: "tomou", taken_on: null },
      { id: "3", name: "Dengue", status: "marcada", taken_on: null, due_on: "2027-01-05" },
      { id: "4", name: "gripe ", status: "tomou", taken_on: "2026-12-05" },
    ];
    const ids = (f: string, t: string) =>
      inPeriodRec(cfg, rows, f, t)
        .map((r) => r.id)
        .sort();
    expect(ids("2026-12-01", "2026-12-10")).toEqual(["1", "2", "4"]);
    expect(ids(ALL_FROM, ALL_TO)).toEqual(["1", "2", "3", "4"]);
    expect(duplicateIds("vacinas", rows)).toEqual(["4"]);
    expect(text("vacinas", rows[1]!, () => "")).toBe("BCG, dose única — tomou");
    expect(periodFilters(cfg, "2026-12-01", "2026-12-10")).toEqual([]);
  });
  it("cadastros não olham o período", () => {
    const med = { id: "m", name: "Losartana", dosage: "50 mg", times: ["08:00"] };
    expect(inPeriodRec(recOf("remedios"), [med], "2026-12-01", "2026-12-01")).toEqual([med]);
    expect(
      duplicateIds("remedios", [med, { ...med, id: "n" }, { ...med, id: "o", times: [] }]),
    ).toEqual(["n"]);
    expect(text("remedios", med, () => "")).toBe("Losartana 50 mg");
  });
});
