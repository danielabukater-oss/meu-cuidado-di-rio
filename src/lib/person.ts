// Várias pessoas na mesma conta (ex.: a mãe e 3 filhos): até 5 no total, contando a titular.
// A pessoa escolhida fica guardada no celular; cada registro novo vai com o person_id dela.
// "Titular" (a dona da conta) = person_id vazio — assim os registros antigos continuam dela.
// Só liga quando o banco já tem a tabela people (supabase/migrations); antes disso nada muda.

import { useSyncExternalStore } from "react";

const KEY = "cuidar-pessoa";
const ON = "cuidar-pessoas-on";
const EVT = "cuidar-pessoa";

/** Até 5 pessoas por conta: a titular + 4. O banco também confere (people_limit). */
export const MAX_EXTRA_PEOPLE = 4;

/** Tabelas em que cada registro é de uma pessoa. */
export const PERSON_TABLES = new Set([
  "medications",
  "symptom_logs",
  "vital_signs",
  "appointments",
  "activities",
  "vaccines",
]);

export type Person = {
  id: string;
  name: string;
  relation: string | null;
  birth_date: string | null;
  blood_type: "A" | "B" | "AB" | "O" | null;
  rh: "+" | "-" | null;
  allergies: string[] | null;
  conditions: string[] | null;
  height_cm: number | null;
  position: number;
};

const ls = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

export function activePersonId(): string | null {
  return ls()?.getItem(KEY) || null;
}
export function setActivePerson(id: string | null) {
  const s = ls();
  if (!s) return;
  if (id) s.setItem(KEY, id);
  else s.removeItem(KEY);
  globalThis.dispatchEvent?.(new Event(EVT));
}
export function peopleOn(): boolean {
  return ls()?.getItem(ON) === "1";
}
export function setPeopleOn(v: boolean) {
  const s = ls();
  if (!s || peopleOn() === v) return;
  if (v) s.setItem(ON, "1");
  else s.removeItem(ON);
  globalThis.dispatchEvent?.(new Event(EVT));
}

/** Como filtrar uma tabela: null = não filtra (recurso desligado ou tabela da conta). */
export function personScope(table: string): { id: string | null } | null {
  if (!peopleOn() || !PERSON_TABLES.has(table)) return null;
  return { id: activePersonId() };
}

const subscribe = (cb: () => void) => {
  globalThis.addEventListener?.(EVT, cb);
  globalThis.addEventListener?.("storage", cb);
  return () => {
    globalThis.removeEventListener?.(EVT, cb);
    globalThis.removeEventListener?.("storage", cb);
  };
};

/** Pessoa escolhida + recurso ligado (redesenha a tela ao trocar). */
export function usePersonKey(): string {
  return useSyncExternalStore(
    subscribe,
    () => `${peopleOn() ? 1 : 0}:${activePersonId() ?? ""}`,
    () => "0:",
  );
}

/** Nome curto para mostrar ("Maria (eu)", "João"). */
export function personLabel(p: Pick<Person, "name"> | null, titular?: string | null): string {
  if (p) return p.name;
  return titular ? `${titular.split(" ")[0]} (eu)` : "Eu";
}
