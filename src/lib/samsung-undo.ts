import { supabase } from "@/integrations/supabase/client";
import { toStoredId } from "@/lib/health-link";

/** Desfaz uma importação: apaga só o que ela acabou de criar, desta pessoa. */
export async function undoImport(owner: string, person: string | null, ids: string[]) {
  for (let i = 0; i < ids.length; i += 100) {
    const all = supabase
      .from("vital_signs")
      .delete()
      .eq("owner_id", owner)
      .eq("origem", "health_connect")
      .in(
        "id_externo",
        ids.slice(i, i + 100).map((x) => toStoredId(x, person)),
      );
    const { error } = await (person ? all.eq("person_id", person) : all.is("person_id", null));
    if (error) throw new Error(error.message);
  }
}
