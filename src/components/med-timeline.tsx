import { Check, Minus, X } from "lucide-react";
import { useFirst } from "@/components/compact";
import type { CellKind, TimeCell, Timeline } from "@/lib/med-timeline";

// Cor nunca vem sozinha: cada quadradinho tem também um sinal.
const CELL: Record<CellKind, string> = {
  all: "bg-success text-white",
  part: "bg-yellow-300 text-yellow-950",
  none: "bg-destructive text-white",
  open: "border-2 border-dashed border-foreground/60 bg-card",
  empty: "bg-muted",
};
const ICON = { all: Check, part: Minus, none: X, open: null, empty: null } as const;
const TEXT: Record<CellKind, string> = {
  all: "Tomou tudo",
  part: "Tomou parte",
  none: "Não tomou / sem resposta",
  open: "Falta responder",
  empty: "Sem dose",
};
const br = (k: string) => `${k.slice(8)}/${k.slice(5, 7)}`;
const times = (n: number) => `${n} ${n === 1 ? "vez" : "vezes"}`;
const cellText = (c: TimeCell, asNeeded: boolean) =>
  `${c.from === c.to ? br(c.from) : `${br(c.from)} a ${br(c.to)}`}: ${!c.total ? "sem dose" : asNeeded ? `tomou ${times(c.taken)}` : `tomou ${c.taken} de ${c.total}`}`;

function Square({
  kind,
  n,
  className = "",
}: {
  kind: CellKind;
  /** Quantas vezes, no lugar do sinal. */
  n?: number | undefined;
  className?: string;
}) {
  const Icon = ICON[kind];
  return (
    <span
      className={`flex items-center justify-center rounded ${CELL[kind]} ${className}`}
      aria-hidden
    >
      {n ? (
        <b className="text-sm leading-none">{n}</b>
      ) : Icon ? (
        <Icon className="size-4" strokeWidth={4} />
      ) : null}
    </span>
  );
}

/** Uma faixa por remédio: cada quadradinho é um dia; em períodos longos, cada barra é uma semana. */
export function MedTimeline({ t }: { t: Timeline }) {
  const [rows, more] = useFirst(t.rows, 4);
  if (!t.rows.length) return null;
  const few = t.step === 1 && (t.rows[0]?.cells.length ?? 0) <= 7;
  const kinds = (["all", "part", "none", "open", "empty"] as const).filter((k) =>
    t.rows.some((r) => r.cells.some((c) => c.kind === k)),
  );
  return (
    <section aria-label="Ao longo do tempo" className="space-y-3 rounded-2xl border-2 bg-card p-3">
      <div>
        <h2 className="text-xl font-bold leading-tight">Ao longo do tempo</h2>
        <p className="text-base">
          {t.step === 1
            ? "Cada quadradinho é um dia."
            : `Cada barra é ${t.step === 7 ? "uma semana" : "um mês"}. Quanto mais alta, mais tomou.`}
        </p>
      </div>
      {t.step === 1 ? (
        <ul
          className="flex flex-wrap gap-x-3 gap-y-0.5 text-base leading-tight"
          aria-label="O que cada cor quer dizer"
        >
          {kinds.map((k) => (
            <li key={k} className="flex items-center gap-1.5">
              <Square kind={k} className="size-5 shrink-0" />
              {TEXT[k]}
            </li>
          ))}
        </ul>
      ) : null}
      <ul className="divide-y-2">
        {rows.map((r) => (
          <li key={r.medId} className="space-y-1 py-3 last:pb-0">
            <p className="flex flex-wrap items-baseline justify-between gap-x-3 leading-tight">
              <span className="text-lg font-bold">{r.name}</span>
              <span className="text-base">
                {r.asNeeded ? (
                  <>
                    Tomou <b>{times(r.taken)}</b>
                  </>
                ) : (
                  <>
                    Tomou <b>{r.taken}</b> de {r.total}
                    {r.extra ? ` e mais ${times(r.extra)} quando precisou` : ""}
                  </>
                )}
              </span>
            </p>
            <div
              role="img"
              aria-label={`${r.name}. ${r.cells.map((c) => cellText(c, r.asNeeded)).join("; ")}`}
              className="grid gap-0.5"
              style={{
                gridTemplateColumns: `repeat(${few ? 7 : t.step === 1 ? Math.min(r.cells.length, 16) : Math.max(r.cells.length, 8)}, minmax(0, 1fr))`,
              }}
            >
              {r.cells.map((c) =>
                t.step === 1 ? (
                  <span key={c.from} title={cellText(c, r.asNeeded)} className="block text-center">
                    <Square
                      kind={c.kind}
                      n={r.asNeeded ? c.taken : undefined}
                      className={few ? "h-9" : "h-6"}
                    />
                    {few ? <span className="text-base tabular-nums">{c.from.slice(8)}</span> : null}
                  </span>
                ) : (
                  <span
                    key={c.from}
                    title={cellText(c, r.asNeeded)}
                    className="flex h-12 items-end overflow-hidden rounded bg-muted"
                  >
                    <span
                      className="block w-full rounded-t bg-success"
                      style={{
                        height: `${c.total ? (100 * c.taken) / (r.asNeeded ? Math.max(...r.cells.map((x) => x.taken)) : c.total) : 0}%`,
                      }}
                    />
                  </span>
                ),
              )}
            </div>
            {few ? null : (
              <p className="flex justify-between text-base tabular-nums" aria-hidden>
                <span>{br(r.cells[0]!.from)}</span>
                <span>{br(r.cells.at(-1)!.to)}</span>
              </p>
            )}
          </li>
        ))}
      </ul>
      {more}
    </section>
  );
}
