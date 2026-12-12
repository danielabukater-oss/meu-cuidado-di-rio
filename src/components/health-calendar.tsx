import { ChevronLeft, ChevronRight } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, XAxis, YAxis } from "recharts";
import {
  addMonths,
  monthGrid,
  monthTitle,
  type DayInfo,
  type HistCat,
  type HistFilter,
  type Mark,
} from "@/lib/health-history";

const WEEK = ["D", "S", "T", "Q", "Q", "S", "S"];
const WEEK_FULL = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

const chip = (on: boolean) =>
  `press flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 px-3 text-lg font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;

/** Mês anterior / próximo. */
export function MonthNav({
  ym,
  maxYm,
  onChange,
}: {
  ym: string;
  maxYm: string;
  onChange: (ym: string) => void;
}) {
  const btn =
    "press flex min-h-14 w-14 shrink-0 items-center justify-center rounded-xl border-2 bg-card disabled:opacity-40";
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        aria-label="Mês anterior"
        className={btn}
        onClick={() => onChange(addMonths(ym, -1))}
      >
        <ChevronLeft className="size-8" aria-hidden />
      </button>
      <p className="flex-1 text-center text-2xl font-bold" aria-live="polite">
        {monthTitle(ym)}
      </p>
      <button
        type="button"
        aria-label="Próximo mês"
        className={btn}
        disabled={ym >= maxYm}
        onClick={() => onChange(addMonths(ym, 1))}
      >
        <ChevronRight className="size-8" aria-hidden />
      </button>
    </div>
  );
}

/** Calendário do mês: cada dia mostra bolinhas coloridas do que teve. Toque para ver o dia. */
export function MonthCalendar({
  ym,
  days,
  colors,
  today,
  selected,
  onSelect,
}: {
  ym: string;
  days: Record<string, DayInfo>;
  colors: Record<string, string>;
  today: string;
  selected: string | null;
  onSelect: (day: string | null) => void;
}) {
  return (
    <div role="grid" aria-label={`Calendário de ${monthTitle(ym)}`} className="space-y-1">
      <div role="row" className="grid grid-cols-7 gap-1">
        {WEEK.map((w, i) => (
          <span
            key={i}
            role="columnheader"
            aria-label={WEEK_FULL[i]}
            className="text-center text-base font-bold text-muted-foreground"
          >
            {w}
          </span>
        ))}
      </div>
      {monthGrid(ym).map((week, wi) => (
        <div role="row" key={wi} className="grid grid-cols-7 gap-1">
          {week.map((d, i) => {
            if (!d) return <span key={i} role="gridcell" />;
            const info = days[d];
            const marks = info?.marks ?? [];
            const future = d > today;
            const on = selected === d;
            const label = `Dia ${Number(d.slice(8))}: ${
              marks.length ? marks.map((m) => m.label).join(", ") : "nada anotado"
            }`;
            return (
              <span key={d} role="gridcell">
                <button
                  type="button"
                  aria-label={label}
                  aria-pressed={on}
                  disabled={future || !marks.length}
                  onClick={() => onSelect(on ? null : d)}
                  className={`press flex h-16 w-full flex-col items-center justify-start gap-1 rounded-lg border-2 pt-1 ${
                    on
                      ? "mod-edge mod-tint border-4"
                      : marks.length
                        ? "bg-card"
                        : "border-transparent bg-muted/40 text-muted-foreground"
                  } ${d === today ? "ring-2 ring-foreground" : ""} disabled:opacity-60`}
                >
                  <span className="text-lg font-bold leading-none">{Number(d.slice(8))}</span>
                  {marks.length ? (
                    <span className="flex flex-wrap justify-center gap-0.5" aria-hidden>
                      {marks.slice(0, 4).map((m) => (
                        <span
                          key={m.key}
                          className={`size-3 ${m.cat === "medir" ? "rounded-sm" : "rounded-full"}`}
                          style={{ background: colors[m.key] }}
                        />
                      ))}
                      {marks.length > 4 ? (
                        <span className="text-xs font-bold leading-3">+{marks.length - 4}</span>
                      ) : null}
                    </span>
                  ) : null}
                </button>
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** Legenda das cores: bolinha = Se sentindo, quadradinho = Medição. */
export function Legend({ marks, colors }: { marks: Mark[]; colors: Record<string, string> }) {
  if (!marks.length) return null;
  return (
    <ul aria-label="Legenda" className="flex flex-wrap gap-x-4 gap-y-1 text-base">
      {marks.map((m) => (
        <li key={m.key} className="flex items-center gap-1.5">
          <span
            aria-hidden
            className={`size-4 ${m.cat === "medir" ? "rounded-sm" : "rounded-full"}`}
            style={{ background: colors[m.key] }}
          />
          {m.label}
        </li>
      ))}
    </ul>
  );
}

const CATS: { k: HistCat; label: string }[] = [
  { k: "tudo", label: "Tudo" },
  { k: "sentir", label: "Se sentindo" },
  { k: "medir", label: "Medições" },
];

/** Filtro em dois passos: 1) Tudo / Se sentindo / Medições; 2) itens específicos. */
export function HistFilterBar({
  f,
  onChange,
  symptoms,
  vitals,
  colors,
}: {
  f: HistFilter;
  onChange: (f: HistFilter) => void;
  symptoms: Mark[];
  vitals: Mark[];
  colors: Record<string, string>;
}) {
  const items = f.cat === "sentir" ? symptoms : f.cat === "medir" ? vitals : [];
  const toggle = (k: string) =>
    onChange({
      ...f,
      keys: f.keys.includes(k) ? f.keys.filter((x) => x !== k) : [...f.keys, k],
    });
  return (
    <section className="space-y-2 rounded-2xl border-2 bg-card p-3">
      <h2 className="text-xl font-bold">O que mostrar?</h2>
      <div role="group" aria-label="O que mostrar" className="grid grid-cols-3 gap-2">
        {CATS.map((c) => (
          <button
            key={c.k}
            type="button"
            aria-pressed={f.cat === c.k}
            className={chip(f.cat === c.k)}
            onClick={() => onChange({ cat: c.k, keys: [] })}
          >
            {c.label}
          </button>
        ))}
      </div>
      {f.cat !== "tudo" ? (
        items.length ? (
          <>
            <p className="text-base">
              {f.cat === "sentir" ? "Quais sintomas?" : "Quais medições?"} Pode tocar em mais de um.
            </p>
            <div
              role="group"
              aria-label={f.cat === "sentir" ? "Quais sintomas" : "Quais medições"}
              className="flex flex-wrap gap-2"
            >
              <button
                type="button"
                aria-pressed={!f.keys.length}
                className={chip(!f.keys.length)}
                onClick={() => onChange({ ...f, keys: [] })}
              >
                {f.cat === "sentir" ? "Todos" : "Todas"}
              </button>
              {items.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  aria-pressed={f.keys.includes(m.key)}
                  className={chip(f.keys.includes(m.key))}
                  onClick={() => toggle(m.key)}
                >
                  <span
                    aria-hidden
                    className={`size-3.5 shrink-0 ${m.cat === "medir" ? "rounded-sm" : "rounded-full"}`}
                    style={{ background: colors[m.key] }}
                  />
                  {m.label}
                </button>
              ))}
            </div>
          </>
        ) : (
          <p className="text-lg">Nada anotado neste mês.</p>
        )
      ) : null}
    </section>
  );
}

/** Linha de uma medição só (ex.: pressão máxima e mínima ao longo do mês). */
export function VitalLine({
  title,
  unit,
  data,
  color,
}: {
  title: string;
  unit: string;
  data: { label: string; valor: number; valor2?: number }[];
  color: string;
}) {
  if (data.length < 2) return null;
  const two = data.some((d) => d.valor2 != null);
  return (
    <section className="space-y-1 rounded-2xl border-2 bg-card p-3">
      <h2 className="text-xl font-bold">
        {title} no mês ({unit})
      </h2>
      {two ? <p className="text-base">Linha cheia = máxima · tracejada = mínima</p> : null}
      <div className="h-56" role="img" aria-label={`Gráfico de linha: ${title}`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 12, right: 12, left: -16, bottom: 0 }}>
            <CartesianGrid vertical={false} strokeDasharray="3 3" />
            <XAxis dataKey="label" tick={{ fontSize: 13 }} interval="preserveStartEnd" />
            <YAxis tick={{ fontSize: 13 }} domain={["auto", "auto"]} />
            <Line type="monotone" dataKey="valor" stroke={color} strokeWidth={3} dot={{ r: 4 }} />
            {two ? (
              <Line
                type="monotone"
                dataKey="valor2"
                stroke={color}
                strokeWidth={3}
                strokeDasharray="6 4"
                dot={{ r: 4 }}
              />
            ) : null}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
