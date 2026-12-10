import { describe, expect, it } from "vitest";
import {
  byDoctor,
  doctorKey,
  gaps,
  parseNotes,
  returnDateFrom,
  serializeNotes,
  spanText,
  suggestions,
  type Appt,
} from "@/lib/appointments";

const NOW = new Date(2026, 11, 10, 9, 0);
const ap = (id: string, doctor: string, iso: string, notes: string | null = null): Appt => ({
  id,
  doctor,
  specialty: null,
  place: null,
  starts_at: new Date(iso).toISOString(),
  questions: [],
  notes,
});

describe("consultas: observação na coluna notes", () => {
  it("lê texto antigo e grava/relê o formato novo", () => {
    expect(parseNotes("levar raio-x")).toEqual({ obs: "levar raio-x", tags: [] });
    expect(parseNotes(null)).toEqual({ obs: "", tags: [] });
    const s = serializeNotes({ obs: "x", tags: ["Ir em jejum"], after: { said: "ok", at: "t" } });
    expect(parseNotes(s)).toEqual({
      obs: "x",
      tags: ["Ir em jejum"],
      after: { said: "ok", at: "t" },
    });
    expect(serializeNotes({ obs: " ", tags: [] })).toBeNull();
  });
  it("retorno calculado a partir do dia da consulta", () => {
    expect(returnDateFrom("2026-01-31T10:00:00", "30 dias")).toBe("2026-03-02");
    expect(returnDateFrom("2026-01-31T10:00:00", "1 ano")).toBe("2027-01-31");
    expect(returnDateFrom("2026-08-31T10:00:00", "6 meses")).toBe("2027-02-28");
  });
});

describe("consultas: tempo entre consultas e por médico", () => {
  const list = [
    ap("a", "Dra. Ana", "2026-01-10T10:00"),
    ap("b", "Dr. João", "2026-02-10T10:00"),
    ap("c", "dra ana", "2026-04-10T10:00"),
    ap("d", "Dra Ana", "2026-12-20T10:00"),
  ];
  it("mesmo médico mesmo escrito diferente", () => {
    expect(doctorKey("Dra. Ana")).toBe(doctorKey("dra ana"));
  });
  it("dias desde a anterior", () => {
    const g = gaps(list);
    expect(g["b"]).toEqual({ any: 31 });
    expect(g["c"]?.sameDoctor).toBe(90);
  });
  it("média por médico, última e próxima", () => {
    const ana = byDoctor(list, NOW).find((d) => d.key === doctorKey("Ana"));
    expect(ana?.total).toBe(3);
    expect(ana?.next?.id).toBe("d");
    expect(ana?.last?.id).toBe("c");
    expect(ana?.avgDays).toBe(172);
  });
  it("texto do tempo", () => {
    expect(spanText(45)).toBe("45 dias");
    expect(spanText(92)).toBe("3 meses");
    expect(spanText(430)).toBe("1 ano e 2 meses");
  });
});

describe("consultas: sugestões automáticas", () => {
  it("preparar, anotar, retorno vencido, mais de 1 ano e perguntas", () => {
    const venc = serializeNotes({
      obs: "",
      tags: [],
      after: { returnDate: "2026-11-30", at: "x" },
    });
    const list = [
      ap("old", "Dr. Pele", "2025-06-01T10:00"),
      ap("ret", "Dr. Coração", "2026-08-30T10:00", venc),
      ap("rec", "Dra. Olhos", "2026-12-01T10:00"),
      ap("next", "Dra. Geral", "2026-12-14T10:00"),
    ];
    const sym = [
      { symptom: "Dor de cabeça", intensity: 5, logged_at: "2026-12-01T10:00:00Z" },
      { symptom: "Dor de cabeça", intensity: 8, logged_at: "2026-12-05T10:00:00Z" },
      { symptom: "Estou bem", intensity: null, logged_at: "2026-12-06T10:00:00Z" },
    ];
    const s = suggestions(list, sym, NOW);
    const kinds = s.map((x) => x.kind);
    expect(kinds).toContain("prepare");
    expect(s.find((x) => x.kind === "annotate")?.appt.id).toBe("rec");
    expect(s.find((x) => x.kind === "return_due")).toMatchObject({ overdue: true });
    expect(s.find((x) => x.kind === "long_time")?.appt.id).toBe("old");
    const q = s.find((x) => x.kind === "question");
    expect(q && q.kind === "question" && q.target?.id).toBe("next");
  });
});
