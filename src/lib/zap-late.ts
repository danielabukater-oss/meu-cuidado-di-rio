// Aviso de remédio atrasado por WhatsApp (CallMeBot). Funções puras, usadas pela função "zap" do
// Supabase, que confere a cada 5 minutos, e pela tela Perfil → Cuidar junto.
import { addDays, timesForDay, type DoseLog, type Medication } from "./med-schedule.ts";

/** Quanto esperar depois da hora do remédio. */
export const ZAP_WAITS = [15, 30, 60, 120] as const;
export const ZAP_WAIT = 30;
/** Depois disso não avisa mais: o servidor ficou parado e a notícia é velha. */
const WINDOW_MIN = 120;
/** "Adiar" na tela do remédio vale 15 minutos. */
const SNOOZE_MIN = 15;

/** Número do robô do CallMeBot e a frase que autoriza (callmebot.com, conferido em 01/01/2027). */
export const ZAP_BOT = "34663508068";
export const ZAP_ALLOW = "I allow callmebot to send me messages";
export const zapAllowLink = `https://wa.me/${ZAP_BOT}?text=${encodeURIComponent(ZAP_ALLOW)}`;

/** A pessoa cola a resposta inteira do robô ou só o número. */
export function cleanZapKey(v: string): string {
  const near = /api\s*key\D{0,12}(\d{4,12})/i.exec(v)?.[1];
  const d = near ?? v.replace(/\s/g, "");
  return /^\d{4,12}$/.test(d) ? d : "";
}

export type ZapMed = Medication & { person: string; who: string };
export type ZapLate = {
  /** Uma dose só avisa uma vez por número. */
  key: string;
  person: string;
  who: string;
  /** "2027-01-01T12:00" */
  at: string;
  med: string;
};

/** Minutos entre duas horas locais ("2027-01-01T12:00"). */
const minutes = (k: string) => Date.parse(`${k}:00Z`) / 60000;

/** Doses que passaram da espera e ninguém respondeu. `local` e `snoozed` estão no fuso da conta. */
export function lateDoses(i: {
  local: string;
  wait: number;
  meds: ZapMed[];
  logs: DoseLog[];
  /** Hora local de uma resposta gravada. */
  toLocal: (iso: string) => string;
}): ZapLate[] {
  const today = i.local.slice(0, 10);
  const logs = new Map(i.logs.map((l) => [`${l.medicationId}|${l.scheduledFor}`, l]));
  const out: ZapLate[] = [];
  // Ontem também: remédio das 23h30 só atrasa depois da meia-noite.
  for (const day of [addDays(today, -1), today])
    for (const m of i.meds)
      for (const t of timesForDay(m, new Date(`${day}T12:00:00`))) {
        const at = `${day}T${t}`;
        const log = logs.get(`${m.id}|${at}`);
        if (log && log.status !== "snoozed" && log.status !== "missed") continue;
        let due = minutes(at);
        if (log?.status === "snoozed" && log.recordedAt)
          due = Math.max(due, minutes(i.toLocal(log.recordedAt)) + SNOOZE_MIN);
        const late = minutes(i.local) - due;
        if (late < i.wait || late > i.wait + WINDOW_MIN) continue;
        out.push({
          key: `${m.id}:${at}`,
          person: m.person,
          who: m.who,
          at,
          med: `${m.name}${m.dosage && !/não informada/.test(m.dosage) ? `, ${m.dosage}` : ""}`,
        });
      }
  return out.sort((a, b) => a.at.localeCompare(b.at) || a.who.localeCompare(b.who, "pt-BR"));
}

const br = (t: string) => t.slice(11, 16).replace(/^0/, "").replace(":00", "h").replace(":", "h");
const clip = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

/**
 * Uma mensagem só, com tudo que atrasou. Nunca diz "não tomou": o app só sabe que ninguém marcou.
 * O nome do remédio só vai se a pessoa escolher, porque a mensagem passa por um serviço de fora.
 */
export function zapText(list: ZapLate[], showMed: boolean, site: string): string {
  const groups = new Map<string, ZapLate[]>();
  for (const x of list) {
    const k = `${x.person}|${x.at}`;
    groups.set(k, [...(groups.get(k) ?? []), x]);
  }
  const lines = [...groups.values()].slice(0, 8).map((g) => {
    const x = g[0]!;
    const n = g.length === 1 ? "o remédio" : `${g.length} remédios`;
    const head = `${x.who || "Alguém"}: ninguém marcou ${n} das ${br(x.at)}.`;
    return showMed ? `${head}\n${g.map((y) => `• ${clip(y.med, 70)}`).join("\n")}` : head;
  });
  return `*Cuidar+* ⏰\n${lines.join("\n")}\n\nJá tomou? Marque no app: ${site}remedios?v=agenda`;
}

/** Resposta do CallMeBot: chave errada não adianta tentar de novo. */
export function zapResult(status: number, body: string): "ok" | "chave" | "falhou" {
  if (
    /api\s*key[^.<]{0,40}(invalid|incorrect|wrong|not valid|not found)|invalid api\s*key/i.test(
      body,
    )
  )
    return "chave";
  if (status === 401 || status === 403) return "chave";
  if (status < 200 || status >= 300 || /\berror\b/i.test(body)) return "falhou";
  return "ok";
}
