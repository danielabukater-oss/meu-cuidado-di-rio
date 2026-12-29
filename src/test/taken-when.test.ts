import { describe, expect, it } from "vitest";
import {
  agoKey,
  dayOptions,
  hourOptions,
  isDoubleTap,
  justTaken,
  minuteOptions,
  withPart,
} from "@/lib/taken-when";

const now = new Date(2026, 11, 29, 18, 42);

describe("Só quando precisar: dia e hora em listas", () => {
  it("há 1 hora; depois da meia-noite volta para ontem", () => {
    expect(agoKey(60, now)).toBe("2026-12-29T17:42");
    expect(agoKey(60, new Date(2026, 11, 29, 0, 20))).toBe("2026-12-28T23:20");
  });
  it("troca uma parte só e nunca passa de agora", () => {
    expect(withPart("2026-12-29T17:00", { hour: "09" }, now)).toBe("2026-12-29T09:00");
    expect(withPart("2026-12-29T17:55", { hour: "18" }, now)).toBe("2026-12-29T18:42");
    expect(withPart("2026-12-28T23:10", { day: "2026-12-29" }, now)).toBe("2026-12-29T18:42");
  });
  it("dias: hoje, ontem, a última semana e o da anotação antiga", () => {
    const d = dayOptions("2026-12-29T17:00", now);
    expect(d.map((x) => x.label).slice(0, 3)).toEqual(["Hoje", "Ontem", "Domingo, 27/12"]);
    expect(d).toHaveLength(8);
    expect(dayOptions("2026-12-01T10:00", now).at(-1)?.value).toBe("2026-12-01");
    // Respondeu hoje uma dose antiga: o dia da dose também aparece.
    expect(dayOptions("2026-12-29T17:00", now, "2026-12-10").at(-1)?.value).toBe("2026-12-10");
  });
  it("fica marcado por 1 hora; toque duplo não desmarca", () => {
    expect(justTaken("2026-12-29T18:42", now)).toBe(true);
    expect(justTaken("2026-12-29T17:43", now)).toBe(true);
    expect(justTaken("2026-12-29T17:42", now)).toBe(false);
    expect(justTaken(undefined, now)).toBe(false);
    expect(isDoubleTap(1000, 1400)).toBe(true);
    expect(isDoubleTap(1000, 2000)).toBe(false);
    expect(isDoubleTap(undefined, 1)).toBe(false);
  });
  it("horas e minutos que ainda não chegaram não aparecem", () => {
    expect(hourOptions("2026-12-29T17:00", now).at(-1)).toBe("18");
    expect(hourOptions("2026-12-28T17:00", now)).toHaveLength(24);
    expect(minuteOptions("2026-12-29T18:37", now).slice(-2)).toEqual(["37", "40"]);
    expect(minuteOptions("2026-12-28T18:00", now)).toHaveLength(12);
  });
});
