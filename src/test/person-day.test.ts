import { describe, expect, it } from "vitest";
import type { Medication } from "@/lib/med-schedule";
import { personDay, shortNames } from "@/lib/person-day";

const med = {
  id: "m",
  name: "Losartana",
  dosage: "50 mg",
  pills: 1,
  times: ["08:00", "20:00"],
  frequency: { type: "daily" },
  startDate: "2026-01-01",
  endDate: null,
  stock: null,
  active: true,
} as unknown as Medication;
const log = (time: string) => ({
  medicationId: "m",
  scheduledFor: `2026-12-23T${time}`,
  status: "taken" as const,
  recordedAt: null,
});
const at = (h: number) => new Date(2026, 11, 23, h);

describe("situação de cada pessoa no Início", () => {
  it("atrasado, próximo horário, em dia e sem remédio", () => {
    expect(personDay([med], [], at(9))).toEqual({ kind: "late", text: "1 para tomar" });
    expect(personDay([med], [log("08:00")], at(9))).toEqual({ kind: "next", text: "Às 20h" });
    expect(personDay([med], [log("08:00"), log("20:00")], at(21))?.kind).toBe("done");
    expect(personDay([], [], at(9))).toBeNull();
  });
  it("primeiro nome, ou o nome todo quando repete", () => {
    expect(shortNames(["Daniel Silva", "Maria Luz", "Maria Dores"])).toEqual([
      "Daniel",
      "Maria Luz",
      "Maria Dores",
    ]);
  });
});
