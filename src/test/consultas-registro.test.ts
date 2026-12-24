import { kindOf, onWeekday, toggleItem } from "@/lib/appointments";
import { describe, expect, it } from "vitest";
import {
  defaultKind,
  findSameVisit,
  history,
  paidText,
  parseMoney,
  registered,
  registeredDoctors,
  serializeNotes,
  upcoming,
  visitStatus,
  type AfterVisit,
  type Appt,
} from "@/lib/appointments";
import { apptsReport } from "@/lib/reports";
import { parsePastDate } from "@/lib/voice-tools";

const NOW = new Date(2026, 11, 10, 9, 0);
const reg = (after: Omit<AfterVisit, "at">) =>
  serializeNotes({ obs: "", tags: [], after: { ...after, at: "t" } });
const ap = (id: string, doctor: string, iso: string, notes: string | null = null): Appt => ({
  id,
  doctor,
  specialty: "Cardiologia",
  place: null,
  starts_at: new Date(iso).toISOString(),
  questions: [],
  notes,
});

const list = [
  ap("futura", "Dra. Ana", "2026-12-20T10:00"),
  ap("pendente", "Dra. Ana", "2026-12-01T10:00"),
  ap(
    "feita",
    "Dr. Bruno",
    "2026-11-10T14:00",
    reg({ done: true, kind: "primeira", price: 250, paid: true }),
  ),
  ap("faltou", "dra ana", "2026-10-05T08:00", reg({ done: false })),
];

describe("registrar consulta: Próximas, Histórico e Por médico", () => {
  it("data passada sem resposta fica pendente (não conta como realizada)", () => {
    expect(visitStatus(list[1] as Appt, NOW)).toBe("pendente");
    expect(visitStatus(list[2] as Appt, NOW)).toBe("realizada");
    expect(visitStatus(list[3] as Appt, NOW)).toBe("nao_realizada");
    expect(visitStatus(list[0] as Appt, NOW)).toBe("proxima");
  });

  it("separa Próximas e Histórico sem repetir consulta", () => {
    const next = upcoming(list, NOW).map((a) => a.id);
    const past = history(list, NOW).map((a) => a.id);
    expect(next).toEqual(["futura"]);
    expect(past).toEqual(["faltou", "feita", "pendente"]); // ordem cronológica
    expect(next.filter((id) => past.includes(id))).toEqual([]);
  });

  it("Por médico mostra só as registradas e junta o mesmo médico escrito diferente", () => {
    expect(registered(list).map((a) => a.id)).toEqual(["faltou", "feita"]);
    expect(registered(list, "Dra Ana").map((a) => a.id)).toEqual(["faltou"]);
    expect(registeredDoctors(list).map((d) => [d.doctor, d.total])).toEqual([
      ["Dr. Bruno", 1],
      ["dra ana", 1],
    ]);
  });

  it("tipo: retorno quando já houve consulta com o mesmo médico", () => {
    expect(
      defaultKind(list, "Dra. Ana", new Date("2026-12-20T10:00").toISOString(), "futura"),
    ).toBe("retorno");
    expect(defaultKind(list, "Dr. Carlos", NOW.toISOString())).toBe("primeira");
  });

  it("não duplica: acha a consulta do mesmo médico no mesmo dia", () => {
    expect(findSameVisit(list, "dra. ana", "2026-12-01")?.id).toBe("pendente");
    expect(findSameVisit(list, "dra. ana", "2026-12-01", "pendente")).toBeUndefined();
    expect(findSameVisit(list, "Dr. Bruno", "2026-12-01")).toBeUndefined();
  });

  it("valor é opcional e aceita o jeito brasileiro", () => {
    expect(parseMoney("150")).toBe(150);
    expect(parseMoney("150,50")).toBe(150.5);
    expect(parseMoney("R$ 1.200,00")).toBe(1200);
    expect(parseMoney("1.200")).toBe(1200);
    expect(parseMoney("")).toBeUndefined();
    expect(paidText(undefined)).toBe("—");
    expect(paidText({ at: "t", price: 250, paid: true })).toContain("250,00");
    expect(paidText({ at: "t", price: 90, paid: false })).toContain("não pago");
  });

  it("relatório conta realizadas, pendentes e total pago", () => {
    const r = apptsReport(list, 90, NOW);
    expect(r.summary.join(" ")).toContain("1 consulta(s) realizada(s)");
    expect(r.summary.join(" ")).toContain("1 consulta(s) passada(s) ainda sem confirmar");
    expect(r.summary.join(" ")).toContain("250,00");
    expect(r.sheets[0]?.rows[0]).toContain("Valor pago");
  });
});

describe("data falada no passado", () => {
  it("entende ontem, dia da semana e dia do mês", () => {
    expect(parsePastDate("ontem", NOW)).toBe("2026-12-09");
    expect(parsePastDate("hoje", NOW)).toBe("2026-12-10");
    expect(parsePastDate("segunda-feira", NOW)).toBe("2026-12-07"); // 10/12/2026 é quinta
    expect(parsePastDate("dia 15", NOW)).toBe("2026-11-15");
    expect(parsePastDate("dia 3", NOW)).toBe("2026-12-03");
    expect(parsePastDate("20 de dezembro", NOW)).toBe("2025-12-20");
    expect(parsePastDate("blá", NOW)).toBeUndefined();
  });
});

describe("retorno na agenda", () => {
  it("guarda o tipo na marcação e o registro vale mais", () => {
    const notes = serializeNotes({ obs: "", tags: [], kind: "retorno" });
    expect(kindOf({ notes })).toBe("retorno");
    expect(kindOf({ notes: null })).toBeUndefined();
  });
  it("fim de semana vira segunda", () => {
    expect(onWeekday("2027-03-20")).toBe("2027-03-22");
    expect(onWeekday("2027-03-21")).toBe("2027-03-22");
    expect(onWeekday("2027-03-23")).toBe("2027-03-23");
  });
  it("resposta pronta entra e sai do texto", () => {
    expect(toggleItem("", "Sangue")).toBe("Sangue");
    expect(toggleItem("Sangue, joelho", "Urina")).toBe("Sangue, joelho, Urina");
    expect(toggleItem("Sangue, Urina", "Sangue")).toBe("Urina");
  });
});
