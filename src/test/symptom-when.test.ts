import { describe, expect, it } from "vitest";
import { AGO, resolveWhen, whenFromDate } from "@/lib/symptom-when";

const now = new Date(2026, 11, 11, 12, 40);

describe("como estou — quando", () => {
  it("atalhos de agora até 3 horas", () => {
    expect(AGO.map((a) => a.min)).toEqual([0, 15, 30, 60, 120, 180]);
    expect(resolveWhen({ mode: "ago", min: 30 }, now).getMinutes()).toBe(10);
    expect(resolveWhen({ mode: "ago", min: 180 }, now).getHours()).toBe(9);
  });
  it("hoje, ontem e data escolhida com hora", () => {
    expect(resolveWhen({ mode: "day", day: "hoje", time: "08:15" }, now)).toEqual(
      new Date(2026, 11, 11, 8, 15),
    );
    expect(resolveWhen({ mode: "day", day: "ontem", time: "22:00" }, now)).toEqual(
      new Date(2026, 11, 10, 22, 0),
    );
    expect(resolveWhen({ mode: "day", day: "2026-12-01", time: "07:05" }, now)).toEqual(
      new Date(2026, 11, 1, 7, 5),
    );
  });
  it("nunca no futuro", () => {
    expect(resolveWhen({ mode: "day", day: "hoje", time: "23:00" }, now)).toEqual(now);
  });
  it("editar volta para dia + hora", () => {
    expect(whenFromDate(new Date(2026, 11, 10, 9, 5), now)).toEqual({
      mode: "day",
      day: "ontem",
      time: "09:05",
    });
    expect(whenFromDate(new Date(2026, 10, 30, 9, 5), now)).toEqual({
      mode: "day",
      day: "2026-11-30",
      time: "09:05",
    });
  });
});
