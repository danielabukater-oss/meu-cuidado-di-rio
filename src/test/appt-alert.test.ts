import { describe, expect, it } from "vitest";
import type { Appt } from "@/lib/appointments";
import { apptAlertSpec, apptGoogleLink, hasApptAlerts } from "@/lib/appt-alert";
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
    expect(hasApptAlerts(ics)).toBe(true);
    expect(ics).not.toContain("RRULE");
  });
  it("o link do iPhone leva tudo e volta igual", () => {
    const s = apptAlertSpec(a);
    const d = new URL(alarmIcsUrl("https://banco.exemplo", s)).searchParams.get("d");
    expect(decodeAlarm(d)).toEqual(s);
  });
  it("percebe quando o servidor ainda não manda os dois avisos", () => {
    expect(hasApptAlerts("TRIGGER:-PT0M")).toBe(false);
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
    const u = new URL(apptGoogleLink(a, "America/Sao_Paulo"));
    expect(u.searchParams.get("dates")).toBe("20270115T143000/20270115T153000");
    expect(u.searchParams.get("location")).toBe("Rua das Flores, 10");
  });
});
