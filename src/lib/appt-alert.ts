// Aviso de consulta, vacina e exercício no calendário do celular (iPhone, Android ou computador), sem baixar arquivo.
// Funções puras; quem abre os links é src/components/calendar-button.tsx.

import { googleEventLink } from "./activities";
import { dayKeyOf, kindOf, notesText, parseNotes, type Appt } from "./appointments";
import type { AlarmSpec } from "./phone-alarm";
import type { Visit } from "./vaccines";

/** Avisa 1 dia antes e 2 horas antes. */
export const APPT_ALERTS = [1440, 120];
export const APPT_MINUTES = 60;

const pad = (n: number) => String(n).padStart(2, "0");

export function apptAlertSpec(a: Appt): AlarmSpec {
  const at = new Date(a.starts_at);
  const place = a.place?.trim().slice(0, 300);
  return {
    title: `${kindOf(a) === "retorno" ? "Retorno" : "Consulta"}: ${a.doctor}`.slice(0, 200),
    details: notesText(parseNotes(a.notes)).slice(0, 600),
    day: dayKeyOf(at),
    times: [`${pad(at.getHours())}:${pad(at.getMinutes())}`],
    rrule: "",
    alarmsMin: APPT_ALERTS,
    minutes: APPT_MINUTES,
    ...(place ? { place } : {}),
    uid: `consulta-${a.id}`,
  };
}

/** Vacinas do mesmo dia e lugar: 1 dia e 2 horas antes (sem hora marcada, às 8h). */
export function vaccineAlertSpec(v: Visit): AlarmSpec {
  const place = v.place?.trim().slice(0, 300);
  return {
    title: `Vacina: ${v.rows.map((r) => r.name).join(", ")}`.slice(0, 200),
    details: "Levar a caderneta de vacinação.",
    day: v.day,
    times: [(v.time ?? "08:00").slice(0, 5)],
    rrule: "",
    alarmsMin: v.time ? [1440, 120] : [1440, 0],
    minutes: 30,
    ...(place ? { place } : {}),
    uid: `vacina-${v.rows[0]?.id ?? v.day}`,
  };
}

/** Exercício marcado: 1 dia e 1 hora antes. */
export function activityAlertSpec(id: string, name: string, at: Date, where?: string): AlarmSpec {
  const place = where?.trim().slice(0, 300);
  return {
    title: `Cuidar+: ${name}`.slice(0, 200),
    details: "Marcado no Cuidar+.",
    day: dayKeyOf(at),
    times: [`${pad(at.getHours())}:${pad(at.getMinutes())}`],
    rrule: "",
    alarmsMin: [1440, 60],
    minutes: 60,
    ...(place ? { place } : {}),
    uid: `atv-${id}`,
  };
}

/** Google Agenda já preenchido. O link não leva o horário do aviso: a pessoa confere na tela. */
export const specGoogleLink = (s: AlarmSpec, tz?: string): string =>
  googleEventLink(
    s.title,
    new Date(`${s.day}T${s.times[0] ?? "08:00"}`),
    s.minutes ?? 10,
    s.details,
    s.place ?? "",
    tz || undefined,
  );
