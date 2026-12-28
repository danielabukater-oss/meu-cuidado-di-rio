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
  fromStored,
  toStored,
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
    // tela 0 a 5 → banco 0 a 10
    expect(r.map((x) => x.intensity)).toEqual([0, 10]);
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
    expect([0, 1, 2, 3, 4, 5].map(intensityLabel)).toEqual([
      "sem dor",
      "leve",
      "leve",
      "moderada",
      "forte",
      "forte",
    ]);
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
    // Na tela (0 a 5): 8 → 4, 5 → 3.
    const n = normalizeRows(rows);
    expect(filterRows(n, base)).toHaveLength(2);
    expect(filterRows(n, { ...base, regions: ["Cabeça"] })).toHaveLength(1);
    expect(filterRows(n, { ...base, intensity: "4-5" })).toHaveLength(1);
    expect(filterRows(n, { ...base, intensity: "min-3" })).toHaveLength(2);
    expect(filterRows(n, { ...base, factors: ["Estresse"] })).toHaveLength(1);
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

describe("como estou — escala 0 a 5 na tela (banco 0 a 10)", () => {
  it("lê o banco pela metade, sem converter duas vezes", () => {
    const r = normalizeRows([
      row({ intensity: 0 }),
      row({ intensity: 1 }),
      row({ intensity: 7 }),
      row({ intensity: 10 }),
      row({ intensity: null }),
    ]);
    expect(r.map((x) => x.intensity)).toEqual([0, 1, 4, 5, null]);
    expect(normalizeRows(r).map((x) => x.intensity)).toEqual([0, 1, 4, 5, null]);
  });
  it("grava o dobro e lê de volta igual", () => {
    for (const n of [0, 1, 2, 3, 4, 5]) expect(fromStored(toStored(n))).toBe(n);
  });
  it("filtro de intensidade: leve é 1 a 2, forte é 4 a 5", () => {
    expect([1, 2, 3].map((n) => inRange(n, "1-2"))).toEqual([true, true, false]);
    expect([3, 4, 5].map((n) => inRange(n, "4-5"))).toEqual([false, true, true]);
  });
  it("relatório mostra a escala 0 a 5", () => {
    const rep = symptomReport([row({ intensity: 8 })], [], {
      from: "2026-12-01",
      to: "2026-12-11",
      symptoms: [],
      regions: [],
      factors: [],
      intensity: "4-5",
    });
    const sheet = rep.sheets.find((x) => x.name === "Sintomas")!;
    expect(sheet.rows[0]?.[4]).toBe("Intensidade (0-5)");
    expect(sheet.rows[1]?.[4]).toBe(4);
  });
  it("Filtrar por: só o que foi ligado aparece (e sem medições)", () => {
    const f = {
      from: "2026-12-01",
      to: "2026-12-11",
      symptoms: [],
      regions: [],
      factors: [],
      intensity: "all" as const,
    };
    const vit = [
      {
        tipo: "pressao",
        valor: 130,
        valor2: 85,
        unidade: "mmHg",
        medido_em: "2026-12-05T09:00:00",
      },
    ];
    const all = symptomReport([row({ intensity: 6 })], vit, f, new Date(2026, 11, 11));
    const only = symptomReport([row({ intensity: 6 })], vit, f, new Date(2026, 11, 11), [
      "situacao",
    ]);
    // Só medições, e só as escolhidas.
    const med = symptomReport(
      [row({ intensity: 6 })],
      [
        ...vit,
        { tipo: "peso", valor: 78, valor2: null, unidade: "kg", medido_em: "2026-12-10T12:00:00Z" },
      ],
      f,
      new Date(2026, 11, 11),
      ["medicao"],
      ["peso"],
    );
    expect(med.summary).toEqual(["Peso: média 78 kg (1 medição)."]);
    expect(med.tables.map((x) => x.heading)).toEqual(["Medições"]);
    expect(med.charts.map((c) => c.title)).toEqual(["Peso (média)"]);
    const t = (r: typeof all) => r.charts.map((c) => c.title);
    expect(t(all)).toContain("Regiões mais afetadas");
    expect(t(only)).not.toContain("Regiões mais afetadas");
    expect(t(only)).not.toContain("Intensidade média por dia");
    expect(t(only)).toContain("Situações que apareceram junto (registros)");
    expect(only.summary.join(" ")).not.toContain("130/85");
  });
});
