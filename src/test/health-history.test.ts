import { describe, expect, it } from "vitest";
import {
  addMonths,
  calendarDays,
  daysSoFar,
  filterSym,
  filterVit,
  historySummary,
  monthGrid,
  monthTitle,
  symptomKeys,
  vitalKeys,
  vitalSeries,
} from "@/lib/health-history";
import type { VitalReading } from "@/lib/native-health";

const sym = [
  { symptom: "Tontura", intensity: 3, logged_at: "2026-12-02T10:00:00" },
  { symptom: "Tontura", intensity: 4, logged_at: "2026-12-05T10:00:00" },
  { symptom: "Dor de cabeça", intensity: 2, logged_at: "2026-12-05T11:00:00" },
];
const vit: VitalReading[] = [
  {
    tipo: "pressao",
    valor: 130,
    valor2: 85,
    unidade: "mmHg",
    medido_em: "2026-12-05T09:00:00",
    origem: "manual",
  },
  {
    tipo: "pressao",
    valor: 120,
    valor2: 80,
    unidade: "mmHg",
    medido_em: "2026-12-03T09:00:00",
    origem: "manual",
  },
  {
    tipo: "glicemia",
    valor: 100,
    unidade: "mg/dL",
    medido_em: "2026-12-03T08:00:00",
    origem: "manual",
  },
];

describe("histórico do mês", () => {
  it("mês: título, navegação e semanas de domingo a sábado", () => {
    expect(monthTitle("2026-12")).toBe("Dezembro de 2026");
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    const g = monthGrid("2026-12"); // 01/12/2026 é terça
    expect(g[0]).toEqual([
      null,
      null,
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
    ]);
    expect(g.flat().filter(Boolean)).toHaveLength(31);
    expect(daysSoFar("2026-12", "2026-12-11")).toBe(11);
    expect(daysSoFar("2026-11", "2026-12-11")).toBe(30);
  });
  it("calendário: o que teve em cada dia", () => {
    const c = calendarDays(sym, vit);
    expect(c["2026-12-05"]!.marks.map((m) => m.label)).toEqual([
      "Tontura",
      "Dor de cabeça",
      "Pressão",
    ]);
    expect(c["2026-12-05"]!.max).toBe(4);
    expect(c["2026-12-03"]!.marks.map((m) => m.key)).toEqual(["pressao", "glicemia"]);
    expect(c["2026-12-04"]).toBeUndefined();
  });
  it("filtros: tudo, só Se sentindo, um sintoma, uma medição", () => {
    expect(filterSym(sym, { cat: "tudo", keys: [] })).toHaveLength(3);
    expect(filterVit(vit, { cat: "sentir", keys: [] })).toHaveLength(0);
    expect(filterSym(sym, { cat: "sentir", keys: ["Tontura"] })).toHaveLength(2);
    expect(filterSym(sym, { cat: "medir", keys: [] })).toHaveLength(0);
    expect(filterVit(vit, { cat: "medir", keys: ["glicemia"] })).toHaveLength(1);
    expect(symptomKeys(sym)).toEqual(["Tontura", "Dor de cabeça"]);
    expect(vitalKeys(vit)).toEqual(["pressao", "glicemia"]);
  });
  it("resumo e linha da medição", () => {
    const s = historySummary(sym, vit, 11);
    expect(s[0]).toBe("3 dias com anotação de 11.");
    expect(s).toContain("Tontura: 2 vezes em 2 dias, mais forte 4/5.");
    expect(s).toContain("Pressão: 2 medições, média 125/82,5, menor 120/80, maior 130/85 mmHg.");
    expect(s).toContain("Glicemia: 1 medição, média 100 mg/dL.");
    expect(historySummary([], [], 11)).toEqual([]);
    expect(vitalSeries(vit, "pressao")).toEqual([
      { label: "03/12", valor: 120, valor2: 80 },
      { label: "05/12", valor: 130, valor2: 85 },
    ]);
  });
});
