import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { sharedAccount } from "./shared-account";
import { logEvent, reportBackendError } from "./logger";

/** Id da conta logada. Lê a sessão guardada no celular (não depende da internet). */
async function currentUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  if (data.session?.user.id) return data.session.user.id;
  const { data: u } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));
  return u.user?.id ?? null;
}

export class NoSession extends Error {}

/** Celular só com números, sem o 55 do Brasil e sem o 0 da operadora. */
export function cleanPhone(v: string): string {
  let d = v.replace(/\D/g, "");
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) d = d.slice(2);
  if ((d.length === 11 || d.length === 12) && d.startsWith("0")) d = d.slice(1);
  return d;
}

export const profileQuery = queryOptions({
  queryKey: ["profile"],
  queryFn: async () => {
    const uid = await currentUserId();
    if (!uid) return null;
    const { data, error } = await supabase.from("profiles").select("*").eq("id", uid).maybeSingle();
    if (error) {
      reportBackendError("carregar perfil", error);
      throw error;
    }
    return (
      data ?? {
        id: uid,
        full_name: null,
        birth_date: null,
        emergency_name: null,
        emergency_phone: null,
        font_scale: "A",
        high_contrast: false,
        consent_at: null,
        created_at: "",
        updated_at: "",
      }
    );
  },
});

/**
 * Nome e nascimento da titular do cadastro aberto. No cadastro da própria conta é o mesmo perfil;
 * em "cuidar junto" é o de quem convidou (nunca o nome da convidada nos dados de outra pessoa).
 */
export function titularQuery() {
  const s = sharedAccount();
  return queryOptions({
    queryKey: s ? ["profile", "titular", s.owner] : ["profile", "titular"],
    queryFn: async () => {
      const id = s?.owner ?? (await currentUserId());
      if (!id) return null;
      const { data, error } = await supabase
        .from("profiles")
        .select("id,full_name,birth_date")
        .eq("id", id)
        .maybeSingle();
      if (error) {
        reportBackendError("carregar titular", error);
        throw error;
      }
      return data ?? { id, full_name: s?.name ?? null, birth_date: null };
    },
  });
}

export async function saveProfile(patch: Record<string, string | boolean | null>) {
  const uid = await currentUserId();
  if (!uid) {
    void logEvent("error", "Falha ao salvar perfil: sem sessão");
    throw new NoSession("sem sessão");
  }
  const row = { id: uid, ...patch, updated_at: new Date().toISOString() };
  // A linha do perfil já nasce com a conta; atualiza e, se não existir, cria.
  let lastErr: { message?: string; code?: string } | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { data, error } = await supabase
        .from("profiles")
        .update(row)
        .eq("id", uid)
        .select("id");
      if (!error && data && data.length) return;
      if (!error) {
        const ins = await supabase.from("profiles").upsert(row);
        if (!ins.error) return;
        lastErr = ins.error;
      } else lastErr = error;
    } catch (e) {
      lastErr = { message: e instanceof Error ? e.message : String(e), code: "rede" };
    }
    await new Promise((r) => setTimeout(r, 800));
  }
  reportBackendError("salvar perfil", lastErr);
  throw new Error(lastErr?.message ?? "falha ao salvar perfil");
}

export function greeting(d = new Date()): string {
  const h = d.getHours();
  if (h >= 5 && h < 12) return "Bom dia";
  if (h >= 12 && h < 18) return "Boa tarde";
  return "Boa noite";
}

/** Tamanhos de tela (html[data-font] em styles.css). `show` = tamanho da letra no botão, fixo. */
export const FONT_SIZES = [
  { key: "A--", label: "Muito pequeno", show: "15px" },
  { key: "A-", label: "Pequeno", show: "19px" },
  { key: "A", label: "Normal", show: "24px" },
  { key: "A+", label: "Grande", show: "30px" },
  { key: "A++", label: "Muito grande", show: "36px" },
] as const;
