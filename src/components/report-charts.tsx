import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3, ChevronDown, ChevronUp } from "lucide-react";
import { useState, type ReactNode } from "react";
import { More } from "@/components/compact";
import { fmtMoney } from "@/lib/appointments";
import type { Chart } from "@/lib/reports";

// Gráficos: ficam só na Evolução e nos Históricos, nunca em Compartilhar.

/** "Gráficos", fechado: só os que têm dados. Gasto já aparece em "Quanto gastou". */
export function ReportCharts({ charts, children }: { charts: Chart[]; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const list = charts.filter((c) => !c.pdfOnly && !c.money && c.items.some((i) => i.value > 0));
  if (!list.length) return null;
  return (
    <section className="rounded-2xl border-2 bg-card">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="press flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left"
      >
        <BarChart3 className="size-7 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-bold leading-tight">Gráficos</span>
          <span className="block text-base text-muted-foreground">Toque para ver</span>
        </span>
        {open ? (
          <ChevronUp className="size-7 shrink-0" aria-hidden />
        ) : (
          <ChevronDown className="size-7 shrink-0" aria-hidden />
        )}
      </button>
      {/* Só monta ao abrir: gráfico pesa e a maioria das vezes ninguém abre. */}
      {open ? (
        <div className="space-y-3 border-t-2 p-3">
          {children}
          {list.map((c) => (
            <ChartCard key={c.title} chart={{ ...c, open: false }} />
          ))}
        </div>
      ) : null}
    </section>
  );
}

export function ChartCard({ chart }: { chart: Chart }) {
  const items = chart.items;
  const has = items.some((i) => i.value > 0);
  const fmt = (v: unknown) =>
    typeof v === "number" && v > 0
      ? chart.money
        ? fmtMoney(v)
        : `${Number.isInteger(v) ? v : v.toFixed(1).replace(".", ",")}${chart.unit ?? ""}`
      : "";
  // Resumo do gráfico fechado: o maior valor.
  const top = has ? items.reduce((a, b) => (b.value > a.value ? b : a)) : undefined;
  return (
    <More
      title={chart.title}
      sub={chart.open ? undefined : top ? `${top.label}: ${fmt(top.value)}` : "Ainda sem dados"}
      startOpen={!!chart.open}
    >
      {!has ? (
        <p className="text-lg text-muted-foreground">Ainda sem dados para este gráfico.</p>
      ) : chart.time ? (
        <div className="h-64" role="img" aria-label={`Gráfico: ${chart.title}`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={items} margin={{ top: 24, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="label" tick={{ fontSize: 13 }} interval="preserveStartEnd" />
              <YAxis tick={{ fontSize: 13 }} allowDecimals={false} />
              <Bar dataKey="value" fill="var(--mod)" radius={[6, 6, 0, 0]}>
                {items.length <= 12 ? (
                  <LabelList dataKey="value" position="top" formatter={fmt} fontSize={14} />
                ) : null}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <ul className="space-y-2" aria-label={chart.title}>
          {items
            .slice()
            .sort((a, b) => (chart.keep ? 0 : b.value - a.value))
            .map((i) => {
              const max = Math.max(...items.map((x) => x.value), 1);
              return (
                <li
                  key={i.label}
                  className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-2 text-lg"
                >
                  <span
                    className={`font-bold ${chart.money ? "break-words leading-tight" : "truncate"}`}
                  >
                    {i.label}
                  </span>
                  <span className="h-5 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <span
                      className="mod-solid block h-full"
                      style={{ width: `${(i.value / max) * 100}%` }}
                    />
                  </span>
                  <span className={`text-right ${chart.money ? "" : "w-14"}`}>
                    {fmt(i.value) || "0"}
                  </span>
                </li>
              );
            })}
        </ul>
      )}
    </More>
  );
}
