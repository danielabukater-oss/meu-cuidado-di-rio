import { describe, expect, it } from "vitest";
import {
  compare7x30,
  editPlan,
  entryRows,
  filterRows,
  groupByDay,
  groupEntries,
  intensityLabel,
  normalizeRows,
  inRange,
  pairsOf,
  situations,
  symptomReport,
  type SymRow,
} from "@/lib/symptom-report";

const at = (d: number, h = 10) => new Date(2026, 11, d, h, 0).toISOString();
const row = (p: Partial<SymRow>): SymRow => ({
  id: Math.random().toString(36).slice(2),
  symptom: "Tontura",
  intensity: 5,
  body_region: null,
  factors: [],
  logged_at: at(11),
  ...p,
});

describe("como estou — registros", () => {
  it("um par por sintoma × região", () => {
    expect(pairsOf(["Dor", "Tontura"], ["Cabeça", "Costas"])).toHaveLength(4);
    expect(pairsOf(["Dor"], [])).toEqual([{ symptom: "Dor", region: null }]);
  });
  it("linhas do registro têm mesmo entry_id, situações, nota e horário", () => {
    let i = 0;
    const r = entryRows(
      "E1",
      [
        { symptom: "Dor", region: "Cabeça", intensity: 0 },
        { symptom: "Dor", region: "Costas", intensity: 12 },
      ],
      { factors: ["Estresse"], note: "x", logged_at: at(11) },
      () => `id${i++}`,
    );
    expect(r.map((x) => x.entry_id)).toEqual(["E1", "E1"]);
    expect(r.map((x) => x.intensity)).toEqual([1, 10]);
    expect(r.every((x) => x.factors?.[0] === "Estresse" && x.note === "x")).toBe(true);
  });
  it("editar apaga só as linhas antigas daquele registro", () => {
    const old = [row({ id: "a" }), row({ id: "b" })];
    const next = [row({ id: "c" })];
    expect(editPlan(old, next).remove).toEqual(["a", "b"]);
  });
  it("registros antigos sem entry_id viram cartão próprio", () => {
    const e = groupEntries([
      row({ id: "1", entry_id: "E" }),
      row({ id: "2", entry_id: "E" }),
      row({ id: "3" }),
    ]);
    expect(e).toHaveLength(2);
  });
  it("agrupa por dia com título e maior intensidade", () => {
    const e = groupEntries([
      row({ intensity: 3 }),
      row({ intensity: 8 }),
      row({ logged_at: at(10), entry_id: "x" }),
    ]);
    const d = groupByDay(e, "2026-12-11");
    expect(d[0]?.title).toBe("Hoje, 11/12");
    expect(d[0]?.max).toBe(8);
    expect(d[1]?.title).toBe("Ontem, 10/12");
  });
  it("rótulos de intensidade", () => {
    expect([1, 3, 5, 9].map(intensityLabel)).toEqual(["leve", "leve", "moderada", "forte"]);
  });
});

describe("como estou — filtros e gráficos", () => {
  const rows = [
    row({
      symptom: "Dor",
      body_region: "Cabeça",
      intensity: 8,
      factors: ["Estresse"],
      entry_id: "A",
    }),
    row({ symptom: "Tontura", intensity: 2, entry_id: "B", logged_at: at(1) }),
    row({ symptom: "Dor", body_region: "Costas", intensity: 5, entry_id: "C", logged_at: at(9) }),
  ];
  it("filtros combinados", () => {
    const base = {
      from: "2026-12-05",
      to: "2026-12-11",
      symptoms: [],
      regions: [],
      factors: [],
      intensity: "all" as const,
    };
    expect(filterRows(rows, base)).toHaveLength(2);
    expect(filterRows(rows, { ...base, regions: ["Cabeça"] })).toHaveLength(1);
    expect(filterRows(rows, { ...base, intensity: "7-10" })).toHaveLength(1);
    expect(filterRows(rows, { ...base, intensity: "min-5" })).toHaveLength(2);
    expect(filterRows(rows, { ...base, factors: ["Estresse"] })).toHaveLength(1);
  });
  it("situações: com e sem", () => {
    const s = situations(groupEntries(rows));
    expect(s[0]).toEqual({ factor: "Estresse", n: 1, avgWith: 8, avgWithout: 3.5 });
  });
  it("7 dias × 30 dias normalizado por semana", () => {
    const c = compare7x30(rows, new Date(2026, 11, 11, 20));
    expect(c.last7.n).toBe(2);
    expect(c.last30PerWeek.n).toBe(Math.round((3 / 30) * 7 * 10) / 10);
  });
  it("relatório usa os filtros", () => {
    const r = symptomReport(
      rows,
      [],
      {
        from: "2026-12-05",
        to: "2026-12-11",
        symptoms: ["Dor"],
        regions: [],
        factors: [],
        intensity: "all",
      },
      new Date(2026, 11, 11, 20),
    );
    expect(r.period).toBe("05/12/2026 a 11/12/2026");
    const freq = r.charts.find((c) => c.title === "Frequência de cada sintoma");
    expect(freq?.items).toEqual([{ label: "Dor", value: 2 }]);
  });
});

describe("como estou — escala 1 a 10", () => {
  it("registro antigo com 0 conta como 1 (o menor), sem inverter os outros", () => {
    const r = normalizeRows([
      row({ intensity: 0 }),
      row({ intensity: 1 }),
      row({ intensity: 10 }),
      row({ intensity: null }),
    ]);
    expect(r.map((x) => x.intensity)).toEqual([1, 1, 10, null]);
  });
  it("filtro de intensidade: leve é 1 a 3, forte é 7 a 10", () => {
    expect([1, 3, 4].map((n) => inRange(n, "1-3"))).toEqual([true, true, false]);
    expect([6, 7, 10].map((n) => inRange(n, "7-10"))).toEqual([false, true, true]);
  });
  it("relatório lê o 0 antigo como 1", () => {
    const rep = symptomReport([row({ intensity: 0 })], [], {
      from: "2026-12-01",
      to: "2026-12-11",
      symptoms: [],
      regions: [],
      factors: [],
      intensity: "1-3",
    });
    const sheet = rep.sheets.find((x) => x.name === "Sintomas")!;
    expect(sheet.rows[1]?.[4]).toBe(1);
  });
});
