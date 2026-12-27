import { describe, expect, it } from "vitest";
import { adherenceText, buildDoses, summarize } from "@/lib/med-doses";
import { medReportText, summaryLines } from "@/lib/med-report";
import { medsReport } from "@/lib/reports";
import type { DoseLog, Medication } from "@/lib/med-schedule";

const now = new Date(2026, 11, 26, 21, 40);
const med = (id: string, x: Partial<Medication>): Medication => ({
  id,
  name: id,
  dosage: "5 ml",
  pills: 1,
  times: [],
  frequency: { type: "as_needed" },
  startDate: "2026-12-26",
  active: true,
  ...x,
});
const took = (medicationId: string, scheduledFor: string): DoseLog => ({
  medicationId,
  scheduledFor,
  status: "taken",
  recordedAt: now.toISOString(),
});
const ibu = med("Ibuprofeno", {});
const los = med("Losartana", { frequency: { type: "daily" }, times: ["08:00", "22:00"] });
const build = (m: Medication[], l: DoseLog[]) => buildDoses(m, l, "2026-12-26", "2026-12-26", now);

describe("contagem de remédios", () => {
  it("só quando precisar conta como tomada, sem inventar adesão", () => {
    const d = build([ibu], [took("Ibuprofeno", "2026-12-26T21:35")]);
    const s = summarize(d);
    expect(s).toMatchObject({ takenAll: 1, extra: 1, taken: 0, expected: 0 });
    expect(adherenceText(s)).toBe("—");
    expect(summaryLines(d)[0]).toBe("Tomadas: 1 (0 com horário e 1 só quando precisou)");
    expect(summaryLines(d).some((t) => t.startsWith("Adesão"))).toBe(false);
  });
  it("anotada neste minuto já conta, mesmo com o relógio da tela atrasado", () => {
    expect(summarize(build([ibu], [took("Ibuprofeno", "2026-12-26T21:41")])).takenAll).toBe(1);
  });
  it("só quando precisar anotado no dia seguinte não é resposta tardia", () => {
    const d = buildDoses(
      [ibu, { ...los, startDate: "2026-12-25" }],
      [took("Ibuprofeno", "2026-12-25T22:17"), took("Losartana", "2026-12-25T22:00")],
      "2026-12-25",
      "2026-12-25",
      now,
    );
    expect(d.find((x) => x.name === "Ibuprofeno")?.late).toBe(false);
    expect(d.find((x) => x.name === "Losartana" && x.time === "22:00")?.late).toBe(true);
  });
  it("dose com horário tomada antes da hora conta na hora", () => {
    const l = [took("Losartana", "2026-12-26T08:00"), took("Losartana", "2026-12-26T22:00")];
    expect(summarize(build([los], l))).toMatchObject({ expected: 2, taken: 2, adherence: 100 });
    expect(medsReport([los], l, 1, now).summary).toContain("Tomou 2 de 2 doses (100%).");
  });
  it("não mistura na adesão dos remédios com horário", () => {
    const l = [took("Losartana", "2026-12-26T08:00"), took("Ibuprofeno", "2026-12-26T15:00")];
    expect(summarize(build([los, ibu], l))).toMatchObject({
      expected: 1,
      taken: 1,
      takenAll: 2,
      adherence: 100,
    });
  });
  it("aparece no texto do WhatsApp e no relatório por área", () => {
    const l = [took("Ibuprofeno", "2026-12-26T21:35")];
    const base = { from: "2026-12-26", to: "2026-12-26", medNames: [], states: [] };
    expect(medReportText({ ...base, doses: build([ibu], l) })).toContain(
      "Ibuprofeno: tomou 1 vez (só quando precisa)",
    );
    const r = medsReport([ibu], l, 7, now);
    expect(r.sheets[0]!.rows[1]).toEqual([
      "26/12/2026",
      "21:35",
      "Ibuprofeno",
      "5 ml",
      "Tomou (quando precisou)",
    ]);
  });
});
