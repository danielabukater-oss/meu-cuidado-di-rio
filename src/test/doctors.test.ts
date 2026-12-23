import { describe, expect, it } from "vitest";
import { doctorOptions, findDoctor, groupDoctors, withDoctor, type Doctor } from "@/lib/doctors";
import type { Appt } from "@/lib/appointments";

const D = (
  id: string,
  name: string,
  specialty: string | null,
  place: string | null = null,
): Doctor => ({ id, name, specialty, place, phone: null });
const A = (doctor: string, specialty: string | null, starts_at: string): Appt =>
  ({
    id: starts_at,
    doctor,
    specialty,
    place: null,
    starts_at,
    questions: [],
    notes: null,
  }) as Appt;

describe("médicos cadastrados", () => {
  const saved = [
    D("1", "Dr. Carlos Silva", "Cardiologista", "Rua das Flores"),
    D("2", "Dra. Ana", "Geriatra"),
  ];
  it("junta com os das consultas, sem repetir", () =>
    expect(
      doctorOptions(saved, [
        A("carlos silva", null, "2026-01-01"),
        A("Dentista", "Dentista", "2026-02-01"),
      ]).map((d) => d.name),
    ).toEqual(["Dra. Ana", "Dr. Carlos Silva", "Dentista"]));
  it("agrupa por especialidade, mesmo escrita de outro jeito", () => {
    const g = groupDoctors([
      ...saved,
      D("3", "Dr. Paulo", "cardiologia"),
      D("4", "Dr. Zé", null),
      D("5", "Dra. Bia", "cirurgia vascular"),
    ]);
    expect(g.map((x) => [x.label, x.doctors.map((d) => d.id)])).toEqual([
      ["Cardiologista", ["1", "3"]],
      ["Cirurgia vascular", ["5"]],
      ["Geriatra", ["2"]],
      ["Sem especialidade", ["4"]],
    ]);
  });
  it("acha pelo primeiro nome, só quando não há dúvida", () => {
    expect(findDoctor("doutor Carlos", saved)?.id).toBe("1");
    expect(
      findDoctor("doutor Carlos", [...saved, D("3", "Dr. Carlos Lima", null)]),
    ).toBeUndefined();
  });
  it("completa o que a voz entendeu", () => {
    expect(withDoctor({ doctor: "Dr. Carlos", date: "2026-12-24" }, saved)).toEqual({
      doctor: "Dr. Carlos Silva",
      specialty: "Cardiologista",
      place: "Rua das Flores",
      date: "2026-12-24",
    });
    expect(
      withDoctor({ doctor: "Cardiologista", specialty: "Cardiologista" }, saved)["doctor"],
    ).toBe("Dr. Carlos Silva");
    expect(withDoctor({ doctor: "Dr. Paulo" }, saved)).toEqual({ doctor: "Dr. Paulo" });
  });
});
