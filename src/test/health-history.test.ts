import { describe, expect, it } from "vitest";
import {
  assessEntry,
  assessVital,
  filterSym,
  filterText,
  filterVit,
  historyLines,
  buildSummary,
  inPeriod,
  normalizePressure,
  parseHeight,
  periodStart,
  symptomKeys,
  vitalKeys,
  vitalSeries,
} from "@/lib/health-history";
import { groupEntries, type SymRow } from "@/lib/symptom-report";
import type { VitalReading } from "@/lib/native-health";

const sym: SymRow[] = [
  {
    id: "a",
    symptom: "Tontura",
    intensity: 3,
    body_region: null,
    factors: [],
    logged_at: "2026-12-02T10:00:00",
    entry_id: "E1",
  },
  {
    id: "b",
    symptom: "Tontura",
    intensity: 4,
    body_region: null,
    factors: [],
    logged_at: "2026-12-05T10:00:00",
    entry_id: "E2",
  },
  {
    id: "c",
    symptom: "Dor de cabeça",
    intensity: 2,
    body_region: null,
    factors: [],
    logged_at: "2026-12-05T10:00:00",
    entry_id: "E2",
  },
];
const v = (id: string, r: Omit<VitalReading, "origem">) => ({
  id,
  origem: "manual" as const,
  ...r,
});
const vit = [
  v("1", {
    tipo: "pressao",
    valor: 150,
    valor2: 95,
    unidade: "mmHg",
    medido_em: "2026-12-05T09:00:00",
  }),
  v("2", {
    tipo: "pressao",
    valor: 120,
    valor2: 80,
    unidade: "mmHg",
    medido_em: "2026-12-03T09:00:00",
  }),
  v("3", { tipo: "peso", valor: 78, unidade: "kg", medido_em: "2026-12-06T08:00:00" }),
];

describe("histórico de Como estou", () => {
  it("período de 7 a 90 dias (inclui hoje)", () => {
    expect(periodStart("2026-12-11", 7)).toBe("2026-12-05");
    expect(inPeriod(vit, "2026-12-05", "2026-12-11", (r) => r.medido_em).map((r) => r.id)).toEqual([
      "1",
      "3",
    ]);
  });
  it("filtros em dois níveis", () => {
    expect(filterSym(sym, { cat: "tudo", keys: [] })).toHaveLength(3);
    expect(filterVit(vit, { cat: "sentir", keys: [] })).toHaveLength(0);
    expect(filterSym(sym, { cat: "sentir", keys: ["Tontura"] })).toHaveLength(2);
    expect(filterVit(vit, { cat: "medir", keys: ["peso"] })).toHaveLength(1);
    expect(symptomKeys(sym)).toEqual(["Tontura", "Dor de cabeça"]);
    expect(vitalKeys(vit)).toEqual(["pressao", "peso"]);
    expect(filterText({ cat: "medir", keys: ["peso", "pressao"] })).toBe("Medições: Peso, Pressão");
    expect(filterText({ cat: "sentir", keys: [] })).toBe("Se sentindo: todos");
  });
  it("avaliação do app: IMC do idoso, pressão, saturação, temperatura", () => {
    expect(assessVital(vit[2]!, 165)).toEqual({
      value: "78 kg",
      eval: "IMC 28,7, acima do peso",
      tone: "warn",
    });
    expect(assessVital({ tipo: "peso", valor: 65, unidade: "kg" }, 165).eval).toBe(
      "IMC 23,9, adequado",
    );
    expect(assessVital(vit[2]!).eval).toBe("");
    expect(assessVital(vit[0]!)).toEqual({
      value: "150/95 mmHg",
      eval: "pressão alta",
      tone: "bad",
    });
    expect(assessVital(vit[1]!).eval).toBe("pressão normal");
    expect(assessVital({ tipo: "saturacao", valor: 93, unidade: "%" }).eval).toBe("atenção");
    expect(assessVital({ tipo: "temperatura", valor: 38.2, unidade: "°C" }).eval).toBe("febre");
    expect(assessEntry({ max: 4, symptoms: ["Tontura"] })).toEqual({
      eval: "4/5, forte",
      tone: "bad",
    });
    expect(parseHeight("1,65")).toBe(165);
    expect(parseHeight("170")).toBe(170);
    expect(parseHeight("abc")).toBeNull();
  });
  it("linhas do mais novo ao mais antigo, com dia e avaliação", () => {
    const l = historyLines(groupEntries(sym), vit, 165);
    expect(l.map((x) => `${x.day} ${x.title}${x.kind === "medir" ? ` ${x.a.value}` : ""}`)).toEqual(
      [
        "06/12 Peso 78 kg",
        "05/12 Tontura, Dor de cabeça",
        "05/12 Pressão 150/95 mmHg",
        "03/12 Pressão 120/80 mmHg",
        "02/12 Tontura",
      ],
    );
    expect(l[0]!.a.eval).toBe("IMC 28,7, acima do peso");
  });
  it("resumo geral: consolidado, com os dois grupos e sem detalhes", () => {
    const s = buildSummary(sym, vit, { cat: "tudo", keys: [] }, 30, 165)!;
    expect(s.title).toBe("Resumo geral");
    expect(s.period).toBe("Últimos 30 dias · 4 dias com anotação");
    expect(s.blocks.map((b) => b.cat)).toEqual(["sentir", "medir"]);
    expect(s.blocks.flatMap((b) => b.items.flatMap((i) => i.facts))).toEqual([]);
    expect(s.blocks[0]!.items[0]).toMatchObject({
      name: "Tontura",
      main: "2 vezes",
      eval: "mais forte 4 de 5 (forte)",
      tone: "bad",
    });
    expect(s.attention).toEqual(["Tontura forte 1 vez", "Pressão fora do normal em 1 de 2"]);
  });
  it("resumo dos sintomas: nada de medições, nem no alerta nem nos dias", () => {
    // Passa tudo de propósito: o resumo separa pelo filtro.
    const s = buildSummary(sym, vit, { cat: "sentir", keys: [] }, 30, 165)!;
    expect(s.title).toBe("Resumo dos sintomas");
    expect(s.period).toContain("2 dias com anotação");
    expect(s.blocks.map((b) => b.cat)).toEqual(["sentir"]);
    expect(JSON.stringify(s)).not.toMatch(/Pressão|Peso|medi/);
    expect(s.blocks[0]!.items[0]!.facts).toEqual([
      { label: "Última vez", value: "05/12" },
      { label: "Força média", value: "3,5 de 5" },
      { label: "Evolução", value: "3 → 4" },
    ]);
  });
  it("resumo das medições: nada de sintomas", () => {
    const s = buildSummary(sym, vit, { cat: "medir", keys: [] }, 30, 165)!;
    expect(s.title).toBe("Resumo das medições");
    expect(s.blocks.map((b) => b.cat)).toEqual(["medir"]);
    expect(JSON.stringify(s)).not.toMatch(/Tontura|cabeça/);
    expect(s.blocks[0]!.items[0]).toMatchObject({
      name: "Pressão",
      main: "150/95 mmHg",
      facts: [
        { label: "Última em", value: "05/12" },
        { label: "Medições", value: "2" },
        { label: "Média", value: "135/88" },
        { label: "Menor", value: "120/80" },
        { label: "Maior", value: "150/95" },
        { label: "Evolução", value: "120/80 → 150/95" },
        { label: "Fora do normal", value: "1 de 2" },
      ],
    });
  });
  it("um item só e período vazio", () => {
    const f = { cat: "medir" as const, keys: ["peso"] };
    const s = buildSummary(filterSym(sym, f), filterVit(vit, f), f, 30, 165)!;
    expect(s.blocks[0]!.items.map((i) => i.name)).toEqual(["Peso"]);
    expect(buildSummary([], [], { cat: "tudo", keys: [] }, 30)).toBeNull();
    expect(buildSummary(sym, [], { cat: "medir", keys: [] }, 30)).toBeNull();
    expect(vitalSeries(vit, "pressao").map((p) => p.label)).toEqual(["03/12", "05/12"]);
  });
});

describe("pressão digitada", () => {
  it("entende o jeito brasileiro (15 por 9) e o do aparelho", () => {
    expect(normalizePressure(15, 9)).toEqual([150, 90]);
    expect(normalizePressure(12.5, 8.5)).toEqual([125, 85]);
    expect(normalizePressure(120, 80)).toEqual([120, 80]);
  });
  it("recusa números trocados ou impossíveis", () => {
    expect(normalizePressure(8, 12)).toBeNull();
    expect(normalizePressure(120, 8)).toBeNull();
    expect(normalizePressure(1200, 80)).toBeNull();
  });
});
