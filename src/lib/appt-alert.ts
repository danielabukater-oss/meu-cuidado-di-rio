// Aviso da consulta no calendário do celular (iPhone, Android ou computador).
// Funções puras; quem abre os links é src/components/appt-alert.tsx.

import { googleEventLink } from "./activities";
import { dayKeyOf, kindOf, notesText, parseNotes, type Appt } from "./appointments";
import type { AlarmSpec } from "./phone-alarm";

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

/** Google Agenda já preenchido. O link não leva o horário do aviso: a pessoa confere na tela. */
export function apptGoogleLink(a: Appt, tz?: string): string {
  const s = apptAlertSpec(a);
  return googleEventLink(
    s.title,
    new Date(a.starts_at),
    APPT_MINUTES,
    s.details,
    s.place ?? "",
    tz || undefined,
  );
}

/** O link do servidor já devolve os dois avisos? (versão antiga da função não devolvia) */
export const hasApptAlerts = (ics: string) =>
  APPT_ALERTS.every((m) => ics.includes(`TRIGGER:-PT${m}M`));
