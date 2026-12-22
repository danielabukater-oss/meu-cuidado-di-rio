import { supabase } from "@/integrations/supabase/client";

/** Chama a função "cuidar" do Supabase com o login da pessoa. */
export async function callServer<T>(
  action: string,
  data: Record<string, unknown> = {},
): Promise<T> {
  const { data: r, error } = await supabase.functions.invoke<{ result?: T; error?: string }>(
    "cuidar",
    { body: { action, data } },
  );
  if (error || !r) throw new Error("Não deu certo agora. Verifique a internet e tente de novo.");
  if (r.error) throw new Error(r.error);
  return r.result as T;
}
