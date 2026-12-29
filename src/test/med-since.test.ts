import { describe, expect, it } from "vitest";
import { buildDoses } from "@/lib/med-doses";
import {
  stockDaysLeft,
  timesForDay,
  type DoseLog,
  type Frequency,
  type Medication,
} from "@/lib/med-schedule";
import { dropBeforeSince, startsLater, withoutDose, withSince } from "@/lib/med-since";

const now = new Date(2026, 11, 29, 12, 5);
const hoje = new Date(2026, 11, 29);
const amanha = new Date(2026, 11, 30);
const daily: Frequency = { type: "daily" };
const med = (times: string[], frequency: Frequency, startDate = "2026-12-29"): Medication => ({
  id: "m",
  name: "Losartana",
  dosage: "50 mg",
  pills: 1,
  times,
  frequency,
  startDate,
  stock: 30,
});
const T = ["09:00", "12:00", "18:00"];

describe("remédio novo vale daqui para a frente", () => {
  it("cadastrou ao meio-dia: hoje 12h e 18h; amanhã os três", () => {
    const m = med(T, withSince({ times: T, frequency: daily }, undefined, now));
    expect(timesForDay(m, hoje)).toEqual(["12:00", "18:00"]);
    expect(timesForDay(m, amanha)).toEqual(T);
    expect(startsLater({ times: T, frequency: daily }, undefined, now)).toEqual(["09:00"]);
    // O estoque continua contando 3 por dia.
    expect(stockDaysLeft(m, hoje)).toBe(10);
  });
  it("de 8 em 8 horas segue a mesma regra", () => {
    const f: Frequency = { type: "interval", everyHours: 8, firstTime: "06:00" };
    const m = med([], withSince({ times: [], frequency: f }, undefined, now));
    expect(timesForDay(m, hoje)).toEqual(["14:00", "22:00"]);
    expect(timesForDay(m, amanha)).toEqual(["06:00", "14:00", "22:00"]);
  });
  it("editar: só o horário novo começa agora; os antigos não mudam", () => {
    const old = { times: ["08:00"], frequency: daily };
    const next = { times: ["08:00", "10:00"], frequency: daily };
    const m = med(next.times, withSince(next, old, now), "2026-12-01");
    expect(timesForDay(m, hoje)).toEqual(["08:00"]);
    expect(timesForDay(m, new Date(2026, 11, 20))).toEqual(["08:00"]);
    expect(timesForDay(m, amanha)).toEqual(["08:00", "10:00"]);
    // Editar de novo sem mexer nos horários guarda o começo.
    expect(withSince(next, m, amanha)).toEqual(m.frequency);
    expect(withSince(old, old, now)).toEqual(daily);
  });
  it("o que o banco marcou antes do começo some; a resposta da pessoa fica", () => {
    const m = med(T, withSince({ times: T, frequency: daily }, undefined, now));
    const log = (t: string, status: DoseLog["status"]): DoseLog => ({
      medicationId: "m",
      scheduledFor: `2026-12-29T${t}`,
      status,
    });
    expect(dropBeforeSince([log("09:00", "missed"), log("12:00", "missed")], [m])).toEqual([
      log("12:00", "missed"),
    ]);
    const tomou = dropBeforeSince([log("09:00", "taken")], [m]);
    const doses = buildDoses([m], tomou, "2026-12-29", "2026-12-29", now);
    expect(doses.map((d) => d.time)).toEqual(T);
  });
  it("excluir uma dose tira só ela, e editar o remédio não a traz de volta", () => {
    const f = withoutDose(daily, "2026-12-29T09:00");
    const m = med(T, f, "2026-12-01");
    expect(timesForDay(m, hoje)).toEqual(["12:00", "18:00"]);
    expect(timesForDay(m, amanha)).toEqual(T);
    const log: DoseLog = {
      medicationId: "m",
      scheduledFor: "2026-12-29T09:00",
      status: "missed",
    };
    expect(dropBeforeSince([log], [m])).toEqual([]);
    expect(withSince({ times: T, frequency: daily }, m, now)).toEqual(f);
  });
});
