// Peças de tela dos Remédios (src/routes/_authenticated/remedios.tsx).
import { useEffect, useState } from "react";
import { AlertTriangle, Check, Clock, X } from "lucide-react";
import { STATE_TEXT, type DoseEntry, type DoseState } from "@/lib/med-doses";

/** Relógio da tela: atualiza a cada minuto (a Agenda vira o dia sozinha à meia-noite). */
export function useNow(stepMs = 60000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), stepMs);
    const vis = () => document.visibilityState === "visible" && setNow(new Date());
    document.addEventListener("visibilitychange", vis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [stepMs]);
  return now;
}

/** Selo colorido da situação da dose. */
export function StateBadge({ d }: { d: Pick<DoseEntry, "state" | "late"> }) {
  const cls: Record<DoseState, string> = {
    taken: "border-success bg-success text-white",
    skipped: "border-destructive bg-destructive text-destructive-foreground",
    missed: "border-orange-600 bg-orange-100 text-orange-900",
    pending: "border-yellow-500 bg-yellow-100 text-yellow-900",
  };
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span
        className={`inline-flex items-center gap-1 rounded-full border-2 px-3 py-0.5 text-base font-bold ${cls[d.state]}`}
      >
        {d.state === "taken" ? <Check className="size-5" aria-hidden /> : null}
        {d.state === "skipped" ? <X className="size-5" aria-hidden /> : null}
        {d.state === "missed" ? <AlertTriangle className="size-5" aria-hidden /> : null}
        {d.state === "pending" ? <Clock className="size-5" aria-hidden /> : null}
        {STATE_TEXT[d.state]}
      </span>
      {d.late ? (
        <span className="rounded-full border-2 border-amber-600 px-2 py-0.5 text-sm font-bold text-amber-900">
          Resposta tardia
        </span>
      ) : null}
    </span>
  );
}
