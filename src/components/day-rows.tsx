import type { ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

// Lista por dia, igual em Consultas e no Histórico de remédios: tudo num cartão só,
// cada linha fechada, e filtros de uma linha.

/** Linhas agrupadas num cartão só, separadas por um risco. */
export const ROWS = "divide-y-2 overflow-hidden rounded-2xl border-2 bg-card";

/** Linha que abre no toque: dia num quadradinho, título e um sinal à direita. */
export function DayRow({
  at,
  title,
  sub,
  line,
  mark,
  strong = false,
  warn = false,
  open,
  onToggle,
  children,
}: {
  at: Date;
  title: ReactNode;
  sub?: ReactNode;
  /** Terceira linha (hora, ou o que falta fazer). */
  line?: ReactNode;
  /** Sinal à direita (feita, não fui). */
  mark?: ReactNode;
  strong?: boolean;
  warn?: boolean;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <li className={warn ? "bg-yellow-50" : ""}>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="press flex min-h-20 w-full items-center gap-[10px] px-[10px] py-3 text-left"
      >
        <span
          className={`flex w-14 shrink-0 flex-col items-center rounded-xl py-1 leading-none ${strong ? "mod-solid" : "mod-tint"}`}
        >
          <span className="text-2xl font-bold leading-tight tabular-nums">
            {String(at.getDate()).padStart(2, "0")}
          </span>
          <span className="pb-1 text-sm font-bold">
            {at.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "")}
          </span>
        </span>
        <span className="min-w-0 flex-1 break-words leading-tight">
          <span className="block text-lg font-bold leading-tight">{title}</span>
          {sub ? <span className="block text-base leading-tight">{sub}</span> : null}
          {line ? <span className="mt-0.5 block">{line}</span> : null}
        </span>
        <span className="flex shrink-0 flex-col items-center gap-1">
          {mark}
          {open ? (
            <ChevronUp className="size-6" aria-hidden />
          ) : (
            <ChevronDown className="size-6" aria-hidden />
          )}
        </span>
      </button>
      {open ? <div className="space-y-2 px-3 pb-3 text-lg">{children}</div> : null}
    </li>
  );
}

/** Filtro de uma linha: abre a lista do próprio celular. Fica colorido quando está filtrando. */
export function Pick({
  label,
  all,
  value,
  options,
  onChange,
  empty = "*",
}: {
  label: string;
  /** Opção que mostra tudo (sem ela, só as opções da lista). */
  all?: string;
  value: string;
  options: { key: string; label: string }[];
  onChange: (v: string) => void;
  /** Valor que não conta como filtro ligado. */
  empty?: string;
}) {
  return (
    <label className="block min-w-0 text-base font-bold">
      {label}
      <span className="relative mt-1 block">
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`min-h-12 w-full appearance-none truncate rounded-xl border-2 pl-3 pr-10 text-base font-bold ${value === empty ? "bg-card" : "mod-tint mod-edge"}`}
        >
          {all ? <option value="*">{all}</option> : null}
          {options.map((o) => (
            <option key={o.key} value={o.key}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2"
          aria-hidden
        />
      </span>
    </label>
  );
}
