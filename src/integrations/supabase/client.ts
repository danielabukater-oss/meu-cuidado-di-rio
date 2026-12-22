import { createClient } from "@supabase/supabase-js";
import type { Database } from "./types";

// Endereço e chave pública do Supabase do Cuidar+ (arquivo .env). A chave pública pode ficar no
// código: quem protege os dados são as regras de acesso (RLS) do banco.
function createSupabaseClient() {
  const url = import.meta.env["VITE_SUPABASE_URL"] as string | undefined;
  const key = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string | undefined;
  if (!url || !key) throw new Error("Faltam VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY.");
  return createClient<Database>(url, key, {
    auth: { persistSession: true, autoRefreshToken: true },
  });
}

let _supabase: ReturnType<typeof createSupabaseClient> | undefined;

// Criado só no primeiro uso, para o build e os testes não precisarem do banco.
export const supabase = new Proxy({} as ReturnType<typeof createSupabaseClient>, {
  get(_, prop, receiver) {
    if (!_supabase) _supabase = createSupabaseClient();
    return Reflect.get(_supabase, prop, receiver);
  },
});
