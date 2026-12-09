import { useList, useSave } from "@/lib/db";
import {
  dayKey,
  type DoseLog,
  type DoseStatus,
  type Frequency,
  type Medication,
} from "@/lib/med-schedule";

export type MedRow = {
  id: string;
  name: string;
  dosage: string;
  pills: number;
  purpose: string | null;
  photo_url: string | null;
  times: string[];
  frequency: Frequency;
  start_date: string;
  end_date: string | null;
  stock: number | null;
  doctor: string | null;
  active: boolean;
  is_example: boolean;
};
export type DoseRow = {
  id: string;
  medication_id: string;
  scheduled_for: string;
  status: Exclude<DoseStatus, "pending">;
};

export const toMedication = (r: MedRow): Medication => ({
  id: r.id,
  name: r.name,
  dosage: r.dosage,
  pills: Number(r.pills) || 1,
  purpose: r.purpose,
  photoUrl: r.photo_url,
  times: r.times ?? [],
  frequency: r.frequency ?? { type: "daily" },
  startDate: r.start_date,
  endDate: r.end_date,
  stock: r.stock == null ? null : Number(r.stock),
  active: r.active,
});

export const toLog = (d: DoseRow): DoseLog => ({
  medicationId: d.medication_id,
  scheduledFor: d.scheduled_for,
  status: d.status,
});

/** Remédios ativos + doses dos últimos N dias. */
export function useMeds(days = 1) {
  const since = new Date();
  since.setDate(since.getDate() - (days - 1));
  const meds = useList<MedRow>("medications", { order: "name", ascending: true });
  const doses = useList<DoseRow>("dose_logs", {
    filters: [{ col: "scheduled_for", op: "gte", val: `${dayKey(since)}T00:00` }],
  });
  return {
    meds,
    doses,
    medications: (meds.data ?? []).filter((m) => m.active).map(toMedication),
    logs: (doses.data ?? []).map(toLog),
    rows: meds.data ?? [],
  };
}

export function useDoseActions() {
  const { upsert } = useSave("dose_logs");
  const meds = useSave("medications");
  return {
    mark: (
      items: {
        medicationId: string;
        scheduledFor: string;
        status: Exclude<DoseStatus, "pending">;
      }[],
    ) =>
      upsert.mutateAsync({
        onConflict: "medication_id,scheduled_for",
        rows: items.map((i) => ({
          medication_id: i.medicationId,
          scheduled_for: i.scheduledFor,
          status: i.status,
          recorded_at: new Date().toISOString(),
        })),
      }),
    /** Desconta do estoque quando a pessoa toma. */
    consumeStock: (row: MedRow) =>
      row.stock != null
        ? meds.save.mutateAsync({
            id: row.id,
            stock: Math.max(0, Number(row.stock) - (Number(row.pills) || 1)),
          })
        : Promise.resolve(),
    pending: upsert.isPending,
  };
}
