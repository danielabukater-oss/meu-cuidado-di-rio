// Período numa caixa só: mostra o que está escolhido, abre no toque e se fecha ao escolher.
import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, CalendarRange } from "lucide-react";
import { EasyDate } from "@/components/easy-date";
import { addDays } from "@/lib/med-schedule";
import { REPORT_DAYS, periodChoice, periodLabel } from "@/lib/report-period";

const fChip = (on: boolean) =>
  `press flex min-h-14 items-center justify-center gap-1 rounded-xl border-2 px-2 text-lg font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;

/** Caixa que abre e fecha, com o título e o que está escolhido. */
export function FilterFold({
  title,
  summary,
  open,
  onToggle,
  children,
}: {
  title: string;
  summary: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div className="rounded-xl border-2 bg-card">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="press flex min-h-14 w-full items-center gap-2 px-3 py-1 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold text-muted-foreground">{title}</span>
          <span className="block truncate text-lg font-bold">{summary}</span>
        </span>
        {open ? (
          <ChevronUp className="size-7 shrink-0" aria-hidden />
        ) : (
          <ChevronDown className="size-7 shrink-0" aria-hidden />
        )}
      </button>
      {open ? <div className="space-y-2 border-t-2 p-2">{children}</div> : null}
    </div>
  );
}

/** Período: 7, 15, 30, 60, 90 dias ou "Editar datas" (de / até). */
export function PeriodFold({
  from,
  to,
  today,
  onChange,
  days,
  everything,
}: {
  from: string;
  to: string;
  today: string;
  onChange: (from: string, to: string) => void;
  days?: readonly number[] | undefined;
  /** Oferece "Tudo" (sem limite de datas, com o que ainda vai acontecer). */
  everything?: { from: string; to: string };
}) {
  const isAll = !!everything && from === everything.from && to === everything.to;
  const opts = days ?? REPORT_DAYS;
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState(false);
  const [a, setA] = useState(from);
  const [b, setB] = useState(to);
  const cur = periodChoice(from, to, today);
  const pick = (f: string, t: string) => {
    onChange(f, t);
    setOpen(false);
    setEdit(false);
  };
  return (
    <FilterFold
      title="Período"
      summary={isAll ? "Tudo, com o que está marcado" : periodLabel(from, to, today)}
      open={open}
      onToggle={() => {
        setOpen(!open);
        setA(isAll ? today : from);
        setB(isAll ? today : to);
      }}
    >
      <div role="group" aria-label="Período" className="grid grid-cols-3 gap-2">
        {opts.map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={cur === d}
            className={fChip(cur === d)}
            onClick={() => pick(addDays(today, -(d - 1)), today)}
          >
            {d === 1 ? "Hoje" : `${d} dias`}
          </button>
        ))}
      </div>
      {everything ? (
        <button
          type="button"
          aria-pressed={isAll}
          onClick={() => pick(everything.from, everything.to)}
          className={`${fChip(isAll)} w-full`}
        >
          Tudo, com o que está marcado
        </button>
      ) : null}
      <button
        type="button"
        aria-expanded={edit}
        aria-pressed={cur === null && !isAll}
        onClick={() => setEdit(!edit)}
        className={`${fChip(cur === null && !isAll)} w-full`}
      >
        <CalendarRange className="size-6" aria-hidden /> Editar datas
      </button>
      {edit ? (
        <div className="space-y-2">
          <EasyDate
            id="periodo-de"
            label="De"
            compact
            side={everything ? "any" : "past"}
            value={a}
            onChange={(d) => d && setA(d)}
          />
          <EasyDate
            id="periodo-ate"
            label="Até"
            compact
            side={everything ? "any" : "past"}
            max={everything ? undefined : today}
            value={b}
            onChange={(d) => d && setB(!everything && d > today ? today : d)}
          />
          <button
            type="button"
            className="press min-h-14 w-full rounded-xl border-2 mod-solid mod-edge text-lg font-bold"
            onClick={() => pick(a <= b ? a : b, a <= b ? b : a)}
          >
            Usar estas datas
          </button>
        </div>
      ) : null}
    </FilterFold>
  );
}
