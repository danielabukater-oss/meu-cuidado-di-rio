import { describe, expect, it } from "vitest";
import {
  alarmIcs,
  alarmIcsUrl,
  decodeAlarm,
  encodeAlarm,
  googleCalendarLinks,
  platformOf,
  type AlarmSpec,
} from "@/lib/phone-alarm";

const spec: AlarmSpec = {
  title: "Cuidar+: Losartana 50 mg",
  details: "Tomar 1 comprimido — para pressão.",
  day: "2026-12-11",
  times: ["08:00", "20:30"],
  rrule: "FREQ=WEEKLY;BYDAY=MO,WE,FR",
  uid: "med-abc",
};

describe("alarme no celular", () => {
  it("reconhece iPhone, Android e computador", () => {
    expect(platformOf("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)")).toBe("ios");
    expect(platformOf("Mozilla/5.0 (Macintosh; Intel Mac OS X)", 5)).toBe("ios"); // iPad
    expect(platformOf("Mozilla/5.0 (Linux; Android 14; SM-A146)")).toBe("android");
    expect(platformOf("Mozilla/5.0 (Windows NT 10.0)")).toBe("other");
  });
  it("o link leva o alarme e volta igual (com acentos)", () => {
    const url = alarmIcsUrl("https://banco.exemplo", spec);
    const d = new URL(url).searchParams.get("d");
    expect(decodeAlarm(d)).toEqual(spec);
  });
  it("recusa link estranho", () => {
    expect(decodeAlarm(null)).toBeNull();
    expect(decodeAlarm("xxx")).toBeNull();
    expect(decodeAlarm(encodeAlarm({ ...spec, rrule: "FREQ=DAILY\nBEGIN:VEVENT" }))).toBeNull();
    expect(decodeAlarm(encodeAlarm({ ...spec, times: ["8h"] }))).toBeNull();
  });
  it(".ics com um evento por horário, repetição e alarme na hora", () => {
    const ics = alarmIcs(spec, new Date(2026, 11, 11, 9));
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain("DTSTART:20261211T080000");
    expect(ics).toContain("DTSTART:20261211T203000");
    expect(ics).toContain("RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR");
    expect(ics).toContain("TRIGGER:-PT0M");
    expect(ics).toContain("UID:med-abc-0800@cuidarmais");
  });
  it("Google Agenda: um link por horário, já repetindo", () => {
    const g = googleCalendarLinks(spec);
    expect(g).toHaveLength(2);
    const u = new URL(g[1]!.url);
    expect(u.searchParams.get("dates")).toBe("20261211T203000/20261211T204000");
    expect(u.searchParams.get("recur")).toBe("RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR");
    expect(u.searchParams.get("ctz")).toBe("America/Sao_Paulo");
  });
});
