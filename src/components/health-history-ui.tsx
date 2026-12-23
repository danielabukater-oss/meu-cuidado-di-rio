import { useState } from "react";
import {
  Activity,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  HeartPulse,
  TriangleAlert,
} from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, XAxis, YAxis } from "recharts";
import {
  PERIOD_DAYS,
  filterText,
  TONE_DOT,
  parseHeight,
  type HistCat,
  type HistFilter,
  type Summary,
} from "@/lib/health-history";

const chip = (on: boolean) =>
  `press flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 px-3 text-lg font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;

/** Período: últimos 7, 15, 30, 60 ou 90 dias. */
export function PeriodBar({ days, onChange }: { days: number; onChange: (d: number) => void }) {
  return (
    <div className="space-y-1">
      <p className="text-base font-bold">Últimos dias</p>
      <div role="group" aria-label="Período" className="grid grid-cols-5 gap-1">
        {PERIOD_DAYS.map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={d === days}
            aria-label={`${d} dias`}
            className={`press flex min-h-12 items-center justify-center rounded-xl border-2 ${d === days ? "mod-solid mod-edge" : "bg-card"}`}
            onClick={() => onChange(d)}
          >
            <span className="text-xl font-bold">{d}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

const CATS: { k: HistCat; label: string }[] = [
  { k: "tudo", label: "Tudo" },
  { k: "sentir", label: "Se sentindo" },
  { k: "medir", label: "Medições" },
];

/**
 * Filtro em dois níveis: 1) Tudo / Se sentindo / Medições; 2) ao escolher um grupo, abre
 * a escolha de itens (vários de uma vez). A escolha de itens abre e fecha.
 */
export function HistFilterBar({
  f,
  onChange,
  symptoms,
  vitals,
}: {
  f: HistFilter;
  onChange: (f: HistFilter) => void;
  symptoms: { key: string; label: string }[];
  vitals: { key: string; label: string }[];
}) {
  const [open, setOpen] = useState(false);
  const items = f.cat === "sentir" ? symptoms : f.cat === "medir" ? vitals : [];
  const toggle = (k: string) =>
    onChange({ ...f, keys: f.keys.includes(k) ? f.keys.filter((x) => x !== k) : [...f.keys, k] });
  return (
    <div className="space-y-2">
      <p className="text-base font-bold">Mostrar</p>
      <div
        role="group"
        aria-label="O que mostrar"
        className="grid grid-cols-3 gap-2 letrao:grid-cols-1"
      >
        {CATS.map((c) => (
          <button
            key={c.k}
            type="button"
            aria-pressed={f.cat === c.k}
            className={`${chip(f.cat === c.k)} !px-1 !text-base leading-tight`}
            onClick={() => {
              onChange({ cat: c.k, keys: [] });
            }}
          >
            {c.label}
          </button>
        ))}
      </div>
      {f.cat !== "tudo" ? (
        <div className="rounded-xl border-2">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="press flex min-h-14 w-full items-center gap-2 px-3 text-left"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-lg font-bold">
                {f.cat === "sentir" ? "Quais sintomas?" : "Quais medições?"}
              </span>
              <span className="block truncate text-base text-muted-foreground">
                {filterText(f)}
              </span>
            </span>
            {open ? (
              <ChevronUp className="size-7 shrink-0" aria-hidden />
            ) : (
              <ChevronDown className="size-7 shrink-0" aria-hidden />
            )}
          </button>
          {open ? (
            items.length ? (
              <div
                role="group"
                aria-label={f.cat === "sentir" ? "Quais sintomas" : "Quais medições"}
                className="flex flex-wrap gap-2 border-t-2 p-2"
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
                    {m.label}
                  </button>
                ))}
              </div>
            ) : (
              <p className="border-t-2 p-3 text-lg">Nada anotado neste período.</p>
            )
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Altura para calcular o IMC (fica guardada no celular). */
export function HeightAsk({ onSave }: { onSave: (cm: number) => void }) {
  const [v, setV] = useState("");
  const [err, setErr] = useState(false);
  return (
    <div className="space-y-2 rounded-2xl border-2 border-dashed p-3">
      <p className="text-lg font-bold">Para ver o IMC do peso, qual é a sua altura?</p>
      <div className="flex gap-2">
        <input
          aria-label="Altura"
          inputMode="decimal"
          placeholder="Ex.: 1,65"
          className="min-h-14 w-full rounded-xl border-2 border-input bg-card px-3 text-xl"
          value={v}
          onChange={(e) => {
            setV(e.target.value);
            setErr(false);
          }}
        />
        <button
          type="button"
          className="press min-h-14 rounded-xl border-2 mod-solid mod-edge px-4 text-lg font-bold"
          onClick={() => {
            const cm = parseHeight(v);
            if (cm) onSave(cm);
            else setErr(true);
          }}
        >
          Salvar
        </button>
      </div>
      {err ? <p className="text-lg text-destructive">Diga a altura em metros. Ex.: 1,65</p> : null}
    </div>
  );
}

/** Linha de uma medição só (ex.: pressão máxima e mínima no período). */
export function VitalLine({
  title,
  unit,
  data,
}: {
  title: string;
  unit: string;
  data: { label: string; valor: number; valor2?: number }[];
}) {
  if (data.length < 2) return null;
  const two = data.some((d) => d.valor2 != null);
  return (
    <section className="space-y-1 rounded-2xl border-2 bg-card p-3">
      <h2 className="text-xl font-bold">
        {title} ({unit})
      </h2>
      {two ? <p className="text-base">Linha cheia = máxima · tracejada = mínima</p> : null}
      <div className="h-48" role="img" aria-label={`Gráfico de linha: ${title}`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 12, right: 12, left: -16, bottom: 0 }}>
            <CartesianGrid vertical={false} strokeDasharray="3 3" />
            <XAxis dataKey="label" tick={{ fontSize: 13 }} interval="preserveStartEnd" />
            <YAxis tick={{ fontSize: 13 }} domain={["auto", "auto"]} />
            <Line
              type="monotone"
              dataKey="valor"
              stroke="var(--mod)"
              strokeWidth={3}
              dot={{ r: 4 }}
            />
            {two ? (
              <Line
                type="monotone"
                dataKey="valor2"
                stroke="var(--mod)"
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

/** Resumo do período, só do que está filtrado. No geral, cada bloco abre o detalhado. */
export function SummaryCard({
  s,
  note,
  onOpen,
}: {
  s: Summary;
  note: string;
  /** Resumo geral: ver só os sintomas ou só as medições. */
  onOpen?: ((cat: "sentir" | "medir") => void) | undefined;
}) {
  return (
    <section
      aria-label={s.title}
      aria-live="polite"
      className="mod-tint space-y-3 rounded-2xl border-2 mod-edge p-3"
    >
      <div>
        <h2 className="text-2xl font-bold">{s.title}</h2>
        <p className="text-base">{s.period}</p>
      </div>
      {s.attention.length ? (
        <div className="rounded-xl border-2 border-destructive bg-card p-3">
          <p className="flex items-center gap-2 text-lg font-bold">
            <TriangleAlert className="size-6 shrink-0 text-destructive" aria-hidden /> Atenção
          </p>
          <ul className="mt-1 list-disc pl-6 text-lg">
            {s.attention.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {s.blocks.map((b) => {
        const Icon = b.cat === "sentir" ? HeartPulse : Activity;
        return (
          <div key={b.cat} className="rounded-xl border-2 bg-card p-3">
            {s.blocks.length > 1 || onOpen ? (
              <h3 className="flex items-center gap-2 text-xl font-bold">
                <Icon className="size-6 shrink-0" aria-hidden /> {b.title}
              </h3>
            ) : null}
            <p className="text-base text-muted-foreground">{b.total}</p>
            <ul className="divide-y-2">
              {b.items.map((i) => (
                <li key={i.key} className="py-1.5 last:pb-0">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 break-words text-lg font-bold">{i.name}</span>
                    <span className="shrink-0 text-right text-lg font-bold">{i.main}</span>
                  </div>
                  {/* No geral, o que está normal fica numa linha só. */}
                  {i.eval && !(onOpen && i.tone === "ok") ? (
                    <p className="flex items-center gap-1.5 text-base">
                      {i.tone ? (
                        <span
                          aria-hidden
                          className={`size-3 shrink-0 rounded-full ${TONE_DOT[i.tone]}`}
                        />
                      ) : null}
                      {i.eval}
                    </p>
                  ) : null}
                  {i.facts.length ? (
                    <dl className="mt-1 space-y-0.5 text-base">
                      {i.facts.map((x) => (
                        <div key={x.label} className="flex justify-between gap-3">
                          <dt className="text-muted-foreground">{x.label}</dt>
                          <dd className="text-right font-bold">{x.value}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : null}
                </li>
              ))}
            </ul>
            {onOpen ? (
              <button
                type="button"
                onClick={() => onOpen(b.cat)}
                className="press mt-2 flex min-h-12 w-full items-center justify-center gap-1 rounded-xl border-2 text-lg font-bold"
              >
                {b.cat === "sentir" ? "Ver só os sintomas" : "Ver só as medições"}
                {b.more ? ` (mais ${b.more})` : ""} <ChevronRight className="size-6" aria-hidden />
              </button>
            ) : null}
          </div>
        );
      })}
      <p className="text-base">{note}</p>
    </section>
  );
}
