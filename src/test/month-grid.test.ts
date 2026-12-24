import { describe, expect, it } from "vitest";
import type { DoseEntry } from "@/lib/med-doses";
import { medMonth, monthTitle, monthsBetween } from "@/lib/month-grid";

const d = (date: string, state: string, time = "08:00") =>
  ({ medId: "a", name: "Losartana", dosage: "50 mg", date, time, state }) as unknown as DoseEntry;

describe("calendário do mês no PDF", () => {
  it("meses do período, virando o ano", () => {
    expect(monthsBetween("2026-11-20", "2027-01-03")).toEqual(["2026-11", "2026-12", "2027-01"]);
    expect(monthTitle("2026-03")).toBe("Março de 2026");
  });
  it("tomou, parte, não tomou e sem registro são quatro coisas diferentes", () => {
    const g = medMonth(
      [
        d("2026-12-02", "taken"),
        d("2026-12-03", "taken"),
        d("2026-12-03", "missed", "20:00"),
        d("2026-12-04", "skipped"),
        d("2026-12-05", "missed"),
        d("2026-11-30", "taken"),
      ],
      "2026-12",
      "2026-12-02",
      "2026-12-06",
    );
    expect(g.days).toHaveLength(31);
    const c = g.rows[0]!.cells;
    // Dia 1 está fora do período; dia 6 não teve dose.
    expect(c.slice(0, 7).map((x) => x && (x.mark ?? x.text ?? x.c))).toEqual([
      null,
      "check",
      "minus",
      "x",
      "?",
      "gray",
      null,
    ]);
    expect(g.rows[0]!.right).toBe("2 de 5");
  });
});
