// Peças de tela dos Remédios usadas no Histórico (src/routes/_authenticated/remedios.tsx)
// e no Relatório de remédios (área Relatórios).
import { useEffect, useState } from "react";
import { AlertTriangle, Check, ChevronDown, ChevronUp, Clock, Filter, X } from "lucide-react";
import { addDays } from "@/lib/med-schedule";
import { STATE_TEXT, summarize, type DoseEntry, type DoseState } from "@/lib/med-doses";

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

// ---------- Filtros (Histórico e Relatórios) ----------

export const chipCls = (on: boolean) =>
  `press flex min-h-14 items-center justify-center gap-1 rounded-xl border-2 px-2 text-lg font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;

export const STATES: DoseState[] = ["taken", "skipped", "missed"];

export type Filters = { from: string; to: string; medIds: string[]; states: DoseState[] };

export function FilterPanel({
  f,
  set,
  meds,
  today,
  periods,
  open,
  onToggle,
}: {
  f: Filters;
  set: (f: Filters) => void;
  meds: { id: string; name: string }[];
  today: string;
  periods: { days: number; label: string }[];
  open: boolean;
  onToggle: () => void;
}) {
  const input = "min-h-14 w-full rounded-xl border-2 border-input bg-card px-3 text-lg";
  const toggle = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);
  const n = (f.medIds.length ? 1 : 0) + (f.states.length ? 1 : 0);
  return (
    <section className="space-y-3 rounded-2xl border-2 bg-card p-3" aria-label="Filtros">
      <div role="group" aria-label="Período" className="grid grid-cols-3 gap-2">
        {periods.map((p) => {
          const fromK = addDays(today, -(p.days - 1));
          const on = f.from === fromK && f.to === today;
          return (
            <button
              key={p.days}
              type="button"
              aria-pressed={on}
              className={chipCls(on)}
              onClick={() => set({ ...f, from: fromK, to: today })}
            >
              {p.label}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="press flex min-h-14 w-full items-center gap-2 rounded-xl border-2 px-3 text-left text-lg font-bold"
      >
        <Filter className="size-6" aria-hidden />
        <span className="flex-1">
          Mais filtros{n ? ` (${n} escolhido${n > 1 ? "s" : ""})` : ""}: datas, remédio e situação
        </span>
        {open ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
      </button>
      {open ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <label className="text-lg font-bold">
              De
              <input
                type="date"
                className={input}
                value={f.from}
                max={f.to}
                onChange={(e) => e.target.value && set({ ...f, from: e.target.value })}
              />
            </label>
            <label className="text-lg font-bold">
              Até
              <input
                type="date"
                className={input}
                value={f.to}
                min={f.from}
                max={today}
                onChange={(e) => e.target.value && set({ ...f, to: e.target.value })}
              />
            </label>
          </div>
          <fieldset className="space-y-2">
            <legend className="text-lg font-bold">Remédios</legend>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={!f.medIds.length}
                className={chipCls(!f.medIds.length)}
                onClick={() => set({ ...f, medIds: [] })}
              >
                Todos
              </button>
              {meds.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={f.medIds.includes(m.id)}
                  className={chipCls(f.medIds.includes(m.id))}
                  onClick={() => set({ ...f, medIds: toggle(f.medIds, m.id) })}
                >
                  {m.name}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="space-y-2">
            <legend className="text-lg font-bold">Situação</legend>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={!f.states.length}
                className={chipCls(!f.states.length)}
                onClick={() => set({ ...f, states: [] })}
              >
                Todas
              </button>
              {STATES.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={f.states.includes(s)}
                  className={chipCls(f.states.includes(s))}
                  onClick={() => set({ ...f, states: toggle(f.states, s) })}
                >
                  {STATE_TEXT[s]}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      ) : null}
    </section>
  );
}

/** Contadores do dia: "3 tomadas · 1 não tomada · 1 sem resposta". */
export function DayCounts({ doses }: { doses: DoseEntry[] }) {
  const s = summarize(doses);
  const items = [
    { n: s.taken, t: s.taken === 1 ? "tomada" : "tomadas", c: "text-success" },
    { n: s.skipped, t: s.skipped === 1 ? "não tomada" : "não tomadas", c: "text-destructive" },
    { n: s.missed, t: "sem resposta", c: "text-amber-800" },
    ...(s.pending ? [{ n: s.pending, t: s.pending === 1 ? "pendente" : "pendentes", c: "" }] : []),
  ];
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-1 text-base font-bold">
      {items.map((i) => (
        <span key={i.t} className={i.c}>
          {i.n} {i.t}
        </span>
      ))}
    </span>
  );
}
