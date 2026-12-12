import { useList } from "@/lib/db";
import { activePersonId, usePersonKey, type Person } from "@/lib/person";

/** Pessoas extras da conta (sem a titular). */
export function usePeople() {
  const q = useList<Person>("people", { order: "position", ascending: true });
  return { q, list: q.data ?? [] };
}

/** Pessoa escolhida (null = titular). */
export function useActivePerson(): Person | null {
  usePersonKey();
  const { list } = usePeople();
  const id = activePersonId();
  return (id && list.find((p) => p.id === id)) || null;
}
