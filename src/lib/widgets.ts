// Widgets da tela inicial. Android: dentro do app baixado (scripts/android/widgets). iPhone: pelo
// app gratuito Scriptable, com o texto montado em widget-iphone.ts. Os dois leem o banco com uma
// chave só de leitura (função widget_feed), então conferem os remédios com o Cuidar+ fechado.

import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { supabase } from "@/integrations/supabase/client";
import { ACTS } from "@/lib/activities";
import { hasNative } from "@/lib/native-app";
import type { NavTarget } from "@/lib/nav";
import { siteUrl } from "@/lib/site";

export const WIDGETS = [
  { tipo: "remedios", nome: "Remédios de hoje", diz: "Mostra se já tomou e avisa o que falta" },
  { tipo: "familia", nome: "Família", diz: "Todas as pessoas, uma em cada linha" },
  { tipo: "proximas", nome: "Próximas consultas", diz: "Consultas, vacinas e exercícios" },
  { tipo: "anotar", nome: "Anotar", diz: "Sintoma, medição ou consulta em um toque" },
  { tipo: "semana", nome: "Resumo da semana", diz: "Remédios em 7 dias, medições e sintoma" },
] as const;
export type WidgetTipo = (typeof WIDGETS)[number]["tipo"];

/** Pessoa como o widget guarda: id vazio = titular; mods = partes que ela vê. */
export type WidgetPessoa = { id: string; name: string; mods: string[] };
/** Toque num widget: que tela abrir e em qual pessoa de qual cadastro. */
export type WidgetToque = { vai: string; owner: string; pessoa: string };

type Plugin = {
  take: () => Promise<Partial<WidgetToque>>;
  status: () => Promise<{ me: string; temChave: boolean; negados?: string[] }>;
  setup: (o: Record<string, unknown>) => Promise<void>;
  refresh: () => Promise<void>;
  clear: () => Promise<void>;
  pin: (o: { tipo: string; owner: string; pessoa: string }) => Promise<{ ok: boolean }>;
  addListener: (e: "abrir", f: () => void) => Promise<PluginListenerHandle>;
};
export const CuidarWidgets = registerPlugin<Plugin>("CuidarWidgets");
/** Só no app Android novo. App antigo e navegador: nada muda. */
export const temWidgets = () => hasNative("CuidarWidgets");

// ---------- Abrir a tela certa ----------

const TELA: Record<string, NavTarget> = {
  dia: { to: "/app" },
  remedios: { to: "/remedios", search: { v: "hoje" } },
  sentir: { to: "/como-estou", search: { v: "sentir" } },
  medir: { to: "/como-estou", search: { v: "medir" } },
  consulta: { to: "/consultas", search: { v: "nova" } },
  consultas: { to: "/consultas" },
  vacina: { to: "/vacinas", search: { v: "registrar" } },
  vacinas: { to: "/vacinas", search: { v: "agendar" } },
  exercicio: { to: "/atividades", search: { v: "fiz" } },
  exercicios: { to: "/atividades" },
  relatorio: { to: "/relatorios", search: { p: "remedios", d: 7 } },
};
export const telaDe = (vai: string): NavTarget => TELA[vai] ?? { to: "/app" };

const TOQUE = "cuidar-widget-toque";
const store = () => {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
};
export function guardarToque(t: WidgetToque) {
  store()?.setItem(TOQUE, JSON.stringify({ ...t, em: Date.now() }));
}
/** Lê e apaga: cada toque vale uma vez, por 10 minutos (o tempo de entrar na conta). */
export function pegarToque(agora = Date.now()): WidgetToque | null {
  try {
    const t = JSON.parse(store()?.getItem(TOQUE) ?? "null") as
      (WidgetToque & { em: number }) | null;
    store()?.removeItem(TOQUE);
    return t && agora - t.em < 600000 ? { vai: t.vai, owner: t.owner, pessoa: t.pessoa } : null;
  } catch {
    return null;
  }
}

/** Widget do iPhone abre "…/app?w=medir&de=cadastro:pessoa". Guarda e limpa o endereço. */
export function captureWidget(loc: Pick<Location, "href"> | undefined = globalThis.location) {
  if (!loc?.href?.includes("w=")) return;
  const u = new URL(loc.href);
  const vai = u.searchParams.get("w");
  const [owner, pessoa] = (u.searchParams.get("de") ?? "").split(":");
  if (!vai || !owner) return;
  guardarToque({ vai, owner, pessoa: pessoa ?? "" });
  u.searchParams.delete("w");
  u.searchParams.delete("de");
  globalThis.history?.replaceState?.(null, "", u.pathname + u.search + u.hash);
}

// ---------- Chave de leitura ----------

type Rpc = (
  f: string,
  a?: Record<string, string>,
) => Promise<{ data: unknown; error: { message: string } | null }>;
const rpc: Rpc = (f, a) => (supabase as unknown as { rpc: Rpc }).rpc(f, a);

export async function novaChave(): Promise<string> {
  const { data, error } = await rpc("widget_key");
  if (error || typeof data !== "string") throw new Error(error?.message ?? "sem chave");
  return data;
}

/** O banco já tem a parte dos widgets? Sem ela, a opção não aparece no Perfil. */
export async function bancoTemWidgets(): Promise<boolean> {
  const nada = "00000000-0000-0000-0000-000000000000";
  const { error } = await rpc("widget_feed", { _k: "teste", _owner: nada });
  return !error;
}

const CHAVE = "cuidar-widget-chave";
const ls = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};
/** iPhone: a mesma chave para todos os widgets copiados neste aparelho. */
export async function chaveIphone(me: string, owner: string): Promise<string> {
  try {
    const s = JSON.parse(ls()?.getItem(CHAVE) ?? "null") as { me: string; k: string } | null;
    if (s?.me === me) {
      const { data } = await rpc("widget_feed", { _k: s.k, _owner: owner });
      if (data) return s.k;
    }
  } catch {
    /* guardado estragado: cria outra */
  }
  const k = await novaChave();
  ls()?.setItem(CHAVE, JSON.stringify({ me, k }));
  return k;
}

/** "Sair da conta": os widgets deste celular param de ler. */
export function sairWidgets() {
  if (temWidgets()) void CuidarWidgets.clear().catch(() => undefined);
  store()?.removeItem(TOQUE);
  try {
    const s = JSON.parse(ls()?.getItem(CHAVE) ?? "null") as { k: string } | null;
    if (s?.k) void rpc("widget_key_drop", { _k: s.k }).catch(() => undefined);
  } catch {
    /* nada guardado */
  }
  ls()?.removeItem(CHAVE);
}

/** Nome de cada exercício, para o widget não mostrar o código. */
export const nomesDeExercicio = () => Object.fromEntries(ACTS.map((a) => [a.k, a.t]));
export const banco = () => ({
  url: String(import.meta.env["VITE_SUPABASE_URL"] ?? ""),
  key: String(import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ?? ""),
});
