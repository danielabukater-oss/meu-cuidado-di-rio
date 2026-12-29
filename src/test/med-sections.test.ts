import { describe, expect, it } from "vitest";
import { medSections } from "@/lib/med-sections";

const hoje = "2026-12-29";
const med = (name: string, start_date: string, end_date: string | null, type = "daily") => ({
  name,
  start_date,
  end_date,
  active: true,
  frequency: { type },
});

describe("cadastro de remédios em seções", () => {
  it("precisar, contínuo, uma por período e antigos no fim", () => {
    const s = medSections(
      [
        med("Amoxicilina", "2027-01-05", "2027-01-15"),
        med("Azitromicina", "2026-11-01", "2026-11-05"),
        med("Dipirona", "2026-12-01", null, "as_needed"),
        med("Ibuprofeno", "2026-12-28", "2026-12-30"),
        med("Losartana", "2026-01-01", null),
        med("Prednisona", "2026-12-28", "2026-12-30"),
        med("Xarope", "2026-12-01", "2026-12-28", "as_needed"),
      ],
      hoje,
    );
    expect(s.map((x) => [x.title, x.note, x.meds.map((m) => m.name)])).toEqual([
      ["Só quando precisar", "", ["Dipirona"]],
      ["Uso contínuo", "", ["Losartana"]],
      ["De 28/12 a 30/12", "termina amanhã", ["Ibuprofeno", "Prednisona"]],
      ["De 05/01/27 a 15/01/27", "começa em 7 dias", ["Amoxicilina"]],
      ["Antigos", "", ["Xarope", "Azitromicina"]],
    ]);
  });
  it("no último dia ainda vale; no dia seguinte vai para Antigos", () => {
    const r = [med("Ibuprofeno", "2026-12-28", "2026-12-30")];
    expect(medSections(r, "2026-12-30")[0]).toMatchObject({
      kind: "periodo",
      note: "termina hoje",
    });
    expect(medSections(r, "2026-12-31")[0]?.kind).toBe("antigos");
    expect(medSections([], hoje)).toEqual([]);
  });
});
