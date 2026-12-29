import { describe, expect, it } from "vitest";
import type { Appt } from "@/lib/appointments";
import {
  activityAlertSpec,
  apptAlertSpec,
  specGoogleLink,
  vaccineAlertSpec,
} from "@/lib/appt-alert";
import type { VaccineRow, Visit } from "@/lib/vaccines";
import { alarmIcs, alarmIcsUrl, decodeAlarm } from "@/lib/phone-alarm";

const a: Appt = {
  id: "abc-1",
  doctor: "Dr. Carlos",
  specialty: "Cardiologia",
  place: "Rua das Flores, 10",
  starts_at: new Date(2027, 0, 15, 14, 30).toISOString(),
  questions: [],
  notes: null,
};

describe("aviso da consulta no calendário", () => {
  it("vai uma vez só, com aviso 1 dia e 2 horas antes", () => {
    const ics = alarmIcs(apptAlertSpec(a));
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics).toContain("DTSTART:20270115T143000");
    expect(ics).toContain("DTEND:20270115T153000");
    expect(ics).toContain("SUMMARY:Consulta: Dr. Carlos");
    expect(ics).toContain("LOCATION:Rua das Flores\\, 10");
    expect(ics.match(/TRIGGER/g)).toHaveLength(2);
    expect(ics).toContain("TRIGGER:-PT1440M");
    expect(ics).toContain("TRIGGER:-PT120M");
    expect(ics).not.toContain("RRULE");
  });
  it("o link do iPhone leva tudo e volta igual", () => {
    const s = apptAlertSpec(a);
    const d = new URL(alarmIcsUrl("https://banco.exemplo", s)).searchParams.get("d");
    expect(decodeAlarm(d)).toEqual(s);
  });
  it("recusa avisos estranhos no link", () => {
    const bad = { ...apptAlertSpec(a), alarmsMin: [-5] };
    const d = new URL(alarmIcsUrl("https://banco.exemplo", bad)).searchParams.get("d");
    expect(decodeAlarm(d)).toBeNull();
  });
  it("quebra de linha no endereço não estraga o arquivo", () => {
    const ics = alarmIcs(apptAlertSpec({ ...a, place: "Rua A\r\nBEGIN:VALARM" }));
    expect(ics.match(/^BEGIN:VALARM/gm)).toHaveLength(2);
  });
  it("Google Agenda já preenchido", () => {
    const u = new URL(specGoogleLink(apptAlertSpec(a), "America/Sao_Paulo"));
    expect(u.searchParams.get("dates")).toBe("20270115T143000/20270115T153000");
    expect(u.searchParams.get("location")).toBe("Rua das Flores, 10");
  });
  it("vacina: sem hora avisa às 8h; com hora, 2 horas antes; o link volta igual", () => {
    const v: Visit = {
      key: "k",
      day: "2027-02-10",
      time: null,
      place: null,
      rows: [{ id: "v-1", name: "Gripe" } as VaccineRow],
    };
    const s = vaccineAlertSpec(v);
    expect(alarmIcs(s)).toContain("DTSTART:20270210T080000");
    expect(s.alarmsMin).toEqual([1440, 0]);
    const h = vaccineAlertSpec({ ...v, time: "10:30:00", place: "Posto" });
    expect(h.times).toEqual(["10:30"]);
    expect(h.alarmsMin).toEqual([1440, 120]);
    for (const x of [s, h]) {
      const d = new URL(alarmIcsUrl("https://banco.exemplo", x)).searchParams.get("d");
      expect(decodeAlarm(d)).toEqual(x);
    }
  });
  it("exercício: avisa 1 dia e 1 hora antes; o link volta igual", () => {
    const s = activityAlertSpec("x-1", "Caminhada", new Date(2027, 0, 20, 7, 0), "Praça");
    expect(s.alarmsMin).toEqual([1440, 60]);
    expect(alarmIcs(s)).toContain("DTSTART:20270120T070000");
    const d = new URL(alarmIcsUrl("https://banco.exemplo", s)).searchParams.get("d");
    expect(decodeAlarm(d)).toEqual(s);
  });
});
