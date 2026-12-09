import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportBackendError } from "./logger";

export const profileQuery = queryOptions({
  queryKey: ["profile"],
  queryFn: async () => {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return null;
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", u.user.id)
      .maybeSingle();
    if (error) {
      reportBackendError("carregar perfil", error);
      throw error;
    }
    return (
      data ?? {
        id: u.user.id,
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

export async function saveProfile(patch: Record<string, string | boolean | null>) {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error("no user");
  const { error } = await supabase
    .from("profiles")
    .upsert({ id: u.user.id, ...patch, updated_at: new Date().toISOString() });
  if (error) {
    reportBackendError("salvar perfil", error);
    throw error;
  }
}

export function greeting(d = new Date()): string {
  const h = d.getHours();
  if (h >= 5 && h < 12) return "Bom dia";
  if (h >= 12 && h < 18) return "Boa tarde";
  return "Boa noite";
}

export function dateLong(d = new Date()): string {
  return d.toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}
