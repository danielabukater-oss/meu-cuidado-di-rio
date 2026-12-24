import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronUp, Dot } from "lucide-react";
import { useFirst } from "@/components/compact";
import { TONE_DOT, type SummaryBlock, type Tone } from "@/lib/health-history";
import type { HealthCell, HealthMark, HealthRow } from "@/lib/health-timeline";

// Mesmo desenho do Histórico de remédios: uma faixa por item, um quadradinho por dia.
// Cor nunca vem sozinha: tem também a seta, o certinho ou o número da força.
const TONE: Record<Tone, string> = {
  ok: "bg-success text-white",
  warn: "bg-yellow-300 text-yellow-950",
  bad: "bg-destructive text-white",
};
const br = (k: string) => `${k.slice(8)}/${k.slice(5, 7)}`;
const cellText = (c: HealthCell) =>
  `${c.from === c.to ? br(c.from) : `${br(c.from)} a ${br(c.to)}`}: ${c.text}`;

function Mark({ mark }: { mark: HealthMark }) {
  const cls = "size-4";
  if (typeof mark === "number") return <span className="text-base font-bold">{mark}</span>;
  if (mark === "ok") return <Check className={cls} strokeWidth={4} />;
  if (mark === "up") return <ArrowUp className={cls} strokeWidth={4} />;
  if (mark === "down") return <ArrowDown className={cls} strokeWidth={4} />;
  return <Dot className="size-5" strokeWidth={6} />;
}

function Square({
  tone,
  mark,
  className = "",
}: {
  tone: Tone | null;
  mark: HealthMark | null;
  className?: string;
}) {
  return (
    <span
      className={`flex items-center justify-center overflow-hidden rounded leading-none ${mark === null ? "bg-muted" : tone ? TONE[tone] : "bg-slate-500 text-white"} ${className}`}
      aria-hidden
    >
      {mark === null ? null : <Mark mark={mark} />}
    </span>
  );
}

type Key = [Tone | null, HealthMark | null, string];
const LEGEND: Record<SummaryBlock["cat"], Key[]> = {
  sentir: [
    ["ok", 2, "Fraco (0 a 2)"],
    ["warn", 3, "Médio (3)"],
    ["bad", 5, "Forte (4 e 5)"],
    [null, null, "Sem anotação"],
  ],
  medir: [
    ["ok", "ok", "Normal"],
    ["warn", "up", "Atenção"],
    ["bad", "up", "Fora do normal"],
    [null, null, "Sem medição"],
  ],
};

const DOT: Key = [null, "dot", "Só anotado"];

/** Sintomas ou medições ao longo do tempo. Tocar numa faixa abre os detalhes dela. */
export function HealthTimeline({
  block,
  rows,
  step,
  detail,
}: {
  block: SummaryBlock;
  rows: Map<string, HealthRow>;
  step: 1 | 7 | 30;
  /** Mais alguma coisa ao abrir (ex.: gráfico de linha da medição). */
  detail?: (key: string) => ReactNode;
}) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const dots = block.items.some((i) => rows.get(i.key)?.cells.some((c) => c.mark === "dot"));
  const [items, more] = useFirst(block.items, 5);
  const unit = step === 1 ? "um dia" : step === 7 ? "uma semana" : "um mês";
  return (
    <section aria-label={block.title} className="space-y-3 rounded-2xl border-2 bg-card p-3">
      <div>
        <h2 className="text-xl font-bold leading-tight">{block.title}</h2>
        <p className="text-base">
          Cada quadradinho é {unit}
          {step > 1 ? (block.cat === "medir" ? ", na pior medição" : ", no dia mais forte") : ""}.
          {block.cat === "medir" ? " ↑ acima do normal, ↓ abaixo." : ""}
        </p>
      </div>
      <ul
        className="flex flex-wrap gap-x-3 gap-y-0.5 text-base leading-tight"
        aria-label="O que cada cor quer dizer"
      >
        {[...LEGEND[block.cat], ...(dots ? [DOT] : [])].map(([tone, mark, t]) => (
          <li key={t} className="flex items-center gap-1.5">
            <Square tone={tone} mark={mark} className="size-5 shrink-0" />
            {t}
          </li>
        ))}
      </ul>
      <ul className="divide-y-2">
        {items.map((i) => {
          const cells = rows.get(i.key)?.cells ?? [];
          const few = step === 1 && cells.length <= 7;
          const open = openKey === i.key;
          const first = cells[0];
          const last = cells.at(-1);
          return (
            <li key={i.key} className="py-2 last:pb-0">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpenKey(open ? null : i.key)}
                className="press block w-full space-y-1 text-left"
              >
                <span className="flex items-center gap-2 leading-tight">
                  <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3">
                    <span className="min-w-0 break-words text-lg font-bold">{i.name}</span>
                    <span className="text-base">
                      {block.cat === "medir" ? "Última: " : ""}
                      <b>{i.main}</b>
                    </span>
                  </span>
                  {open ? (
                    <ChevronUp className="size-6 shrink-0" aria-hidden />
                  ) : (
                    <ChevronDown className="size-6 shrink-0" aria-hidden />
                  )}
                </span>
                <span
                  role="img"
                  aria-label={cells
                    .filter((c) => c.n)
                    .map(cellText)
                    .join("; ")}
                  className="grid gap-0.5"
                  style={{
                    gridTemplateColumns: `repeat(${few ? 7 : Math.max(8, Math.min(cells.length, 16))}, minmax(0, 1fr))`,
                  }}
                >
                  {cells.map((c) => (
                    <span key={c.from} title={cellText(c)} className="block text-center">
                      <Square tone={c.tone} mark={c.mark} className={few ? "h-9" : "h-6"} />
                      {few ? (
                        <span className="text-base tabular-nums">{c.from.slice(8)}</span>
                      ) : null}
                    </span>
                  ))}
                </span>
                {few || !first || !last ? null : (
                  <span className="flex justify-between text-base tabular-nums" aria-hidden>
                    <span>{br(first.from)}</span>
                    <span>{br(last.to)}</span>
                  </span>
                )}
              </button>
              {open ? (
                <div className="space-y-2 pt-1">
                  {i.eval ? (
                    <p className="flex items-center gap-1.5 text-lg">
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
                    <dl className="space-y-0.5 text-lg">
                      {i.facts.map((x) => (
                        <div key={x.label} className="flex justify-between gap-3">
                          <dt className="text-muted-foreground">{x.label}</dt>
                          <dd className="text-right font-bold">{x.value}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : null}
                  {detail?.(i.key)}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {more}
    </section>
  );
}
