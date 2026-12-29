import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import {
  adjustStock,
  deleteWhere,
  removeDose,
  updateWhere,
  isMissing,
  useList,
  useSave,
} from "@/lib/db";
import { logEvent } from "@/lib/logger";
import { dropBeforeSince, withoutDose } from "@/lib/med-since";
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
  recorded_at?: string | null;
};

/** Mudança de resposta (tabela dose_log_changes, criada por supabase/migrations). */
export type DoseChangeRow = {
  id: string;
  medication_id: string;
  scheduled_for: string;
  old_status: string | null;
  new_status: string;
  old_recorded_at: string | null;
  changed_at: string;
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
  recordedAt: d.recorded_at ?? null,
});

/** Remédios ativos + doses dos últimos N dias. */
export function useMeds(days = 1) {
  const since = new Date();
  since.setDate(since.getDate() - (days - 1));
  return useMedsRange(dayKey(since));
}

/** Remédios + doses com data prevista entre `from` e `to` (AAAA-MM-DD, `to` opcional). */
export function useMedsRange(from: string, to?: string) {
  const meds = useList<MedRow>("medications", { order: "name", ascending: true });
  const doses = useList<DoseRow>("dose_logs", {
    filters: [
      { col: "scheduled_for", op: "gte", val: `${from}T00:00` },
      ...(to ? [{ col: "scheduled_for", op: "lte" as const, val: `${to}T23:59` }] : []),
    ],
    order: "scheduled_for",
    ascending: true,
    all: true,
  });
  const rows = meds.data ?? [];
  const allMedications = rows.map(toMedication);
  return {
    meds,
    doses,
    /** Só os ativos (agenda). */
    medications: rows.filter((m) => m.active).map(toMedication),
    /** Todos, inclusive desativados (histórico e relatórios). */
    allMedications,
    logs: dropBeforeSince((doses.data ?? []).map(toLog), allMedications),
    rows,
  };
}

/** Mudanças de resposta (correções). Se a tabela ainda não existe, volta lista vazia. */
export function useDoseChanges(from: string) {
  const q = useList<DoseChangeRow>("dose_log_changes", {
    filters: [{ col: "scheduled_for", op: "gte", val: `${from}T00:00` }],
    order: "changed_at",
    all: true,
  });
  return { ...q, data: isMissing(q.error) ? [] : (q.data ?? []) };
}

export type Answer = "taken" | "skipped" | "snoozed";

/** Quanto muda o estoque: −comprimidos ao virar "tomado", +comprimidos ao deixar de ser. */
export function stockDelta(prev: string | undefined, next: Answer, pills: number): number {
  if (next === "taken" && prev !== "taken") return -pills;
  if (next !== "taken" && prev === "taken") return pills;
  return 0;
}
export type AnswerItem = {
  medicationId: string;
  scheduledFor: string;
  /** O que está gravado agora (para saber se mexe no estoque). */
  prev?: DoseStatus | "missed" | "pending" | undefined;
  /** Comprimidos por vez (estoque). */
  pills?: number;
};

/**
 * Responder doses (Tomei / Não tomei / Adiar), uma ou várias.
 *
 * Correções feitas aqui (causa dos problemas dos botões):
 * - Erro ao salvar era engolido (a tela não mudava e nada avisava). Agora devolve ok/erro.
 * - Dois toques seguidos gravavam duas vezes e descontavam o estoque duas vezes. Agora cada
 *   dose fica travada enquanto salva, e o estoque só muda quando a resposta muda de verdade
 *   (tomei → não tomei devolve o comprimido ao estoque).
 * - A tela só mudava depois de recarregar a lista. Agora muda na hora (e volta se falhar),
 *   e a lista é recarregada do banco depois de salvar, em todas as abas.
 * - Uma linha por remédio e horário (chave única no banco): responder de novo corrige,
 *   não duplica.
 */
export function useDoseAnswer() {
  const qc = useQueryClient();
  const { upsert } = useSave("dose_logs");
  const lock = useRef(new Set<string>());
  const [busy, setBusy] = useState<string[]>([]);

  const answer = useCallback(
    async (items: AnswerItem[], status: Answer): Promise<boolean> => {
      const todo = items.filter(
        (i) => !lock.current.has(`${i.medicationId}|${i.scheduledFor}`) && i.prev !== status,
      );
      if (!todo.length) return true;
      const keys = todo.map((i) => `${i.medicationId}|${i.scheduledFor}`);
      keys.forEach((k) => lock.current.add(k));
      setBusy((b) => [...b, ...keys]);
      const at = new Date().toISOString();
      // Mostra na hora em todas as listas carregadas.
      qc.setQueriesData<DoseRow[]>({ queryKey: ["dose_logs"] }, (old) => {
        if (!Array.isArray(old)) return old;
        const next = [...old];
        for (const i of todo) {
          const idx = next.findIndex(
            (r) => r.medication_id === i.medicationId && r.scheduled_for === i.scheduledFor,
          );
          const row: DoseRow = {
            id: idx >= 0 ? next[idx]!.id : `tmp-${i.medicationId}-${i.scheduledFor}`,
            medication_id: i.medicationId,
            scheduled_for: i.scheduledFor,
            status,
            recorded_at: at,
          };
          if (idx >= 0) next[idx] = row;
          else next.push(row);
        }
        return next;
      });
      try {
        await upsert.mutateAsync({
          onConflict: "medication_id,scheduled_for",
          rows: todo.map((i) => ({
            medication_id: i.medicationId,
            scheduled_for: i.scheduledFor,
            status,
            recorded_at: at,
          })),
        });
        // Estoque: só quando a resposta muda de/para "tomado".
        for (const i of todo) {
          const delta = stockDelta(i.prev, status, i.pills ?? 1);
          if (delta) await adjustStock(i.medicationId, delta).catch(() => undefined);
        }
        void qc.invalidateQueries({ queryKey: ["medications"] });
        void qc.invalidateQueries({ queryKey: ["dose_log_changes"] });
        void logEvent(
          "info",
          status === "taken"
            ? "Ação: remédio marcado como tomado"
            : status === "skipped"
              ? "Ação: remédio marcado como não tomado"
              : "Ação: remédio adiado",
          {
            extra: {
              doses: todo.length,
              correcao: todo.some((i) => i.prev === "taken" || i.prev === "skipped"),
            },
          },
        );
        return true;
      } catch {
        void qc.invalidateQueries({ queryKey: ["dose_logs"] });
        return false;
      } finally {
        keys.forEach((k) => lock.current.delete(k));
        setBusy((b) => b.filter((k) => !keys.includes(k)));
      }
    },
    [qc, upsert],
  );

  return { answer, busy, isBusy: (key: string) => busy.includes(key) };
}

/**
 * Histórico → Apagar um lançamento de remédio (a resposta da dose).
 * Se estava "tomado", devolve os comprimidos ao estoque. Remédio de horário volta a
 * aparecer como sem resposta; remédio "quando precisar" some da lista.
 */
export function useDoseDelete() {
  const qc = useQueryClient();
  return useCallback(
    async (i: {
      medicationId: string;
      scheduledFor: string;
      prev?: string | undefined;
      pills?: number;
    }) => {
      await deleteWhere("dose_logs", {
        medication_id: i.medicationId,
        scheduled_for: i.scheduledFor,
      });
      qc.setQueriesData<DoseRow[]>({ queryKey: ["dose_logs"] }, (old) =>
        Array.isArray(old)
          ? old.filter(
              (r) => !(r.medication_id === i.medicationId && r.scheduled_for === i.scheduledFor),
            )
          : old,
      );
      if (i.prev === "taken")
        await adjustStock(i.medicationId, i.pills ?? 1).catch(() => undefined);
      void qc.invalidateQueries({ queryKey: ["dose_logs"] });
      void qc.invalidateQueries({ queryKey: ["medications"] });
      void logEvent("info", "Ação: lançamento de remédio apagado", {
        extra: { estavaTomado: i.prev === "taken" },
      });
    },
    [qc],
  );
}

/** Compatível com a tela inicial: marca várias doses de uma vez. */
export function useDoseActions() {
  const { answer, busy } = useDoseAnswer();
  return {
    mark: async (items: { medicationId: string; scheduledFor: string; status: Answer }[]) => {
      const st = items[0]?.status;
      if (!st) return;
      const ok = await answer(items, st);
      if (!ok) throw new Error("Não consegui salvar a resposta.");
    },
    pending: busy.length > 0,
  };
}

/** Excluir uma dose sem resposta que não era para existir: sai da lista, do histórico e das contas. */
export function useDoseRemove() {
  const qc = useQueryClient();
  return useCallback(
    async (medicationId: string, scheduledFor: string) => {
      await removeDose(medicationId, (f) =>
        withoutDose((f as Frequency | null) ?? { type: "daily" }, scheduledFor),
      );
      // "Não respondido" que o banco gravou de madrugada; se voltar, dropBeforeSince ignora.
      await deleteWhere("dose_logs", {
        medication_id: medicationId,
        scheduled_for: scheduledFor,
      }).catch(() => undefined);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["medications"] }),
        qc.invalidateQueries({ queryKey: ["dose_logs"] }),
      ]);
      void logEvent("info", "Ação: dose sem resposta excluída");
    },
    [qc],
  );
}

/** Dose com horário marcado: corrige quando a pessoa tomou de verdade (a dose e o estoque ficam iguais). */
export function useDoseRetime() {
  const qc = useQueryClient();
  return useCallback(
    async (medicationId: string, scheduledFor: string, at: string) => {
      await updateWhere(
        "dose_logs",
        { medication_id: medicationId, scheduled_for: scheduledFor },
        { recorded_at: at },
      );
      qc.setQueriesData<DoseRow[]>({ queryKey: ["dose_logs"] }, (old) =>
        Array.isArray(old)
          ? old.map((r) =>
              r.medication_id === medicationId && r.scheduled_for === scheduledFor
                ? { ...r, recorded_at: at }
                : r,
            )
          : old,
      );
      void qc.invalidateQueries({ queryKey: ["dose_logs"] });
      void logEvent("info", "Ação: horário de remédio corrigido");
    },
    [qc],
  );
}

/** "Só quando precisar": corrige o dia e a hora em que tomou (mesma anotação, estoque igual). */
export function useDoseMove() {
  const qc = useQueryClient();
  return useCallback(
    async (medicationId: string, oldAt: string, newAt: string) => {
      await updateWhere(
        "dose_logs",
        { medication_id: medicationId, scheduled_for: oldAt },
        { scheduled_for: newAt },
      );
      qc.setQueriesData<DoseRow[]>({ queryKey: ["dose_logs"] }, (old) =>
        Array.isArray(old)
          ? old.map((r) =>
              r.medication_id === medicationId && r.scheduled_for === oldAt
                ? { ...r, scheduled_for: newAt }
                : r,
            )
          : old,
      );
      void qc.invalidateQueries({ queryKey: ["dose_logs"] });
      void logEvent("info", "Ação: horário de remédio corrigido");
    },
    [qc],
  );
}
