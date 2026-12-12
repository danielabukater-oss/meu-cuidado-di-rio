import { beforeEach, describe, expect, it } from "vitest";
import { addSkipped, readSkipped, writeSkipped } from "@/lib/late-skip";
import { bloodLongLabel, EMPTY_HEALTH, heightOf } from "@/lib/health-profile";
import { saveHeight } from "@/lib/health-history";

beforeEach(() => localStorage.clear());

describe("Agenda: Pular dose sem resposta", () => {
  it("guarda no celular e limpa as antigas", () => {
    const keep = (k: string) => (k.split("|")[1] ?? "").slice(0, 10) >= "2026-12-05";
    const l = addSkipped(
      ["m1|2026-12-01T08:00", "m1|2026-12-10T08:00"],
      "m2|2026-12-11T20:00",
      keep,
    );
    expect(l).toEqual(["m1|2026-12-10T08:00", "m2|2026-12-11T20:00"]);
    writeSkipped(l);
    expect(readSkipped()).toEqual(l);
  });
});

describe("Perfil: altura e tipo sanguíneo", () => {
  it("altura do banco ou do celular", () => {
    expect(heightOf({ height_cm: 168 })).toBe(168);
    expect(heightOf(null)).toBeNull();
    saveHeight(160);
    expect(heightOf({ height_cm: null })).toBe(160);
  });
  it("tipo sanguíneo com Rh por extenso", () => {
    expect(bloodLongLabel({ ...EMPTY_HEALTH, blood_type: "O", rh: "-" })).toBe("O- (negativo)");
    expect(bloodLongLabel({ ...EMPTY_HEALTH, blood_type: "A", rh: "+" })).toBe("A+ (positivo)");
    expect(bloodLongLabel(EMPTY_HEALTH)).toBeNull();
  });
});
