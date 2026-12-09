import { useList, useSave } from "@/lib/db";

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
export function useHealthProfile() {
  const q = useList<HealthProfile & { id: string }>("health_profiles", { limit: 1 });
  const { upsert } = useSave("health_profiles");
  return {
    q,
    data: { ...EMPTY_HEALTH, ...(q.data?.[0] ?? {}) } as HealthProfile,
    save: (v: Partial<HealthProfile>) =>
      upsert.mutateAsync({
        onConflict: "owner_id",
        rows: [{ ...v, updated_at: new Date().toISOString() }],
      }),
    saving: upsert.isPending,
  };
}

export const bloodLabel = (h: HealthProfile) =>
  h.blood_type ? `${h.blood_type}${h.rh ?? ""}` : null;
