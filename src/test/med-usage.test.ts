import { describe, expect, it } from "vitest";
import {
  addDays,
  groupsForDay,
  isAsNeededOn,
  nextGroup,
  shouldAlertFamily,
  stockDaysLeft,
  timesForDay,
  usageOf,
  type Medication,
} from "@/lib/med-schedule";
import { parseVoice, parseTime } from "@/lib/voice-parser";

const base = { dosage: "50 mg", pills: 1, startDate: "2026-12-01" };
const qui = new Date(2026, 11, 10, 7, 0);

describe("tipo de uso do remédio (contínuo, período, quando precisar)", () => {
  const dipirona: Medication = {
    ...base,
    id: "d",
    name: "Dipirona",
    times: [],
    frequency: { type: "as_needed" },
    stock: 10,
  };
  const losartana: Medication = {
    ...base,
    id: "a",
    name: "Losartana",
    times: ["08:00"],
    frequency: { type: "daily" },
  };
  const amoxi: Medication = {
    ...base,
    id: "x",
    name: "Amoxicilina",
    times: ["08:00", "20:00"],
    frequency: { type: "daily" },
    endDate: "2026-12-07",
  };

  it("classifica o uso pelo cadastro", () => {
    expect(usageOf(losartana)).toBe("continuous");
    expect(usageOf(amoxi)).toBe("period");
    expect(usageOf(dipirona)).toBe("as_needed");
  });
  it("'quando precisar' não entra nos alarmes nem no aviso de 30 min", () => {
    expect(timesForDay(dipirona, qui)).toEqual([]);
    expect(groupsForDay([dipirona, losartana], qui).map((g) => g.items.length)).toEqual([1]);
    expect(isAsNeededOn(dipirona, qui)).toBe(true);
    expect(stockDaysLeft(dipirona)).toBeUndefined();
    const g = nextGroup([dipirona, losartana], qui)!;
    expect(shouldAlertFamily(g, new Date(2026, 11, 10, 8, 31))).toBe(true);
  });
  it("remédio por período some depois da data de fim", () => {
    expect(timesForDay(amoxi, new Date(2026, 11, 7, 9))).toEqual(["08:00", "20:00"]);
    expect(timesForDay(amoxi, qui)).toEqual([]);
  });
  it("soma dias para 'por 7 dias'", () => {
    expect(addDays("2026-12-10", 6)).toBe("2026-12-16");
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
  });
});

describe("voz (sem regressão)", () => {
  it("continua entendendo horários e sintomas", () => {
    expect(parseTime("às oito e meia da noite")).toEqual({ hour: 20, minute: 30 });
    expect(parseVoice("estou com dor de cabeça forte")).toMatchObject({
      kind: "symptom",
      symptom: "dor de cabeca",
      intensity: 7,
    });
    expect(parseVoice("dor no estômago")).toMatchObject({
      kind: "symptom",
      symptom: "dor no estomago",
    });
  });
});
