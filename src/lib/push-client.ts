// Liga e desliga os avisos deste celular. Quem manda é a função "avisos" do Supabase.
import { supabase } from "@/integrations/supabase/client";
import { PUSH_KINDS, cleanLevels, type PushKind, type PushLevels } from "@/lib/push-due";
import { b64uDecode } from "@/lib/web-push";
import { ownerFor } from "@/lib/shared-account";

const KEY = "cuidar:avisos";
/** O que está ligado neste celular: de qual conta, qual cadastro e quais avisos. */
export type PushState = { me: string; owner: string; endpoint: string } & PushPrefs;
export type PushPrefs = {
  kinds: PushKind[];
  /** Quanto cada tipo mostra; sem escolha, sem nome nenhum. */
  levels: PushLevels;
  /** De quem não avisar: id da pessoa ou "eu" (a titular). Pessoa nova já nasce avisando. */
  skip: string[];
};
const FIRST: PushPrefs = {
  kinds: [...PUSH_KINDS],
  levels: { consultas: "completo", vacinas: "completo", estoque: "completo" },
  skip: [],
};

export function pushState(): PushState | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<PushState> | null;
    return v?.me && v.owner && v.endpoint && Array.isArray(v.kinds)
      ? {
          me: v.me,
          owner: v.owner,
          endpoint: v.endpoint,
          kinds: PUSH_KINDS.filter((k) => v.kinds?.includes(k)),
          levels: cleanLevels(v.levels),
          skip: Array.isArray(v.skip) ? v.skip.filter((x) => typeof x === "string") : [],
        }
      : null;
  } catch {
    return null;
  }
}
function keep(v: PushState | null) {
  try {
    if (v) localStorage.setItem(KEY, JSON.stringify(v));
    else localStorage.removeItem(KEY);
  } catch {
    // Sem espaço: a tela pede para ligar de novo da próxima vez.
  }
}

export type PushSupport = "ok" | "icone" | "bloqueado" | "nao";
/** "icone": no iPhone o aviso só existe quando o app abre pelo ícone da tela inicial. */
export function supportOf(i: {
  ios: boolean;
  standalone: boolean;
  push: boolean;
  permission: string | null;
}): PushSupport {
  if (i.ios && !i.standalone) return "icone";
  if (!i.push || !i.permission) return "nao";
  return i.permission === "denied" ? "bloqueado" : "ok";
}

async function call(action: string, data: Record<string, unknown>) {
  const { data: r, error } = await supabase.functions.invoke<{ error?: string }>("avisos", {
    body: { action, data },
  });
  if (error || !r) throw new Error("Não deu certo agora. Verifique a internet e tente de novo.");
  if (r.error) throw new Error(r.error);
}

const myId = async () => {
  const id = (await supabase.auth.getSession()).data.session?.user.id;
  if (!id) throw new Error("Entre de novo no Cuidar+.");
  return id;
};

/** A versão instalada já sabe mostrar avisos? (O app se atualiza em segundo plano.) */
function workerReady(sw: ServiceWorker): Promise<boolean> {
  return new Promise((ok) => {
    const c = new MessageChannel();
    c.port1.onmessage = () => ok(true);
    setTimeout(() => ok(false), 2000);
    sw.postMessage({ type: "AVISOS?" }, [c.port2]);
  });
}

async function subscribe({ kinds, levels, skip }: PushPrefs): Promise<PushState> {
  const me = await myId();
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg?.active || !(await workerReady(reg.active))) throw new Error(NEED_UPDATE);
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const { data: r } = await supabase.functions.invoke<{ key?: string }>("avisos", {
      method: "GET",
    });
    if (!r?.key) throw new Error("Não deu certo agora. Verifique a internet e tente de novo.");
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: b64uDecode(r.key),
    });
  }
  const j = sub.toJSON();
  const st = {
    me,
    owner: ownerFor("appointments", me),
    endpoint: sub.endpoint,
    kinds,
    levels,
    skip,
  };
  await call("ligar", {
    endpoint: sub.endpoint,
    p256dh: j.keys?.["p256dh"],
    auth: j.keys?.["auth"],
    owner: st.owner,
    kinds,
    levels,
    skip,
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  keep(st);
  return st;
}
export const NEED_UPDATE = "Falta atualizar o Cuidar+ para receber avisos.";

/** O pedido de permissão tem de ser a primeira coisa depois do toque (regra do iPhone). */
export async function turnOn(prefs: PushPrefs = FIRST): Promise<PushState | null> {
  if ((await Notification.requestPermission()) !== "granted") return null;
  return subscribe(prefs);
}
export const changePrefs = subscribe;
export const sendTest = (s: PushState) => call("testar", { endpoint: s.endpoint });

/** Desliga neste celular. Também ao sair da conta: o próximo a usar não recebe nada. */
export async function turnOff(): Promise<void> {
  const st = pushState();
  keep(null);
  if (!st) return;
  await call("desligar", { endpoint: st.endpoint }).catch(() => undefined);
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    await (await reg?.pushManager.getSubscription())?.unsubscribe();
  } catch {
    // Já não estava inscrito.
  }
}

/** Ao abrir o app: outra conta desliga; outro cadastro ou endereço novo se inscreve de novo. */
export async function syncPush(): Promise<void> {
  const st = pushState();
  if (!st || !("serviceWorker" in navigator) || !("Notification" in window)) return;
  const me = await myId();
  if (st.me !== me) return turnOff();
  if (Notification.permission !== "granted") return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub?.endpoint === st.endpoint && ownerFor("appointments", me) === st.owner) return;
  await subscribe(st);
}
