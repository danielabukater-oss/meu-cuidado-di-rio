import { doseText, newestFirst, stillToday, takenAt, type DoseEntry } from "@/lib/med-doses";
import { describe, expect, it } from "vitest";
import {
  answerText,
  buildDoses,
  byDay,
  byMed,
  filterDoses,
  isLate,
  slotsOf,
  stateOf,
  summarize,
} from "@/lib/med-doses";
import { dosesByMed } from "@/lib/med-doses";
import { medReportPdf, medReportText, medReportXlsx, reportable } from "@/lib/med-report";
import { stockDelta } from "@/lib/meds-data";
import type { DoseLog, Medication } from "@/lib/med-schedule";

const med = (id: string, name: string, times: string[], extra: Partial<Medication> = {}) =>
  ({
    id,
    name,
    dosage: "50 mg",
    pills: 1,
    purpose: "pressão",
    photoUrl: null,
    times,
    frequency: { type: "daily" },
    startDate: "2026-01-01",
    endDate: null,
    stock: null,
    active: true,
    ...extra,
  }) as Medication;

// Sexta, 11/12/2026, 10h (horário local)
const NOW = new Date(2026, 11, 11, 10, 0);
const iso = (y: number, mo: number, d: number, h: number, mi = 0) =>
  new Date(y, mo - 1, d, h, mi).toISOString();

const losartana = med("a", "Losartana", ["08:00", "20:00"]);
const metformina = med("b", "Metformina", ["08:00"]);

describe("situação de cada dose", () => {
  it("sem resposta: hoje = Pendente, dia que já passou = Não respondido", () => {
    expect(stateOf(undefined, "2026-12-11T08:00", "2026-12-11")).toBe("pending");
    expect(stateOf(undefined, "2026-12-10T20:00", "2026-12-11")).toBe("missed");
    expect(stateOf("snoozed", "2026-12-10T20:00", "2026-12-11")).toBe("missed");
    expect(stateOf("missed", "2026-12-10T20:00", "2026-12-11")).toBe("missed");
    expect(stateOf("skipped", "2026-12-10T20:00", "2026-12-11")).toBe("skipped");
    expect(stateOf("taken", "2026-12-12T08:00", "2026-12-11")).toBe("taken");
  });

  it("virada do dia: a mesma dose sem resposta passa de Pendente para Não respondido", () => {
    const antes = buildDoses([metformina], [], "2026-12-11", "2026-12-11", NOW);
    expect(antes[0]?.state).toBe("pending");
    const depois = buildDoses(
      [metformina],
      [],
      "2026-12-11",
      "2026-12-11",
      new Date(2026, 11, 12, 0, 1),
    );
    expect(depois[0]?.state).toBe("missed");
  });

  it("resposta tardia guarda a data da dose e marca 'tardia'", () => {
    expect(isLate("2026-12-10T20:00", iso(2026, 12, 10, 23, 50))).toBe(false);
    expect(isLate("2026-12-10T20:00", iso(2026, 12, 11, 9, 5))).toBe(true);
    const logs: DoseLog[] = [
      {
        medicationId: "a",
        scheduledFor: "2026-12-10T20:00",
        status: "taken",
        recordedAt: iso(2026, 12, 11, 9, 5),
      },
    ];
    const d = buildDoses([losartana], logs, "2026-12-10", "2026-12-10", NOW).find(
      (x) => x.time === "20:00",
    )!;
    expect(d.date).toBe("2026-12-10");
    expect(d.state).toBe("taken");
    expect(d.late).toBe(true);
    expect(answerText(d)).toBe("11/12 às 09h05 (tardia)");
  });

  it("não duplica: uma dose por remédio e horário, mesmo com registro repetido", () => {
    const logs: DoseLog[] = [
      { medicationId: "a", scheduledFor: "2026-12-11T08:00", status: "skipped" },
      { medicationId: "a", scheduledFor: "2026-12-11T08:00", status: "taken" },
    ];
    const ds = buildDoses([losartana, metformina], logs, "2026-12-11", "2026-12-11", NOW);
    expect(ds.filter((d) => d.medId === "a" && d.time === "08:00")).toHaveLength(1);
    expect(ds.find((d) => d.medId === "a" && d.time === "08:00")?.state).toBe("taken");
  });

  it("dose futura não entra na adesão; 'não respondido' é separado de 'não tomado'", () => {
    const logs: DoseLog[] = [
      { medicationId: "a", scheduledFor: "2026-12-10T08:00", status: "taken" },
      { medicationId: "b", scheduledFor: "2026-12-10T08:00", status: "skipped" },
      // 10/12 20h: Losartana sem resposta → Não respondido
      { medicationId: "a", scheduledFor: "2026-12-11T08:00", status: "taken" },
    ];
    const ds = buildDoses([losartana, metformina], logs, "2026-12-10", "2026-12-11", NOW);
    const s = summarize(ds);
    // Previstas até agora: 10/12 (3) + 11/12 às 8h (2). Hoje 20h é futura.
    expect(s.taken).toBe(2);
    expect(s.skipped).toBe(1);
    expect(s.missed).toBe(1);
    expect(s.pending).toBe(1); // Metformina de hoje 8h, ainda no prazo
    expect(s.expected).toBe(4);
    expect(s.adherence).toBe(50);
    expect(s.skippedPct).toBe(25);
    expect(s.missedPct).toBe(25);
  });

  it("agrupa por horário, por dia e por remédio, e filtra", () => {
    const ds = buildDoses([losartana, metformina], [], "2026-12-09", "2026-12-11", NOW);
    expect(slotsOf(ds.filter((d) => d.date === "2026-12-11")).map((s) => s.label)).toEqual([
      "Café da manhã",
      "Jantar",
    ]);
    expect(byDay(ds).map((d) => d.date)).toEqual(["2026-12-11", "2026-12-10", "2026-12-09"]);
    expect(byMed(ds).map((m) => m.name)).toEqual(["Losartana", "Metformina"]);
    expect(filterDoses(ds, { medIds: ["b"] }).every((d) => d.medId === "b")).toBe(true);
    expect(filterDoses(ds, { states: ["missed"] }).every((d) => d.state === "missed")).toBe(true);
  });

  it("remédio desativado continua no histórico pelo que foi anotado", () => {
    const off = { ...metformina, active: false };
    const logs: DoseLog[] = [
      { medicationId: "b", scheduledFor: "2026-12-09T08:00", status: "taken" },
    ];
    const ds = buildDoses([off], logs, "2026-12-09", "2026-12-11", NOW);
    expect(ds).toHaveLength(1);
    expect(ds[0]?.state).toBe("taken");
  });
});

describe("estoque só muda quando a resposta muda", () => {
  it("desconta ao tomar, devolve ao corrigir e não desconta duas vezes", () => {
    expect(stockDelta(undefined, "taken", 1)).toBe(-1);
    expect(stockDelta("taken", "taken", 1)).toBe(0);
    expect(stockDelta("taken", "skipped", 2)).toBe(2);
    expect(stockDelta("skipped", "taken", 0.5)).toBe(-0.5);
    expect(stockDelta("missed", "skipped", 1)).toBe(0);
  });
});

describe("relatório para o médico", () => {
  const logs: DoseLog[] = [
    { medicationId: "a", scheduledFor: "2026-12-10T08:00", status: "taken" },
    { medicationId: "b", scheduledFor: "2026-12-10T08:00", status: "skipped" },
  ];
  const doses = reportable(
    buildDoses([losartana, metformina], logs, "2026-12-10", "2026-12-11", NOW),
  );
  const input = {
    person: "Maria Silva",
    from: "2026-12-10",
    to: "2026-12-11",
    doses,
    medNames: [],
    states: [],
    now: NOW,
  };
  it("não inclui doses futuras", () => {
    expect(doses.some((d) => d.future)).toBe(false);
  });
  it("gera PDF, Excel e texto com adesão separando não tomado e sem resposta", () => {
    const pdf = new TextDecoder("latin1").decode(medReportPdf(input));
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    expect(pdf).toContain("Paciente: Maria Silva");
    expect(pdf).toContain("Resumo por medicamento");
    // Mês a mês, com o que não foi tomado separado do que ficou sem registro.
    expect(pdf).toContain("M\\352s a m\\352s");
    expect(pdf).toContain("Sem registro \\(ningu\\351m respondeu\\)");
    const xlsx = medReportXlsx(input);
    expect(xlsx[0]).toBe(0x50); // ZIP
    const txt = medReportText(input);
    expect(txt).toContain("Não tomadas (a pessoa informou): 1");
    expect(txt).toContain("Sem registro (ninguém respondeu): 1");
    expect(txt).toContain("Adesão (tomadas ÷ previstas): 33,3%");
  });
});

describe("próximos dias por remédio", () => {
  it("cada remédio uma vez, com todos os horários em ordem", () => {
    const d = (medId: string, time: string) =>
      ({ medId, name: medId, dosage: "1 mg", pills: 1, time }) as Parameters<
        typeof dosesByMed
      >[0][number];
    expect(
      dosesByMed([d("b", "20:00"), d("a", "14:00"), d("b", "08:00"), d("a", "06:00")]).map((m) => [
        m.name,
        m.times,
      ]),
    ).toEqual([
      ["a", ["06:00", "14:00"]],
      ["b", ["08:00", "20:00"]],
    ]);
  });
});

describe("o que fica no Registro de hoje", () => {
  it("respondida que já passou sai; sem resposta e a que vai chegar ficam", () => {
    const d = (time: string, state: DoseEntry["state"]) => ({ time, state }) as DoseEntry;
    const xs = [
      d("02:00", "taken"),
      d("10:00", "pending"),
      d("13:00", "skipped"),
      d("21:00", "skipped"),
    ];
    expect(stillToday(xs, "20:04").map((x) => x.time)).toEqual(["10:00", "21:00"]);
    expect(stillToday(xs, "21:00").map((x) => x.time)).toEqual(["10:00"]);
  });
});

describe("histórico: hora em que tomou, do mais recente ao mais antigo", () => {
  const d = (name: string, time: string, x: Partial<DoseEntry> = {}) =>
    ({
      name,
      time,
      date: "2026-12-31",
      state: "taken",
      answeredAt: null,
      asNeeded: false,
      ...x,
    }) as DoseEntry;
  const iso = (s: string) => new Date(s).toISOString();
  it("vale a hora da resposta; quem não tomou fica com a prevista", () => {
    const list = [
      d("A", "08:00", { answeredAt: iso("2026-12-31T11:20:00") }),
      d("B", "10:00", { answeredAt: iso("2026-12-31T10:05:00") }),
      d("C", "13:40", { asNeeded: true }),
      d("D", "12:00", { state: "skipped", answeredAt: iso("2026-12-31T20:00:00") }),
      d("E", "07:00", { answeredAt: iso("2027-01-01T06:30:00") }),
    ];
    expect(newestFirst(list).map((x) => x.name)).toEqual(["E", "C", "D", "A", "B"]);
    expect(takenAt(list[0]!)).toEqual({ time: "11:20", day: null, planned: "08:00" });
    expect(takenAt(list[2]!)).toEqual({ time: "13:40", day: null, planned: null });
    expect(takenAt(list[3]!)).toEqual({ time: null, day: null, planned: "12:00" });
    expect(takenAt(list[4]!)).toEqual({ time: "06:30", day: "2027-01-01", planned: "07:00" });
  });
});

describe("dose em palavras", () => {
  it("gotas e ml não viram comprimido", () => {
    expect(doseText("2 gotas", 1)).toBe("2 gotas");
    expect(doseText("8 ml", 1)).toBe("8 ml");
    expect(doseText("50 mg", 1)).toBe("50 mg · 1 comprimido");
    expect(doseText("50 mg", 0.5)).toBe("50 mg · 0,5 comprimidos");
    expect(doseText("", 2)).toBe("2 comprimidos");
  });
});
