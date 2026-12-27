// Telas que abrem na hora: guarda neste celular a última lista já vista (consultas, médicos,
// medições...). Ao abrir, mostra o guardado e busca o novo por trás.
// Remédios, doses e a ficha de saúde NÃO entram: "já tomou?", alergia e doença têm de vir
// sempre do banco. O guardado é da conta logada, some ao sair e vale 7 dias.

import { dehydrate, hydrate, type QueryClient } from "@tanstack/react-query";
import { sharedAccount } from "@/lib/shared-account";

const KEY = "cuidar-guardado-v1";
const DAYS = 7;
const MAX_ONE = 200_000;
const MAX_ALL = 1_500_000;

const TABLES = new Set([
  "appointments",
  "doctors",
  "people",
  "profile",
  "symptom_logs",
  "vital_signs",
  "activities",
  "vaccines",
]);

const ls = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

/** Conta logada, lida da sessão guardada (sem esperar a internet). */
export function storedUserId(store: Storage | null = ls()): string | null {
  try {
    for (let i = 0; store && i < store.length; i++) {
      const k = store.key(i);
      if (!k || !/^sb-.+-auth-token$/.test(k)) continue;
      const v = JSON.parse(store.getItem(k) ?? "null") as { user?: { id?: string } } | null;
      if (v?.user?.id) return v.user.id;
    }
  } catch {
    /* sessão em outro formato: sem guardado */
  }
  return null;
}

/** De quem é o guardado: conta logada + cadastro aberto (o meu ou o de quem me convidou). */
const accountKey = () => {
  const me = storedUserId();
  return me ? `${me}:${sharedAccount()?.owner ?? me}` : null;
};

export function clearSaved() {
  ls()?.removeItem(KEY);
}

type Saved = { account: string; at: number; state: unknown };

export function restoreSaved(qc: QueryClient, now = Date.now()) {
  try {
    const v = JSON.parse(ls()?.getItem(KEY) ?? "null") as Saved | null;
    if (!v) return;
    if (v.account !== accountKey() || now - v.at > DAYS * 86400000) return clearSaved();
    hydrate(qc, v.state);
  } catch {
    clearSaved();
  }
}

export function saveNow(qc: QueryClient, account: string, now = Date.now()) {
  // Saiu ou trocou de conta/cadastro no meio: não grava dado de um no nome do outro.
  if (accountKey() !== account) return;
  let total = 0;
  const state = dehydrate(qc, {
    shouldDehydrateMutation: () => false,
    shouldDehydrateQuery: (q) => {
      if (q.state.status !== "success" || !q.state.data) return false;
      if (!TABLES.has(String(q.queryKey[0]))) return false;
      const n = JSON.stringify(q.state.data).length;
      if (n > MAX_ONE || total + n > MAX_ALL) return false;
      total += n;
      return true;
    },
  });
  try {
    if (state.queries.length)
      ls()?.setItem(KEY, JSON.stringify({ account, at: now, state } satisfies Saved));
  } catch {
    clearSaved(); // celular sem espaço: o app segue só com a internet
  }
}

/** Liga o guardado: recupera agora e grava um segundo depois de cada novidade. */
export function keepSaved(qc: QueryClient) {
  restoreSaved(qc);
  let t: ReturnType<typeof setTimeout> | undefined;
  qc.getQueryCache().subscribe((e) => {
    if (e.type !== "updated" || e.action.type !== "success") return;
    if (!TABLES.has(String(e.query.queryKey[0]))) return;
    const account = accountKey();
    clearTimeout(t);
    if (account) t = setTimeout(() => saveNow(qc, account), 1000);
  });
}
