import { describe, expect, it } from "vitest";
import { alarmOn, doseHistory, withAlarm } from "@/lib/med-history";
import type { DoseLog, Medication } from "@/lib/med-schedule";

const med = (
  id: string,
  name: string,
  times: string[],
  extra: Partial<Medication> = {},
): Medication => ({
  id,
  name,
  dosage: "50 mg",
  pills: 1,
  purpose: null,
  photoUrl: null,
  times,
  frequency: { type: "daily" },
  startDate: "2026-01-01",
  endDate: null,
  stock: null,
  active: true,
  ...extra,
});

const NOW = new Date(2026, 11, 10, 13, 0); // 10/12/2026 13h

describe("alarme por remédio (guardado na frequência)", () => {
  it("vem ligado e liga/desliga sem perder a frequência", () => {
    const f = { type: "weekdays" as const, days: [1, 3] };
    expect(alarmOn(f)).toBe(true);
    const off = withAlarm(f, false);
    expect(alarmOn(off)).toBe(false);
    expect(off).toEqual({ type: "weekdays", days: [1, 3], alarm: false });
    expect(withAlarm(off, true)).toEqual(f);
    expect(alarmOn(null)).toBe(true);
  });
});

describe("histórico de doses em tabela", () => {
  const a = med("a", "Losartana", ["08:00", "20:00"]);
  const b = med("b", "Dipirona", [], { frequency: { type: "as_needed" } });
  const logs: DoseLog[] = [
    { medicationId: "a", scheduledFor: "2026-12-09T08:00", status: "taken" },
    { medicationId: "a", scheduledFor: "2026-12-09T20:00", status: "skipped" },
    { medicationId: "a", scheduledFor: "2026-12-10T08:00", status: "taken" },
    { medicationId: "b", scheduledFor: "2026-12-10T10:15", status: "taken" },
  ];

  it("ordem cronológica, sem doses futuras, e marca o que ficou sem registro", () => {
    const rows = doseHistory([a, b], [a, b], logs, 2, NOW);
    expect(rows.map((r) => `${r.date} ${r.time} ${r.name} ${r.status}`)).toEqual([
      "2026-12-09 08:00 Losartana taken",
      "2026-12-09 20:00 Losartana skipped",
      "2026-12-10 08:00 Losartana taken",
      "2026-12-10 10:15 Dipirona taken",
    ]);
  });

  it("dose do horário que passou sem anotação aparece como sem registro", () => {
    const rows = doseHistory([a], [a], [], 1, new Date(2026, 11, 10, 21, 0));
    expect(rows.map((r) => [r.time, r.status])).toEqual([
      ["08:00", "missing"],
      ["20:00", "missing"],
    ]);
  });

  it("mantém o que foi anotado de remédio já desativado", () => {
    const rows = doseHistory([a], [], logs, 2, NOW);
    expect(rows.filter((r) => r.medId === "a")).toHaveLength(3);
  });
});
