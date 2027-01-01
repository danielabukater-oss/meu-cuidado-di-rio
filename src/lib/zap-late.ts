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

/** Frase que autoriza, enviada a um dos números do robô (src/lib/zap-bots.ts). */
export const ZAP_ALLOW = "I allow callmebot to send me messages";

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
 * Uma mensagem só, sempre no mesmo padrão: pessoa, hora, remédio e dose. Nunca diz "não tomou":
 * o app só sabe que ninguém marcou.
 */
export function zapText(list: ZapLate[], site: string): string {
  const people = new Map<string, ZapLate[]>();
  for (const x of list.slice(0, 15)) people.set(x.person, [...(people.get(x.person) ?? []), x]);
  const blocks = [...people.values()].map((l) => {
    const times = [...new Set(l.map((x) => x.at))].map((at) =>
      [`🕐 ${br(at)}`, ...l.filter((x) => x.at === at).map((x) => `💊 ${clip(x.med, 90)}`)].join(
        "\n",
      ),
    );
    return `👤 *${l[0]?.who || "Sem nome"}*\n${times.join("\n")}`;
  });
  const more = list.length > 15 ? `\n\nE mais ${list.length - 15} no app.` : "";
  return `⏰ *Remédio atrasado*\n\n${blocks.join("\n\n")}${more}\n\nNinguém marcou que tomou.\nJá tomou? Marque no Cuidar+: ${site}remedios?v=agenda`;
}

/** Mensagem de teste, no mesmo padrão da de verdade. */
export const zapSample = (site: string): string =>
  `✅ *Teste do Cuidar+*\nEste número vai receber avisos assim:\n\n${zapText(
    [
      {
        key: "x",
        person: "x",
        who: "Ana",
        at: "2027-01-01T08:00",
        med: "Remédio de exemplo, 10 ml",
      },
    ],
    site,
  )}`;

/**
 * Resposta do CallMeBot. Só conta como enviado com a confirmação da fila. 403 e 5xx são falha
 * passageira do servidor deles (visto no Alerta de Viagem), não chave errada.
 */
export function zapResult(status: number, body: string): "ok" | "chave" | "falhou" {
  if (/api\s*key[^.<]{0,40}(invalid|incorrect|wrong)|(invalid|wrong) api\s*key/i.test(body))
    return "chave";
  const ok = status >= 200 && status < 300 && /queued|message sent/i.test(body);
  return ok && !/\berror\b|too many/i.test(body) ? "ok" : "falhou";
}
