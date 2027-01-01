// Quem recebe WhatsApp quando um remédio atrasa. Tudo passa pela função "zap" do Supabase:
// a chave de cada número fica só no servidor e nunca volta para o celular.
import { supabase } from "@/integrations/supabase/client";
import { ownerFor } from "@/lib/shared-account";

export type ZapContact = {
  id: string;
  name: string;
  phone: string;
  /** Id das pessoas, ou "eu" para a titular. */
  people: string[];
  state: "ok" | "falta" | "recusada";
};
export type ZapState = { wait: number; showMed: boolean; contacts: ZapContact[] };

const OFFLINE = "Não deu certo agora. Verifique a internet e tente de novo.";

export async function zap(
  action: "listar" | "salvar" | "ajustar" | "apagar" | "testar",
  data: Record<string, unknown> = {},
): Promise<ZapState> {
  const me = (await supabase.auth.getSession()).data.session?.user.id;
  if (!me) throw new Error("Entre de novo no Cuidar+.");
  const { data: r, error } = await supabase.functions.invoke<{
    error?: string;
    result?: ZapState;
  }>("zap", { body: { action, data: { ...data, owner: ownerFor("medications", me) } } });
  if (error || !r) throw new Error(OFFLINE);
  if (r.error || !r.result) throw new Error(r.error ?? OFFLINE);
  return r.result;
}
