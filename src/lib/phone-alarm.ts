// Alarme do remédio no próprio celular, sem custo:
// - iPhone: abre um link .ics servido pela função "cuidar" do Supabase. O iPhone mostra
//   "Adicionar ao Calendário" e o alarme toca na hora, todo dia (ou nos dias marcados).
// - Android: abre o Google Agenda já com o evento repetindo, um botão por horário.
// - Computador: baixa o arquivo .ics.
// Funções puras (testáveis); quem abre os links é a tela.

import { buildIcs, type IcsEvent } from "./phone-links.ts";

export type AlarmSpec = {
  /** "Cuidar+: Losartana 50 mg" */
  title: string;
  details: string;
  /** Primeiro dia (AAAA-MM-DD) e horários (HH:MM) — hora local do celular. */
  day: string;
  times: string[];
  /** Regra RFC 5545 sem "RRULE:", ex.: "FREQ=DAILY" ou "FREQ=WEEKLY;BYDAY=MO,WE". */
  rrule: string;
  /** Minutos antes para avisar; sem isso, avisa na hora (remédio). */
  alarmsMin?: number[];
  /** Quanto dura, em minutos; sem isso, 10. */
  minutes?: number;
  place?: string;
  /** Identificador estável (para o calendário atualizar em vez de duplicar). */
  uid: string;
};

export type Platform = "ios" | "android" | "other";

export function platformOf(ua: string, touchPoints = 0): Platform {
  if (/android/i.test(ua)) return "android";
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && touchPoints > 1)) return "ios";
  return "other";
}

const b64url = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const unb64url = (s: string) => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

export const encodeAlarm = (a: AlarmSpec) => b64url(JSON.stringify(a));

/** Lê e valida o alarme vindo do link. Devolve null se estiver estranho. */
export function decodeAlarm(s: string | null): AlarmSpec | null {
  if (!s || s.length > 4000) return null;
  try {
    const a = JSON.parse(unb64url(s)) as Partial<AlarmSpec>;
    const ok =
      typeof a.title === "string" &&
      a.title.length <= 200 &&
      typeof a.details === "string" &&
      a.details.length <= 600 &&
      typeof a.day === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(a.day) &&
      Array.isArray(a.times) &&
      a.times.length > 0 &&
      a.times.length <= 24 &&
      a.times.every((t) => typeof t === "string" && /^\d{2}:\d{2}$/.test(t)) &&
      typeof a.rrule === "string" &&
      (a.rrule === "" || /^FREQ=(DAILY|WEEKLY)[A-Z0-9=;,]*$/.test(a.rrule)) &&
      (a.alarmsMin === undefined ||
        (Array.isArray(a.alarmsMin) &&
          a.alarmsMin.length <= 5 &&
          a.alarmsMin.every((m) => Number.isInteger(m) && m >= 0 && m <= 10080))) &&
      (a.minutes === undefined ||
        (Number.isInteger(a.minutes) && a.minutes > 0 && a.minutes <= 1440)) &&
      (a.place === undefined || (typeof a.place === "string" && a.place.length <= 300)) &&
      typeof a.uid === "string" &&
      /^[\w-]{1,80}$/.test(a.uid);
    return ok ? (a as AlarmSpec) : null;
  } catch {
    return null;
  }
}

/** Eventos do alarme na hora local (funciona igual no servidor e no celular). */
export function alarmIcsEvents(a: AlarmSpec): IcsEvent[] {
  const [y, m, d] = a.day.split("-").map(Number);
  return a.times.map((t) => {
    const [h, mi] = t.split(":").map(Number);
    return {
      uid: `${a.uid}-${t.replace(":", "")}`,
      title: a.title,
      description: a.details,
      start: new Date(y ?? 2000, (m ?? 1) - 1, d ?? 1, h ?? 8, mi ?? 0),
      ...(a.place ? { location: a.place } : {}),
      durationMin: a.minutes ?? 10,
      rrule: a.rrule,
      alarmsMin: a.alarmsMin ?? [0],
    };
  });
}

export const alarmIcs = (a: AlarmSpec, now = new Date()) => buildIcs(alarmIcsEvents(a), now);

/** Link que devolve o .ics (iPhone). `base` é o endereço do Supabase. */
export const alarmIcsUrl = (base: string, a: AlarmSpec) =>
  `${base}/functions/v1/cuidar?d=${encodeAlarm(a)}`;

const pad = (n: number) => String(n).padStart(2, "0");

/** Links do Google Agenda (Android), um por horário, já com a repetição. */
export function googleCalendarLinks(
  a: AlarmSpec,
  tz = "America/Sao_Paulo",
): { time: string; url: string }[] {
  const day = a.day.replace(/-/g, "");
  return a.times.map((t) => {
    const [h, mi] = t.split(":").map(Number);
    const endMin = (h ?? 0) * 60 + (mi ?? 0) + 10;
    const start = `${day}T${pad(h ?? 0)}${pad(mi ?? 0)}00`;
    const end =
      endMin >= 24 * 60
        ? `${day}T235900`
        : `${day}T${pad(Math.floor(endMin / 60))}${pad(endMin % 60)}00`;
    const q = new URLSearchParams({
      action: "TEMPLATE",
      text: a.title,
      details: a.details,
      dates: `${start}/${end}`,
      ctz: tz,
      recur: `RRULE:${a.rrule}`,
    });
    return { time: t, url: `https://calendar.google.com/calendar/render?${q.toString()}` };
  });
}
