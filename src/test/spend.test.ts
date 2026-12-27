import { describe, expect, it } from "vitest";
import { badPaid, paidCols, paidFrom, paidLabel } from "@/lib/paid";
import { rangeDays, spendSummary, vaccineSpend } from "@/lib/spend";
import { vaccinesReport } from "@/lib/reports";
import type { VaccineRow } from "@/lib/vaccines";

const v = (p: Partial<VaccineRow>): VaccineRow => ({
  id: "1",
  code: null,
  name: "Gripe",
  dose: null,
  status: "tomou",
  taken_on: "2026-12-10",
  place: null,
  ...p,
});
const rows = [
  v({ paid: true, price: 150.5 }),
  v({ paid: true, price: "99.90", name: "Dengue", taken_on: "2026-11-02" }),
  v({ paid: false, price: null }),
  v({ paid: true, price: null }),
  v({ paid: true, price: 80, taken_on: null, name: "HPV" }),
  v({ paid: true, price: 500, status: "marcada", taken_on: null, due_on: "2027-01-05" }),
];

describe("Pagou e quanto", () => {
  it("lê e mostra", () => {
    expect(paidCols({ paid: true, vals: { "": "1.200,5" } })).toEqual({
      paid: true,
      price: 1200.5,
    });
    expect(paidCols({ paid: false, vals: { "": "10" } })).toEqual({ paid: false, price: null });
    expect(badPaid({ paid: true, vals: { "": "abc" } })).toBeTruthy();
    expect(badPaid({ paid: true, vals: {} })).toBeNull();
    expect(paidFrom({ paid: true, price: 150.5 }).vals[""]).toBe("150,50");
    expect(paidLabel({ paid: true, price: 150 }).replace(/\s/g, " ")).toBe("R$ 150,00");
    expect(paidLabel({ paid: true, price: null })).toBe("Pagou");
  });
});
describe("Quanto gastou", () => {
  it("soma por período, vacina e mês", () => {
    const s = vaccineSpend(rows);
    const y = rangeDays("ano", "2026-12-27");
    expect(spendSummary(s, y.from, y.to).total).toBe(250.4);
    const m = rangeDays("mes", "2026-12-27");
    expect(spendSummary(s, m.from, m.to)).toMatchObject({ n: 1, total: 150.5 });
    const all = spendSummary(s, "", "");
    expect(all.total).toBe(330.4);
    expect(all.byName[0]?.label).toBe("Gripe");
    expect(all.byMonth.map((x) => x.label)).toEqual(["2026-12", "2026-11", ""]);
  });
  it("relatório de vacinas soma só o período", () => {
    const r = vaccinesReport(rows, 30, new Date("2026-12-27T12:00:00"));
    expect(r.summary.join(" ").replace(/\s/g, " ")).toContain("Total pago em vacinas: R$ 150,50.");
    expect(r.summary[0]).toBe("3 vacinas tomadas no período.");
    expect(vaccinesReport(rows, 90, new Date("2026-12-27T12:00:00")).charts).toHaveLength(2);
  });
});
