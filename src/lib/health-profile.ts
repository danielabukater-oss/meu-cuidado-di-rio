import { useState } from "react";
import { useList, useSave } from "@/lib/db";
import { readHeight, saveHeight } from "@/lib/health-history";
import { sharedAccount } from "@/lib/shared-account";
import { useActivePerson } from "@/lib/person-data";

export type HealthProfile = {
  id?: string;
  owner_id?: string;
  phone: string | null;
  address: string | null;
  blood_type: "A" | "B" | "AB" | "O" | null;
  rh: "+" | "-" | null;
  allergies: string[];
  conditions: string[];
  health_plan: string | null;
  health_plan_number: string | null;
  emergency_notes: string | null;
  /** Altura em cm. Sem a coluna no banco, fica guardada no celular. */
  height_cm?: number | null;
};

export const EMPTY_HEALTH: HealthProfile = {
  phone: null,
  address: null,
  blood_type: null,
  rh: null,
  allergies: [],
  conditions: [],
  health_plan: null,
  health_plan_number: null,
  emergency_notes: null,
};

/** Ficha de saúde do idoso logado (uma linha por pessoa). */
export function useHealthProfile(own = false) {
  const q = useList<HealthProfile & { id: string }>("health_profiles", {
    limit: 1,
    ...(own ? { own } : {}),
  });
  const { upsert } = useSave("health_profiles");
  // A altura guardada no celular não avisa a tela: este contador redesenha depois de salvar.
  const [, bump] = useState(0);
  // Outra pessoa da conta escolhida (ex.: um filho): a altura é a dela.
  const person = useActivePerson();
  const people = useSave("people");
  return {
    q,
    data: { ...EMPTY_HEALTH, ...(q.data?.[0] ?? {}) } as HealthProfile,
    save: (v: Partial<HealthProfile>) =>
      upsert.mutateAsync({
        onConflict: "owner_id",
        rows: [{ ...v, updated_at: new Date().toISOString() }],
      }),
    saving: upsert.isPending,
    /** Altura em cm: do banco ou, se faltar lá, a guardada no celular. */
    height: person ? Number(person.height_cm) || null : heightOf(q.data?.[0]),
    /** Guarda a altura no banco e no celular. */
    saveHeight: async (cm: number | null) => {
      if (person) {
        await people.save.mutateAsync({ id: person.id, height_cm: cm });
        return;
      }
      if (!sharedAccount()) saveHeight(cm);
      bump((n) => n + 1);
      // Cria a ficha se ela ainda não existe; se falhar, a tela avisa.
      await upsert.mutateAsync({
        onConflict: "owner_id",
        rows: [{ height_cm: cm, updated_at: new Date().toISOString() }],
      });
    },
  };
}

export function heightOf(h?: Pick<HealthProfile, "height_cm"> | null): number | null {
  const n = Number(h?.height_cm);
  return n >= 100 && n <= 230 ? n : sharedAccount() ? null : readHeight();
}

/** "A+ (positivo)" */
export const bloodLongLabel = (h: HealthProfile) =>
  h.blood_type
    ? `${h.blood_type}${h.rh ?? ""}${h.rh === "+" ? " (positivo)" : h.rh === "-" ? " (negativo)" : ""}`
    : null;

export const bloodLabel = (h: HealthProfile) =>
  h.blood_type ? `${h.blood_type}${h.rh ?? ""}` : null;
