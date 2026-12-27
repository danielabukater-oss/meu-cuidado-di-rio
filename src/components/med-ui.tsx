// Peças de tela dos Remédios usadas no Histórico (src/routes/_authenticated/remedios.tsx)
// e no Relatório de remédios (área Relatórios).
import { useEffect, useState } from "react";
import { AlertTriangle, Check, Clock, X } from "lucide-react";
import { ChoiceFold, FilterBy, PeriodFold } from "@/components/report-filters";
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
  days,
  noPeriod,
}: {
  f: Filters;
  set: (f: Filters) => void;
  meds: { id: string; name: string }[];
  today: string;
  /** Opções de período (padrão: 7, 15, 30, 60 e 90 dias). */
  days?: readonly number[] | undefined;
  /** Período já escolhido fora (Relatórios → 7 ou 30 dias): esconde a caixa Período. */
  noPeriod?: boolean;
}) {
  type K = "remedio" | "situacao";
  const [focus, setFocus] = useState<K[]>(() => [
    ...(f.medIds.length ? (["remedio"] as const) : []),
    ...(f.states.length ? (["situacao"] as const) : []),
  ]);
  return (
    <section className="space-y-2 rounded-2xl border-2 bg-card p-3" aria-label="Filtros">
      {noPeriod ? null : (
        <PeriodFold
          from={f.from}
          to={f.to}
          today={today}
          days={days}
          onChange={(from, to) => set({ ...f, from, to })}
        />
      )}
      <FilterBy<K>
        options={[
          { key: "remedio", label: "Remédio" },
          { key: "situacao", label: "Situação" },
        ]}
        active={focus}
        onChange={(next, removed) => {
          setFocus(next);
          if (removed === "remedio") set({ ...f, medIds: [] });
          if (removed === "situacao") set({ ...f, states: [] });
        }}
      />
      {focus.includes("remedio") ? (
        <ChoiceFold
          title="Remédios"
          all="Todos"
          options={meds.map((m) => ({ value: m.id, label: m.name }))}
          value={f.medIds}
          onChange={(medIds) => set({ ...f, medIds })}
        />
      ) : null}
      {focus.includes("situacao") ? (
        <ChoiceFold
          title="Situação"
          all="Todas"
          options={STATES.map((st) => ({ value: st, label: STATE_TEXT[st] }))}
          value={f.states}
          onChange={(states) => set({ ...f, states: states as DoseState[] })}
        />
      ) : null}
    </section>
  );
}

/** Contadores do dia: "3 tomadas · 1 não tomada · 1 sem resposta". */
export function DayCounts({ doses }: { doses: DoseEntry[] }) {
  const s = summarize(doses);
  const items = [
    { n: s.takenAll, t: s.takenAll === 1 ? "tomada" : "tomadas", c: "text-success" },
    { n: s.skipped, t: s.skipped === 1 ? "não tomada" : "não tomadas", c: "text-destructive" },
    { n: s.missed, t: "sem resposta", c: "text-amber-800" },
    ...(s.pending ? [{ n: s.pending, t: s.pending === 1 ? "pendente" : "pendentes", c: "" }] : []),
  ];
  // Só o que tem: "0 tomadas" não ajuda e ocupa outra linha.
  const some = items.filter((i) => i.n > 0);
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-1 text-base font-bold">
      {(some.length ? some : items.slice(0, 1)).map((i) => (
        <span key={i.t} className={i.c}>
          {i.n} {i.t}
        </span>
      ))}
    </span>
  );
}
