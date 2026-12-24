import { useState, type ReactNode } from "react";
import { CalendarRange } from "lucide-react";
import { Field } from "@/components/big-ui";
import { PeriodBar } from "@/components/health-history-ui";
import { addDays } from "@/lib/med-schedule";

/** Período igual nos históricos: 7 a 90 dias num toque, ou "Escolher datas" (de / até). */
export function usePeriod(
  today: string,
  start: number,
): {
  from: string;
  to: string;
  /** Últimos N dias; 0 = datas escolhidas. */
  days: number;
  node: ReactNode;
} {
  const [days, setDays] = useState(start);
  const [dates, setDates] = useState({ from: addDays(today, 1 - start), to: today });
  const { from, to } = days === 0 ? dates : { from: addDays(today, 1 - days), to: today };
  const node = (
    <>
      <PeriodBar days={days} onChange={setDays} />
      <button
        type="button"
        aria-pressed={days === 0}
        onClick={() => {
          if (days === 0) return setDays(start);
          setDates({ from, to });
          setDays(0);
        }}
        className={`press flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border-2 px-3 text-lg font-bold ${days === 0 ? "mod-solid mod-edge" : "bg-card"}`}
      >
        <CalendarRange className="size-6 shrink-0" aria-hidden /> Escolher datas
      </button>
      {days === 0 ? (
        <div className="grid grid-cols-2 gap-2 letrao:grid-cols-1 [&_input]:px-2 [&_input]:text-base">
          <Field
            id="hist-from"
            type="date"
            label="De"
            value={from}
            max={to}
            onChange={(e) => {
              const v = e.target.value;
              if (v && v <= today) setDates({ from: v, to: v > to ? v : to });
            }}
          />
          <Field
            id="hist-to"
            type="date"
            label="Até"
            value={to}
            max={today}
            onChange={(e) => {
              const v = e.target.value > today ? today : e.target.value;
              if (v) setDates({ from: v < from ? v : from, to: v });
            }}
          />
        </div>
      ) : null}
    </>
  );
  return { from, to, days, node };
}
