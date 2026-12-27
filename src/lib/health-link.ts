// Liga as regras de troca (health-sync.ts) ao app: escolhas da pessoa, quando trocar e histórico.
// Tudo isto é deste celular (as permissões também são), por isso fica guardado nele.

import { useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import { logEvent } from "@/lib/logger";
import {
  ACTIVE_KINDS,
  HEALTH_KINDS,
  healthPlugin,
  isNativeApp,
  KINDS,
  nativePlatform,
  originOf,
  type VitalKind,
  type VitalReading,
} from "@/lib/native-health";
import { readKind, runSync, type Db, type DbReading, type SyncResult } from "@/lib/health-sync";

/** De quem é este celular: a pessoa que recebe e envia as medições. */
export type PhoneOwner = {
  /** Conta dona do cadastro (a minha ou a de quem me convidou para cuidar junto). */
  account: string;
  /** null = titular do cadastro. */
  person: string | null;
  name: string;
  /** Começo do dia em que passou a ser desta pessoa: o que veio antes fica com a anterior. */
  since?: string;
};

// Cada pessoa tem o próprio resumo do dia (passos, sono): o id leva um pedaço do id dela.
// Sem isso, dois celulares da mesma conta gravariam um por cima do outro.
const mark = (person: string | null) => (person ? `p${person.slice(0, 8)}|` : "");
export const toStoredId = (id: string, person: string | null) => mark(person) + id;
export const toPhoneId = (id: string) => id.replace(/^p[0-9a-f]{8}\|/, "");

export type HealthLink = {
  /** Conta que ligou: outra pessoa que entre neste celular não recebe os dados. */
  owner: string;
  on: boolean;
  /** Sem escolha (ligações antigas) = titular da própria conta. */
  target?: PhoneOwner;
  receive: VitalKind[];
  send: VitalKind[];
  /** O celular não autorizou (a pessoa pode mudar depois). */
  denied: { receive: VitalKind[]; send: VitalKind[] };
  log: SyncResult[];
  /** Última troca sem nenhum erro. */
  okAt: string | null;
  sent: string[];
  ignored: string[];
};
const KEY = "cuidar-saude-v1";
const EVT = "cuidar-saude";
const START = ACTIVE_KINDS;
export const EMPTY_LINK: HealthLink = {
  owner: "",
  on: false,
  receive: START,
  send: START.filter((k) => HEALTH_KINDS[k].write),
  denied: { receive: [], send: [] },
  log: [],
  okAt: null,
  sent: [],
  ignored: [],
};

let cache: { raw: string | null; v: HealthLink } = { raw: null, v: EMPTY_LINK };
export function readLink(): HealthLink {
  let raw: string | null = null;
  try {
    raw = globalThis.localStorage?.getItem(KEY) ?? null;
  } catch {
    /* sem armazenamento */
  }
  if (raw !== cache.raw) {
    try {
      cache = { raw, v: raw ? { ...EMPTY_LINK, ...(JSON.parse(raw) as HealthLink) } : EMPTY_LINK };
    } catch {
      cache = { raw, v: EMPTY_LINK };
    }
  }
  return cache.v;
}
export function patchLink(p: Partial<HealthLink>) {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify({ ...readLink(), ...p }));
  } catch {
    /* sem armazenamento */
  }
  globalThis.dispatchEvent?.(new Event(EVT));
}
const subscribe = (cb: () => void) => {
  globalThis.addEventListener?.(EVT, cb);
  return () => globalThis.removeEventListener?.(EVT, cb);
};
export const useHealthLink = () => useSyncExternalStore(subscribe, readLink, () => EMPTY_LINK);

let busy = false;

const uid = async () => (await supabase.auth.getSession()).data.session?.user.id ?? "";

/** Só as medições da pessoa dona do celular: as dos outros não vão para a saúde dela. */
function database(owner: string, person: string | null): Db {
  return {
    list: async (since) => {
      const out: DbReading[] = [];
      for (let page = 0; page < 20; page++) {
        const all = supabase.from("vital_signs").select("*").eq("owner_id", owner);
        const { data, error } = await (
          person ? all.eq("person_id", person) : all.is("person_id", null)
        )
          .gte("medido_em", since)
          .order("medido_em", { ascending: false })
          .range(page * 1000, page * 1000 + 999);
        if (error) throw new Error(error.message);
        out.push(
          ...((data ?? []) as unknown as DbReading[]).map((r) =>
            r.id_externo ? { ...r, id_externo: toPhoneId(r.id_externo) } : r,
          ),
        );
        if ((data ?? []).length < 1000) break;
      }
      return out;
    },
    add: async (rows) => {
      for (let i = 0; i < rows.length; i += 200) {
        // Mesmas colunas em todas as linhas: é assim que o banco aceita várias de uma vez.
        const { error } = await supabase.from("vital_signs").upsert(
          rows.slice(i, i + 200).map((r) => ({
            owner_id: owner,
            person_id: person,
            tipo: r.tipo,
            valor: r.valor,
            valor2: r.valor2 ?? null,
            unidade: r.unidade,
            medido_em: r.medido_em,
            origem: r.origem,
            id_externo: r.id_externo ? toStoredId(r.id_externo, person) : null,
            fonte: r.fonte ?? null,
            aparelho: r.aparelho ?? null,
            detalhe: r.detalhe ?? null,
            fim: r.fim ?? null,
          })) as never,
          { onConflict: "owner_id,origem,id_externo" },
        );
        if (error) throw new Error(error.message);
      }
    },
  };
}

/** Pede ao celular só o que a pessoa marcou. Para enviar sem repetir, também lê esses tipos. */
export async function connectHealth(
  receive: VitalKind[] = EMPTY_LINK.receive,
  send: VitalKind[] = EMPTY_LINK.send,
  target?: PhoneOwner,
): Promise<boolean> {
  const H = await healthPlugin();
  const writes = send.filter((k) => HEALTH_KINDS[k].write);
  const reads = KINDS.filter((k) => receive.includes(k) || writes.includes(k));
  const r = await H.requestAuthorization({
    read: reads.map((k) => HEALTH_KINDS[k].type),
    write: writes.map((k) => HEALTH_KINDS[k].type),
  });
  const denied = {
    receive: receive.filter((k) => r.readDenied?.includes(HEALTH_KINDS[k].type)),
    send: writes.filter((k) => r.writeDenied?.includes(HEALTH_KINDS[k].type)),
  };
  const some = (r.readAuthorized?.length ?? 0) + (r.writeAuthorized?.length ?? 0) > 0;
  const owner = await uid();
  // Outra conta neste celular começa do zero.
  const base = readLink().owner === owner ? {} : { log: [], okAt: null, sent: [], ignored: [] };
  patchLink({
    ...base,
    ...(target ? { target } : {}),
    owner,
    on: some,
    receive,
    send: writes,
    denied,
  });
  void logEvent("info", "Ação: integração com saúde", {
    extra: { ligou: some, receber: receive.length, enviar: writes.length },
  });
  return some;
}
/** Este celular passou a ser de outra pessoa: vale de hoje em diante, sem levar o que já entrou. */
export function changePhoneOwner(t: Omit<PhoneOwner, "since">, now = new Date()) {
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  patchLink({ target: { ...t, since: day.toISOString() }, okAt: null });
  void logEvent("info", "Ação: celular passou para outra pessoa");
  void syncNow();
}

/** Lista do que está no celular, mais novas primeiro (cartão "Saúde do celular"). */
export async function readFromPhone(days = 30): Promise<VitalReading[]> {
  const H = await healthPlugin();
  const now = new Date();
  const start = new Date(+now - days * 86400000);
  const out: VitalReading[] = [];
  for (const k of ACTIVE_KINDS)
    out.push(...(await readKind(H, k, start, now, originOf(nativePlatform())).catch(() => [])));
  return out.sort((x, y) => y.medido_em.localeCompare(x.medido_em));
}

let again = false;
/** Faz uma troca agora. Devolve null quando não há o que fazer (desligado, no navegador). */
export async function syncNow(): Promise<SyncResult | null> {
  const link = readLink();
  if (nativePlatform() !== "android" || !link.on) return null; // Apple congelada
  if (busy) {
    again = true; // salvou algo durante a troca: faz mais uma no fim
    return null;
  }
  busy = true;
  let result: SyncResult;
  try {
    const owner = await uid();
    if (!owner || owner !== link.owner) return null;
    const away = link.okAt ? Math.ceil((Date.now() - +new Date(link.okAt)) / 86400000) + 2 : 30;
    result = await runSync({
      phone: await healthPlugin(),
      db: database(link.target?.account ?? owner, link.target?.person ?? null),
      from: link.target?.since,
      origem: originOf(nativePlatform()),
      receive: link.receive.filter((k) => !link.denied.receive.includes(k)),
      send: link.send.filter((k) => !link.denied.send.includes(k)),
      ignored: new Set(link.ignored),
      sentIds: new Set(link.sent),
      onSent: (id) => patchLink({ sent: [...readLink().sent, id].slice(-3000) }),
      days: Math.min(90, Math.max(30, away)),
    });
  } catch (e) {
    // Sem internet ou celular recusou tudo: fica pendente e tenta de novo depois.
    const msg = e instanceof Error ? e.message : String(e);
    result = {
      at: new Date().toISOString(),
      got: {},
      sent: {},
      errors: [{ kind: link.receive[0] ?? "peso", step: "receber", msg: msg.slice(0, 160) }],
    };
  } finally {
    busy = false;
  }
  patchLink({
    log: [result, ...readLink().log].slice(0, 10),
    ...(result.errors.length ? {} : { okAt: result.at }),
  });
  if (again) {
    again = false;
    setTimeout(() => void syncNow(), 500);
  }
  return result;
}

/** Depois de anotar uma medição: envia logo ao celular, sem a pessoa esperar. */
export function syncSoon() {
  if (isNativeApp() && readLink().on) setTimeout(() => void syncNow(), 300);
}

/** A pessoa apagou aqui algo que veio do celular: não trazer de novo. */
export function forgetReading(r: Pick<VitalReading, "id_externo">) {
  if (r.id_externo) {
    patchLink({ ignored: [...readLink().ignored, toPhoneId(r.id_externo)].slice(-2000) });
  }
}
