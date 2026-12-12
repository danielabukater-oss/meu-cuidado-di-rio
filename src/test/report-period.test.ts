import { describe, expect, it } from "vitest";
import { periodChoice, periodLabel, spanDays } from "@/lib/report-period";

describe("período dos relatórios", () => {
  it("reconhece os últimos N dias e datas escolhidas", () => {
    expect(spanDays("2026-11-13", "2026-12-12")).toBe(30);
    expect(periodChoice("2026-11-28", "2026-12-12", "2026-12-12")).toBe(15);
    expect(periodChoice("2026-12-01", "2026-12-10", "2026-12-12")).toBeNull();
    expect(periodLabel("2026-11-13", "2026-12-12", "2026-12-12")).toBe(
      "Últimos 30 dias (13/11 a 12/12)",
    );
    expect(periodLabel("2026-12-01", "2026-12-10", "2026-12-12")).toBe(
      "De 01/12/2026 a 10/12/2026",
    );
    expect(periodLabel("2026-12-12", "2026-12-12", "2026-12-12")).toBe("Hoje (12/12)");
  });
});
