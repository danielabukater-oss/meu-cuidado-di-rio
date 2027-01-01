import { describe, expect, it } from "vitest";
import type { DoseEntry } from "@/lib/med-doses";
import { groupMeds, mergeDoses, sameName } from "@/lib/med-same";
import { timeline } from "@/lib/med-timeline";

const med = (id: string, name: string, dosage: string, pills = 1) => ({ id, name, dosage, pills });
const ids = (l: ReturnType<typeof med>[]) => groupMeds(l).map((g) => g.ids);

describe("mesmo remédio cadastrado duas vezes", () => {
  it("junta nome igual ou com erro de digitação, com a mesma dose", () => {
    const g = groupMeds([
      med("a", "Ibuprofreno", "20 gotas"),
      med("b", "ibuprofeno", "20gotas"),
      med("c", "Ibuprofeno ", "20 Gts"),
    ]);
    expect(g).toHaveLength(1);
    expect(g[0]!.name).toBe("ibuprofeno");
    for (const [a, b] of [
      ["Losartana", "Lozartana"],
      ["Addera d3", "Adera D3"],
      [
        "Amoxicilina + clavulanato de potássio 250 mg + 62,5 mg",
        "Amoxicilina clavulanato de portassio 250mg+ 62,5 mg",
      ],
      ["Dipirona", "Dipriona"],
    ] as const)
      expect(sameName(a, b), `${a} = ${b}`).toBe(true);
  });
  it("dose diferente ou remédio diferente fica separado", () => {
    expect(
      ids([med("a", "Ibuprofeno", "14 gotas"), med("b", "Ibuprofeno", "20 gotas")]),
    ).toHaveLength(2);
    expect(ids([med("a", "Losartana", "250 mg"), med("b", "Losartana", "350 mg")])).toHaveLength(2);
    expect(
      ids([med("a", "Losartana", "50 mg", 1), med("b", "Losartana", "50 mg", 2)]),
    ).toHaveLength(2);
    expect(
      ids([med("a", "Losartana", "50 mg"), med("b", "Losartana", "dose não informada")]),
    ).toHaveLength(2);
    for (const [a, b] of [
      ["Losartana", "Valsartana"],
      ["Prednisona", "Prednisolona"],
      ["Vitamina C", "Vitamina D"],
      ["Addera d3", "Addera"],
      ["Citalopram", "Escitalopram"],
      ["Cetirizina", "Levocetirizina"],
      ["Amoxicilina 250 mg", "Amoxicilina 500 mg"],
      ["Fluoxetina", "Duloxetina"],
    ] as const)
      expect(sameName(a, b), `${a} ≠ ${b}`).toBe(false);
  });
  it("no gráfico vira uma faixa: previstas e as de quando precisou", () => {
    const d = (medId: string, date: string, state: string, asNeeded = false) =>
      ({ medId, name: medId, dosage: "20 gotas", date, state, asNeeded }) as unknown as DoseEntry;
    const g = groupMeds([med("a", "Ibuprofeno", "20 gotas"), med("b", "Ibuprofeno", "20 gotas")]);
    const t = timeline(
      mergeDoses(
        [
          d("b", "2026-12-02", "taken", true),
          d("a", "2026-12-01", "taken"),
          d("a", "2026-12-02", "skipped"),
        ],
        g,
      ),
      "2026-12-01",
      "2026-12-02",
    );
    expect(t.rows).toHaveLength(1);
    expect(t.rows[0]).toMatchObject({
      name: "Ibuprofeno",
      taken: 1,
      total: 2,
      extra: 1,
      asNeeded: false,
    });
  });
});
