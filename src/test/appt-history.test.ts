import { describe, expect, it } from "vitest";
import { serializeNotes, type Appt } from "@/lib/appointments";
import {
  apptLine,
  apptSummary,
  apptsByDay,
  apptsOfView,
  byMonth,
  doctorChips,
  filterDoctors,
  specialtyGroups,
} from "@/lib/appt-history";
import { dayYearTitle } from "@/lib/med-doses";

const NOW = new Date(2026, 11, 11, 12);
const ap = (id: string, doctor: string, at: string, after?: object): Appt => ({
  id,
  doctor,
  specialty: null,
  place: null,
  starts_at: new Date(at).toISOString(),
  questions: [],
  notes: after ? serializeNotes({ obs: "", tags: [], after: { at: at, ...after } }) : null,
});
const all = [
  ap("1", "Dra. Ana", "2026-10-05T09:00", {
    done: true,
    said: "Caminhar todo dia",
    returnIn: "2 meses",
    price: 200,
  }),
  ap("2", "Dr. Bruno", "2026-11-20T10:00", { done: false }),
  ap("3", "dra ana", "2026-12-08T09:00"),
  ap("4", "Dr. Bruno", "2026-12-20T15:00"),
  ap("5", "Dra. Ana", "2027-01-10T09:00"),
];

describe("histórico de consultas", () => {
  it("Registros (mais recente primeiro) e Agendadas (mais perto primeiro)", () => {
    expect(apptsOfView(all, "registros", NOW).map((a) => a.id)).toEqual(["3", "2", "1"]);
    expect(apptsOfView(all, "agendadas", NOW).map((a) => a.id)).toEqual(["4", "5"]);
  });
  it("filtro por médico junta nomes escritos diferente", () => {
    const reg = apptsOfView(all, "registros", NOW);
    expect(doctorChips(reg)).toEqual([
      { key: "ana", label: "dra ana", n: 2 },
      { key: "bruno", label: "Dr. Bruno", n: 1 },
    ]);
    expect(filterDoctors(reg, ["ana"]).map((a) => a.id)).toEqual(["3", "1"]);
    expect(filterDoctors(reg, [])).toHaveLength(3);
  });
  it("dia a dia: junta as do mesmo dia e mostra o ano quando não é o atual", () => {
    const same = [
      ap("a", "Dra. Ana", "2026-12-08T15:00"),
      ap("b", "Dr. Bruno", "2026-12-08T09:00"),
    ];
    const days = apptsByDay([...same, ap("c", "Dra. Ana", "2026-10-05T09:00")]);
    expect(days.map((d) => [d.day, d.items.map((a) => a.id)])).toEqual([
      ["2026-12-08", ["a", "b"]],
      ["2026-10-05", ["c"]],
    ]);
    expect(dayYearTitle("2026-12-08", "2026-12-20")).toBe("Terça, 08/12");
    expect(dayYearTitle("2026-12-08", "2027-01-01")).toBe("Terça, 08/12/2026");
  });
  it("meses e linha curta", () => {
    const g = byMonth(apptsOfView(all, "registros", NOW));
    expect(g.map((x) => x.title)).toEqual([
      "Dezembro de 2026",
      "Novembro de 2026",
      "Outubro de 2026",
    ]);
    expect(apptLine(all[0]!)).toBe("Caminhar todo dia · Retorno em 2 meses");
    expect(apptLine(all[1]!)).toBe("Não foi realizada.");
    expect(apptLine(all[2]!)).toBe("");
  });
  it("resumo", () => {
    const r = apptSummary(apptsOfView(all, "registros", NOW), "registros", NOW);
    expect(r[0]).toBe("3 consultas: 1 realizada, 1 não realizada, 1 esperando registro.");
    expect(r.some((t) => t.startsWith("Última realizada: Dra. Ana, há"))).toBe(true);
    const ag = apptSummary(apptsOfView(all, "agendadas", NOW), "agendadas", NOW);
    expect(ag[0]).toBe("2 consultas marcadas.");
    expect(ag[1]).toBe("A próxima é com Dr. Bruno em 9 dias.");
  });
});

describe("especialidades do histórico", () => {
  it("junta grafias, usa o cadastro e só mostra quem tem consulta", () => {
    const list = [
      { ...ap("1", "Dra. Ana", "2026-10-05T09:00"), specialty: "cardiologia" },
      { ...ap("2", "Dr. Caio", "2026-10-06T09:00"), specialty: "Cardiologista" },
      ap("3", "Dr. Bruno", "2026-10-07T09:00"),
      ap("4", "Dra. Ana", "2026-10-08T09:00"),
      ap("5", "Dr. Zé", "2026-10-09T09:00"),
    ];
    const doc = (name: string, specialty: string) => ({
      id: name,
      name,
      specialty,
      place: null,
      phone: null,
    });
    expect(
      specialtyGroups(list, [doc("Dr. Bruno", "Dentista"), doc("Dra. Nova", "Geriatra")]).map(
        (g) => [g.label, g.n],
      ),
    ).toEqual([
      ["Cardiologista", 3],
      ["Dentista", 1],
      ["Sem especialidade", 1],
    ]);
  });
});
