import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { monthWeeks } from "@/lib/activities";

const WD = ["D", "S", "T", "Q", "Q", "S", "S"];

/** Calendário do mês com os dias em que fez pintados (e os minutos embaixo do dia). */
export function DayMap({
  days,
  from,
  to,
}: {
  /** Dia → minutos. */
  days: Map<string, number>;
  from: string;
  to: string;
}) {
  const last = [...days.keys()].sort().pop() ?? to;
  const [ym, setYm] = useState(last.slice(0, 7));
  const go = (n: number) => {
    const [y, m] = ym.split("-").map(Number) as [number, number];
    const d = new Date(y, m - 1 + n, 1);
    setYm(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  };
  const n = [...days.keys()].filter((d) => d.startsWith(ym)).length;
  const name = new Date(`${ym}-15T12:00`).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
  });
  const arrow = (dir: -1 | 1, off: boolean) => (
    <button
      type="button"
      disabled={off}
      aria-label={dir < 0 ? "Mês anterior" : "Mês seguinte"}
      onClick={() => go(dir)}
      className="press flex size-12 shrink-0 items-center justify-center rounded-xl border-2 disabled:opacity-30"
    >
      {dir < 0 ? <ChevronLeft aria-hidden /> : <ChevronRight aria-hidden />}
    </button>
  );
  return (
    <section className="rounded-2xl border-2 bg-card p-3" aria-label="Quando fez">
      <div className="flex items-center justify-between gap-2">
        {arrow(-1, ym <= from.slice(0, 7))}
        <h2 className="min-w-0 text-center text-lg font-bold leading-tight">
          <span className="block first-letter:uppercase">{name}</span>
          <span className="block text-base font-normal">
            Fez em {n === 1 ? "1 dia" : `${n} dias`}
          </span>
        </h2>
        {arrow(1, ym >= to.slice(0, 7))}
      </div>
      <table className="mt-2 w-full table-fixed border-separate border-spacing-1 text-center">
        <thead>
          <tr>
            {WD.map((d, i) => (
              <th key={i} className="text-sm">
                {d}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {monthWeeks(ym).map((w, i) => (
            <tr key={i}>
              {w.map((d, j) => {
                const min = d ? days.get(d) : undefined;
                const on = min !== undefined;
                return (
                  <td
                    key={j}
                    className={`h-11 rounded-lg p-0 leading-none ${on ? "mod-solid" : d && d >= from && d <= to ? "bg-muted" : "text-muted-foreground"}`}
                  >
                    {d ? (
                      <>
                        <span className={`block text-base ${on ? "font-bold" : ""}`}>
                          {Number(d.slice(8))}
                        </span>
                        {on ? <span className="block text-[0.7rem]">{min || "fez"}</span> : null}
                      </>
                    ) : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-base">O número pequeno é o total de minutos do dia.</p>
    </section>
  );
}
