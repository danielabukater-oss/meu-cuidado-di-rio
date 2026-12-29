import { describe, expect, it } from "vitest";
import {
  NO_PICKS,
  citiesOf,
  filterDoctors,
  joinPlace,
  sectionsBy,
  splitPlace,
} from "@/lib/doctor-place";

const D = (name: string, specialty: string | null, place: string | null) => ({
  id: name,
  name,
  specialty,
  place,
  phone: null,
});

describe("cidade e estado do médico", () => {
  it("separa e junta sem perder nada", () => {
    for (const t of [
      "Rua das Flores, 10, Sorocaba - SP",
      "Sorocaba - SP",
      "Rua das Flores, 10",
      "SP",
      "",
    ])
      expect(joinPlace(splitPlace(t))).toBe(t);
    expect(splitPlace("Av. Paulista, 1000, São Paulo/SP")).toEqual({
      street: "Av. Paulista, 1000",
      city: "São Paulo",
      uf: "SP",
    });
    expect(splitPlace("Rua das Flores - SP")).toEqual({
      street: "Rua das Flores",
      city: "",
      uf: "SP",
    });
    // "de" não é estado; cidade já usada é reconhecida sem o estado.
    expect(splitPlace("Clínica Mãe de Deus, sala de").uf).toBe("");
    expect(splitPlace("Rua X, sorocaba", [{ city: "Sorocaba", uf: "SP" }])).toEqual({
      street: "Rua X",
      city: "Sorocaba",
      uf: "SP",
    });
  });

  const list = [
    D("Ana", "Cardiologista", "Rua A, Sorocaba - SP"),
    D("Bia", "Pediatra", "Sorocaba - SP"),
    D("Caio", "cardiologia", "Campinas - SP"),
    D("Davi", null, null),
    D("Eva", "Dentista", "Curitiba - PR"),
  ];
  const names = (x: { name: string }[]) => x.map((d) => d.name);

  it("filtra por várias opções e cruza especialidade com cidade", () => {
    expect(names(filterDoctors(list, NO_PICKS))).toHaveLength(5);
    const cp = { ...NO_PICKS, especialidade: ["cardiologista", "pediatra"] };
    expect(names(filterDoctors(list, cp))).toEqual(["Ana", "Bia", "Caio"]);
    const sor = sectionsBy(list, "cidade").find((s) => s.label === "Sorocaba - SP")!.key;
    expect(names(filterDoctors(list, { ...cp, cidade: [sor] }))).toEqual(["Ana", "Bia"]);
    expect(names(filterDoctors(list, { ...NO_PICKS, uf: ["pr"] }))).toEqual(["Eva"]);
  });

  it("organiza por cidade ou estado, com os sem cidade no fim", () => {
    expect(sectionsBy(list, "cidade").map((s) => [s.label, names(s.doctors)])).toEqual([
      ["Campinas - SP", ["Caio"]],
      ["Curitiba - PR", ["Eva"]],
      ["Sorocaba - SP", ["Ana", "Bia"]],
      ["Sem cidade", ["Davi"]],
    ]);
    expect(sectionsBy(list, "uf").map((s) => s.label)).toEqual(["PR", "SP", "Sem estado"]);
    expect(citiesOf(list)[0]).toMatchObject({ city: "Sorocaba", uf: "SP" });
  });
});
