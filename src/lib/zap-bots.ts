// Números do robô do CallMeBot para autorizar o WhatsApp. Quem confere as páginas oficiais deles, a
// cada 5 minutos, é o servidor do Alerta de Viagem (o outro app do Daniel); aqui só lemos a lista,
// que é pública. Nunca inventar número: só vale o que o próprio CallMeBot publicou.
import { ZAP_ALLOW } from "@/lib/zap-late";

const URL_LISTA =
  "https://yvwudrsxjdhiucnxczgy.supabase.co/rest/v1/app_settings?key=eq.callmebot_numeros&select=value";
// Chave pública (só leitura do que é aberto), a mesma que vai no site do Alerta de Viagem.
const PUBLICA = "sb_publishable_Piwp2Il8hzv3QGyNeA1hwQ_t7Q_oUzP";

export type ZapBots = { numbers: string[]; full: boolean };
/** Sem internet ou sem a lista: os últimos que o CallMeBot publicou (conferido em 01/01/2027). */
export const LAST_BOTS: ZapBots = {
  numbers: [
    "+34 610 06 85 06",
    "+34 610 08 67 05",
    "+34 621 34 34 03",
    "+34 610 39 84 97",
    "+34 663 50 80 68",
  ],
  full: false,
};

export const botLink = (n: string) =>
  `https://wa.me/${n.replace(/\D/g, "")}?text=${encodeURIComponent(ZAP_ALLOW)}`;

/** Tira repetidos, inválidos e os marcados como cheios. `full`: todas as páginas dizem que lotou. */
export function readBots(v: unknown): ZapBots {
  const o = (v && typeof v === "object" ? v : {}) as { numeros?: unknown; paginas?: unknown };
  const seen = new Set<string>();
  const numbers = (Array.isArray(o.numeros) ? o.numeros : []).flatMap(
    (x: { numero?: unknown; situacao?: unknown } | null) => {
      const n = typeof x?.numero === "string" ? x.numero : "";
      const d = n.replace(/\D/g, "");
      if (!/^\d{10,15}$/.test(d) || !/^\+[\d ]+$/.test(n) || x?.situacao === "cheio" || seen.has(d))
        return [];
      seen.add(d);
      return [n];
    },
  );
  const pages = Object.values((o.paginas ?? {}) as Record<string, { cheia?: unknown } | null>);
  return {
    numbers: (numbers.length ? numbers : LAST_BOTS.numbers).slice(0, 6),
    full: !numbers.length || (pages.length > 0 && pages.every((p) => p?.cheia === true)),
  };
}

export async function fetchBots(): Promise<ZapBots> {
  try {
    const r = await fetch(URL_LISTA, {
      headers: { apikey: PUBLICA },
      signal: AbortSignal.timeout(8000),
    });
    const rows = (await r.json()) as { value?: unknown }[];
    return r.ok && rows[0] ? readBots(rows[0].value) : LAST_BOTS;
  } catch {
    return LAST_BOTS;
  }
}
