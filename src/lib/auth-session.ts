// Login que não cai: depois de entrar, a pessoa só sai quando tocar em "Sair da conta".
// A sessão fica guardada no celular e é renovada sozinha. Sem internet (ou com a internet
// fraca na hora de renovar), o app continua aberto com a sessão guardada em vez de mandar
// para a tela de entrar.

import { supabase } from "@/integrations/supabase/client";

/** Existe sessão guardada no celular (mesmo vencida)? */
export function storedSessionExists(
  store: Pick<Storage, "length" | "key" | "getItem"> | null = safeStorage(),
): boolean {
  if (!store) return false;
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k && /^sb-.+-auth-token$/.test(k) && store.getItem(k)) return true;
  }
  return false;
}

function safeStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Erro de rede (sem internet, servidor fora): não é motivo para tirar a pessoa do app. */
export function isNetworkError(e: unknown): boolean {
  if (!e || typeof e !== "object") return false;
  const err = e as { name?: string; status?: number; message?: string };
  if (err.name === "AuthRetryableFetchError") return true;
  if (typeof err.status === "number" && (err.status === 0 || err.status >= 500)) return true;
  return /fetch|network|load failed|timeout|offline/i.test(err.message ?? "");
}

/** Pode entrar nas telas do app? */
export async function canEnterApp(): Promise<boolean> {
  try {
    const { data, error } = await supabase.auth.getSession();
    if (data.session) return true;
    if (!storedSessionExists()) return false;
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    return offline || isNetworkError(error);
  } catch (e) {
    return storedSessionExists() && isNetworkError(e);
  }
}
