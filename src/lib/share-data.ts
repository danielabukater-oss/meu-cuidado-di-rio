import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportBackendError } from "@/lib/logger";
import { clearSaved } from "@/lib/query-cache";
import { setActivePerson } from "@/lib/person";
import { asset } from "@/lib/site";
import { clearInvite, setSharedAccount, sharedAccount } from "@/lib/shared-account";

export type CareLink = {
  id: string;
  owner_id: string;
  member_id: string | null;
  name: string;
  owner_name: string | null;
  invite_code: string | null;
  expires_at: string | null;
};

type Res = Promise<{ data: unknown; error: { message: string; code?: string } | null }>;
const db = supabase as unknown as {
  from: (t: string) => {
    select: (c: string) => Res;
    delete: () => { eq: (c: string, v: string) => Res };
  };
  rpc: (f: string, a: Record<string, string>) => Res;
};

/**
 * Convites e acessos: os que dei (`given`) e os cadastros em que fui aceita (`joined`).
 * `ready` = o banco já tem o recurso (sem ele, a parte do Perfil não aparece).
 */
export function useCareLinks() {
  const q = useQuery({
    queryKey: ["care_links"],
    retry: 1,
    queryFn: async () => {
      const me = (await supabase.auth.getSession()).data.session?.user.id;
      if (!me) throw new Error("sem sessão");
      const { data, error } = await db
        .from("care_links")
        .select("id,owner_id,member_id,name,owner_name,invite_code,expires_at");
      // Banco ainda sem as colunas novas: recurso desligado, sem erro na tela.
      if (error && /does not exist|schema cache/i.test(error.message))
        return { me, ready: false, given: [], joined: [] };
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as CareLink[];
      return {
        me,
        ready: true,
        given: rows.filter((r) => r.owner_id === me),
        joined: rows.filter((r) => r.member_id === me),
      };
    },
  });
  return q;
}

async function rpc<T>(fn: string, args: Record<string, string>): Promise<T | null> {
  const { data, error } = await db.rpc(fn, args);
  if (error) {
    if (!/limite/.test(error.message)) reportBackendError(`convite ${fn}`, error as never);
    throw new Error(error.message);
  }
  return (data as T) ?? null;
}
export const createInvite = (name: string) => rpc<string>("share_create", { _name: name });
export const inviteFrom = (code: string) => rpc<string>("share_info", { _code: code });

/** Aceita e já abre o cadastro compartilhado. false = convite vencido ou já usado. */
export async function acceptInvite(code: string, name: string): Promise<boolean> {
  const owner = await rpc<string>("share_accept", { _code: code });
  clearInvite();
  if (!owner) return false;
  const me = (await supabase.auth.getSession()).data.session?.user.id;
  if (me) openAccount({ me, owner, name });
  return true;
}

export async function removeLink(id: string) {
  const { error } = await db.from("care_links").delete().eq("id", id);
  if (error) {
    reportBackendError("tirar acesso", error as never);
    throw new Error(error.message);
  }
}

/** Troca de cadastro. Recarrega o app inteiro para nada de um aparecer no outro. */
export function openAccount(v: Parameters<typeof setSharedAccount>[0]) {
  clearSaved();
  setSharedAccount(v);
  setActivePerson(null);
  globalThis.location?.assign(asset("app"));
}

export const inShared = () => sharedAccount() !== null;
