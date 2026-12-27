// Onde fica a escolha "partes que aparecem": nos dados da conta (vale em todos os celulares
// da conta, sem mudar o banco) e uma cópia no celular para abrir na hora, mesmo sem internet.

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { activePersonId, peopleOn, usePersonKey } from "./person";
import { sharedAccount } from "./shared-account";
import { logEvent, reportBackendError } from "./logger";
import {
  readSavedMap,
  setVisibleFor,
  toSaved,
  visibleFor,
  type ModId,
  type VisibleMap,
} from "./visible-mods";

const META = "cuidar_abas";
const LOCAL = "cuidar-abas";
const QK = ["abas"] as const;

function readLocal(): VisibleMap | undefined {
  try {
    const s = globalThis.localStorage?.getItem(LOCAL);
    return s ? readSavedMap(JSON.parse(s)) : undefined;
  } catch {
    return undefined;
  }
}
function writeLocal(map: VisibleMap) {
  try {
    globalThis.localStorage?.setItem(LOCAL, JSON.stringify(toSaved(map)));
  } catch {
    /* sem espaço: fica só na conta */
  }
}

/** Titular de outra família (cuidar junto) tem escolha separada da minha. */
export const visibleKey = (personId: string | null) => personId ?? sharedAccount()?.owner ?? null;

async function loadMap(): Promise<VisibleMap> {
  const { data } = await supabase.auth.getSession();
  const meta = data.session?.user.user_metadata as Record<string, unknown> | undefined;
  if (!data.session) return readLocal() ?? {};
  const map = readSavedMap(meta?.[META]);
  writeLocal(map);
  return map;
}

/** Mapa pessoa → partes que aparecem. */
export function useVisibleMap() {
  return useQuery({
    queryKey: QK,
    queryFn: loadMap,
    initialData: readLocal,
    initialDataUpdatedAt: 0,
    staleTime: 60_000,
  });
}

/** Partes que aparecem para a pessoa escolhida agora. */
export function useVisibleMods(): ModId[] {
  usePersonKey();
  const { data } = useVisibleMap();
  const id = peopleOn() ? activePersonId() : null;
  return visibleFor(data ?? {}, visibleKey(id));
}

let queue: Promise<unknown> = Promise.resolve();

/**
 * Salva a escolha de uma pessoa (null = titular). A tela muda na hora; os envios vão em fila, para
 * vários toques seguidos não apagarem um ao outro. Se falhar, volta ao que está na conta.
 */
export function useSaveVisibleMods() {
  const qc = useQueryClient();
  return async (personId: string | null, list: ModId[]) => {
    await qc.cancelQueries({ queryKey: QK });
    const current = qc.getQueryData<VisibleMap>(QK) ?? (await loadMap());
    const next = setVisibleFor(current, visibleKey(personId), list);
    qc.setQueryData(QK, next);
    const send = queue.then(async () => {
      const latest = qc.getQueryData<VisibleMap>(QK) ?? next;
      const { error } = await supabase.auth.updateUser({ data: { [META]: toSaved(latest) } });
      if (error) {
        reportBackendError("salvar partes que aparecem", error);
        qc.setQueryData(QK, await loadMap());
        throw error;
      }
      writeLocal(latest);
      void logEvent("info", "Ação: partes que aparecem alteradas", {
        extra: { quantas: next[visibleKey(personId) || "titular"]?.length ?? 0 },
      });
    });
    queue = send.catch(() => undefined);
    await send;
  };
}
