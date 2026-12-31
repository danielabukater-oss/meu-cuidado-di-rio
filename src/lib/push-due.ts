// O que merece aviso no celular com o app fechado: consulta, vacina e remédio acabando.
// Funções puras, usadas pela função "avisos" do Supabase, que confere a cada 15 minutos.
// O texto aparece na tela bloqueada: nunca leva nome de remédio, médico, vacina ou pessoa.
import { LOW_STOCK_DAYS, addDays, stockDaysLeft, type Medication } from "./med-schedule.ts";

export const PUSH_KINDS = ["consultas", "vacinas", "estoque"] as const;
export type PushKind = (typeof PUSH_KINDS)[number];

export type Due = {
  /** Um aviso pode juntar várias coisas; cada uma só avisa uma vez por aparelho. */
  keys: string[];
  title: string;
  body: string;
  /** Tela que abre ao tocar, a partir da raiz do app. */
  url: string;
};
export type DueAppt = { id: string; starts_at: string; created_at: string };
export type DueVaccine = { id: string; due_on: string | null; due_time: string | null };

/** Dia ("AAAA-MM-DD") e hora ("HH:MM") no fuso do celular. */
export function localParts(at: Date, tz: string): { day: string; time: string } {
  let f: Intl.DateTimeFormat;
  const o = {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  } as const;
  try {
    f = new Intl.DateTimeFormat("en-CA", { ...o, timeZone: tz });
  } catch {
    f = new Intl.DateTimeFormat("en-CA", { ...o, timeZone: "America/Sao_Paulo" });
  }
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value]));
  return { day: `${p["year"]}-${p["month"]}-${p["day"]}`, time: `${p["hour"]}:${p["minute"]}` };
}
const br = (t: string) => t.slice(0, 5).replace(":", "h");
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/** Faltam de 15 minutos a 2 horas. */
const near = (min: number) => min >= 15 && min <= 120;

/** Remédios acabando. Repôs o estoque: a chave sai daqui, e o próximo fim avisa de novo. */
export function lowStockKeys(meds: Medication[], today: string): string[] {
  const noon = new Date(`${today}T12:00:00`);
  return meds.flatMap((m) => {
    if (m.active === false || today < m.startDate || (m.endDate && today > m.endDate)) return [];
    const left = stockDaysLeft(m, noon);
    if (left === undefined || left > LOW_STOCK_DAYS) return [];
    // Tratamento que termina antes de o remédio acabar: não falta nada.
    if (m.endDate && addDays(today, left) > m.endDate) return [];
    return left <= 1 ? [`e:${m.id}:5`, `e:${m.id}:1`] : [`e:${m.id}:5`];
  });
}

export function dueNow(i: {
  now: Date;
  tz: string;
  kinds: readonly string[];
  appts: DueAppt[];
  vaccines: DueVaccine[];
  meds: Medication[];
}): Due[] {
  const { day, time } = localParts(i.now, i.tz);
  const tomorrow = addDays(day, 1);
  const eve = time >= "18:00" && time < "21:00";
  const morning = time >= "09:00" && time < "12:00";
  const out: Due[] = [];

  if (i.kinds.includes("consultas"))
    for (const a of i.appts) {
      const at = new Date(a.starts_at);
      const w = localParts(at, i.tz);
      const wait = (at.getTime() - i.now.getTime()) / 60000;
      const base = { body: "Toque para ver no Cuidar+.", url: "consultas" };
      if (near(wait) && at.getTime() - new Date(a.created_at).getTime() > 2 * 3600000)
        out.push({
          ...base,
          keys: [`c:${a.id}:${at.toISOString()}:2h`],
          title: `Consulta hoje às ${br(w.time)}`,
        });
      else if (eve && w.day === tomorrow)
        out.push({
          ...base,
          keys: [`c:${a.id}:${at.toISOString()}:v`],
          title: `Consulta amanhã às ${br(w.time)}`,
        });
    }

  if (i.kinds.includes("vacinas")) {
    const add = (list: DueVaccine[], tag: string, title: string, body: string) => {
      if (list.length)
        out.push({
          keys: list.map((v) => `v:${v.id}:${v.due_on}:${v.due_time ?? ""}:${tag}`),
          title,
          body,
          url: "vacinas",
        });
    };
    const see = "Toque para ver no Cuidar+.";
    const on = (d: string) => i.vaccines.filter((v) => v.due_on === d);
    if (eve) add(on(tomorrow), "v", "Vacina marcada para amanhã", see);
    const today = on(day);
    for (const v of today)
      if (v.due_time && near(mins(v.due_time) - mins(time)))
        add([v], "2h", `Vacina hoje às ${br(v.due_time)}`, see);
    if (time >= "08:00" && time < "11:00")
      add(
        today.filter((v) => !v.due_time),
        "d",
        "Hoje tem vacina marcada",
        see,
      );
    if (morning)
      add(
        on(addDays(day, -1)),
        "r",
        "A vacina de ontem ficou sem resposta",
        "Tomou? Toque para responder.",
      );
  }

  if (i.kinds.includes("estoque") && morning) {
    const keys = lowStockKeys(i.meds, day);
    if (keys.length)
      out.push({
        keys,
        title: "Remédio acabando",
        body: "Toque para ver qual é e quanto falta.",
        url: "remedios?v=lista",
      });
  }
  return out;
}
