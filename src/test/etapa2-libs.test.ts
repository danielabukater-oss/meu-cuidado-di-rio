import { describe, it, expect } from "vitest";
import { parseVoice, parseTime, classifyEmergency, describeIntent } from "@/lib/voice-parser";
import { whatsappLink, telLink, buildIcs } from "@/lib/phone-links";
import {
  groupsForDay,
  nextGroup,
  shouldAlertFamily,
  stockDaysLeft,
  rruleFor,
  type Medication,
} from "@/lib/med-schedule";

describe("voz", () => {
  it("entende horários", () => {
    expect(parseTime("bota alarme às 8 da manhã")).toEqual({ hour: 8, minute: 0 });
    expect(parseTime("às oito e meia da noite")).toEqual({ hour: 20, minute: 30 });
    expect(parseTime("lembrete 14:15")).toEqual({ hour: 14, minute: 15 });
    expect(parseTime("meio-dia")).toEqual({ hour: 12, minute: 0 });
  });
  it("alarme, remédio, atividade e sintoma", () => {
    expect(parseVoice("Bota alarme para mim às 9 horas").kind).toBe("alarm");
    expect(parseVoice("já tomei").kind).toBe("took_medicine");
    expect(parseVoice("marcar caminhada amanhã às 7")).toMatchObject({
      kind: "activity",
      activity: "caminhada",
      dayOffset: 1,
      hour: 7,
    });
    expect(parseVoice("estou com dor de cabeça forte")).toMatchObject({
      kind: "symptom",
      symptom: "dor de cabeca",
      intensity: 7,
    });
  });
  it("classifica emergência", () => {
    expect(classifyEmergency("estou com dor no peito")).toBe("maxima");
    expect(classifyEmergency("eu caí no banheiro")).toBe("alta");
    expect(classifyEmergency("estou passando mal")).toBe("media");
  });
  it("descreve para confirmar", () => {
    expect(describeIntent({ kind: "alarm", hour: 8, minute: 30 })).toBe("Colocar alarme às 8h30");
  });
});

describe("celular", () => {
  it("whatsapp e telefone", () => {
    expect(whatsappLink("(15) 99876-5432", "oi")).toBe("https://wa.me/5515998765432?text=oi");
    expect(telLink("192")).toBe("tel:192");
  });
  it("gera .ics com alarme e repetição", () => {
    const ics = buildIcs([
      {
        uid: "x",
        title: "Remédios, café",
        start: new Date(2026, 11, 10, 8, 0),
        rrule: "FREQ=DAILY",
        alarmsMin: [0],
      },
    ]);
    expect(ics).toContain("DTSTART:20261210T080000");
    expect(ics).toContain("RRULE:FREQ=DAILY");
    expect(ics).toContain("SUMMARY:Remédios\\, café");
    expect(ics).toContain("TRIGGER:-PT0M");
  });
});

describe("remédios agrupados", () => {
  const base = { dosage: "50 mg", pills: 1, startDate: "2026-12-01" };
  const meds: Medication[] = [
    {
      ...base,
      id: "a",
      name: "Losartana",
      times: ["08:00", "20:00"],
      frequency: { type: "daily" },
    },
    { ...base, id: "b", name: "AAS", times: ["08:00"], frequency: { type: "daily" }, stock: 6 },
    {
      ...base,
      id: "c",
      name: "Vitamina D",
      times: ["08:00"],
      frequency: { type: "weekdays", days: [0] },
    },
  ];
  const qui = new Date(2026, 11, 10, 7, 0); // quinta

  it("agrupa por horário com rótulo", () => {
    const g = groupsForDay(meds, qui);
    expect(g.map((x) => [x.time, x.label, x.items.length])).toEqual([
      ["08:00", "Café da manhã", 2],
      ["20:00", "Jantar", 1],
    ]);
  });
  it("próximo grupo e aviso ao familiar após 30 min", () => {
    const g = nextGroup(meds, qui)!;
    expect(g.time).toBe("08:00");
    expect(shouldAlertFamily(g, new Date(2026, 11, 10, 8, 29))).toBe(false);
    expect(shouldAlertFamily(g, new Date(2026, 11, 10, 8, 31))).toBe(true);
    const done = nextGroup(meds, new Date(2026, 11, 10, 9, 0), [
      { medicationId: "a", scheduledFor: "2026-12-10T08:00", status: "taken" },
      { medicationId: "b", scheduledFor: "2026-12-10T08:00", status: "taken" },
    ])!;
    expect(done.time).toBe("20:00");
  });
  it("estoque e calendário", () => {
    expect(stockDaysLeft(meds[1]!)).toBe(6);
    expect(rruleFor({ type: "weekdays", days: [1, 3] }, "2027-01-31")).toBe(
      "FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20270131T235959",
    );
  });
});
