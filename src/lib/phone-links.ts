// Integração gratuita com o celular: WhatsApp (wa.me), ligação (tel:) e calendário (.ics).

import { hasNative, shareNative } from "@/lib/native-app";

/** Deixa só dígitos e garante o código do Brasil (55). */
export function toE164BR(phone: string): string {
  const d = phone.replace(/\D/g, "");
  if (d.startsWith("55") && d.length >= 12) return d;
  return `55${d}`;
}

/** Link que abre o WhatsApp com a mensagem pronta (a pessoa só toca em Enviar). */
export function whatsappLink(phone: string | null | undefined, message: string): string {
  const text = encodeURIComponent(message);
  return phone ? `https://wa.me/${toE164BR(phone)}?text=${text}` : `https://wa.me/?text=${text}`;
}

export function telLink(phone: string): string {
  const d = phone.replace(/\D/g, "");
  return d.length <= 4 ? `tel:${d}` : `tel:+${toE164BR(phone)}`;
}

export function mapsLink(lat: number, lng: number): string {
  return `https://maps.google.com/?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

// ---------- Calendário (.ics) ----------

export type IcsEvent = {
  uid: string;
  title: string;
  description?: string;
  location?: string;
  start: Date;
  durationMin?: number;
  /** Regra de repetição RFC 5545, ex.: "FREQ=DAILY" ou "FREQ=WEEKLY;BYDAY=MO,WE,FR". */
  rrule?: string;
  /** Minutos antes para tocar o alarme (0 = na hora). */
  alarmsMin?: number[];
};

const pad = (n: number) => String(n).padStart(2, "0");
function icsLocal(d: Date): string {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
}
function icsUtc(d: Date): string {
  return d
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}
function esc(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/\r\n?|\n/g, "\\n")
    .replace(/([,;])/g, "\\$1");
}

export function buildIcs(events: IcsEvent[], now = new Date()): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Cuidar+//PT-BR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];
  for (const e of events) {
    const end = new Date(e.start.getTime() + (e.durationMin ?? 15) * 60000);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.uid}@cuidarmais`,
      `DTSTAMP:${icsUtc(now)}`,
      `DTSTART:${icsLocal(e.start)}`,
      `DTEND:${icsLocal(end)}`,
      `SUMMARY:${esc(e.title)}`,
    );
    if (e.description) lines.push(`DESCRIPTION:${esc(e.description)}`);
    if (e.location) lines.push(`LOCATION:${esc(e.location)}`);
    if (e.rrule) lines.push(`RRULE:${e.rrule}`);
    for (const m of e.alarmsMin ?? [0]) {
      lines.push(
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `DESCRIPTION:${esc(e.title)}`,
        `TRIGGER:-PT${m}M`,
        "END:VALARM",
      );
    }
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

/** Baixa/abre o .ics: no celular abre direto o app de calendário. */
export function downloadIcs(filename: string, ics: string) {
  if (hasNative("Share"))
    return void shareNative(ics, filename.endsWith(".ics") ? filename : `${filename}.ics`).catch(
      () => undefined,
    );
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".ics") ? filename : `${filename}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
