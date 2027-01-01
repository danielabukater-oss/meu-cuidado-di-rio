import type { ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { TONE_DOT, type Tone } from "@/lib/health-history";

// Histórico dia a dia, igual em Como estou, Remédios e Consultas: o dia é título e cada
// anotação é uma linha com a hora em destaque, o que foi e a situação.

/** Data em branco numa caixa preta: "01/01". */
export function DateTag({ children }: { children: ReactNode }) {
  return (
    <span className="inline-block whitespace-nowrap rounded-lg bg-black px-2 py-0.5 leading-tight tabular-nums text-white">
      {children}
    </span>
  );
}

export function HistDay({
  title,
  sub,
  children,
}: {
  /** "Segunda, 28/12": a data vai numa caixa preta, em branco. */
  title: string;
  /** Resumo do dia, pequeno, ao lado do título. */
  sub?: string | undefined;
  children: ReactNode;
}) {
  const [name, date] = title.split(", ");
  return (
    // Um dia com a cor da parte do app, o seguinte branco: dá para ver onde cada dia começa.
    <section
      aria-label={title}
      className="-mx-2 rounded-xl border-2 bg-card px-2 pt-2 odd:bg-[var(--mod-soft)]"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="flex flex-wrap items-center gap-2 text-xl font-bold leading-tight">
          {name} <DateTag>{date}</DateTag>
        </h3>
        {sub ? <p className="text-base leading-tight">{sub}</p> : null}
      </div>
      <ul className="divide-y-2">{children}</ul>
    </section>
  );
}

/** Uma anotação por linha; abre e fecha no toque. */
export function HistRow({
  time,
  title,
  status,
  tone,
  sub,
  open,
  onToggle,
  children,
}: {
  time: ReactNode;
  title: ReactNode;
  /** Situação (ex.: Tomou, Não tomou, Normal), com a bolinha da cor. */
  status?: string | undefined;
  tone?: Tone | null | undefined;
  /** Segunda linha, mais fraca. */
  sub?: string | undefined;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="press flex min-h-12 w-full items-center gap-2 py-1.5 text-left"
      >
        <span className="w-16 shrink-0 text-xl font-bold tabular-nums leading-tight">{time}</span>
        <span className="min-w-0 flex-1 break-words leading-tight">
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span className="min-w-0 text-lg leading-tight">{title}</span>
            {status ? (
              <span className="flex items-center gap-1.5 text-base">
                {tone ? (
                  <span aria-hidden className={`size-3 shrink-0 rounded-full ${TONE_DOT[tone]}`} />
                ) : null}
                {status}
              </span>
            ) : null}
          </span>
          {sub ? (
            <span className="block text-base leading-tight text-muted-foreground">{sub}</span>
          ) : null}
        </span>
        {open ? (
          <ChevronUp className="size-6 shrink-0" aria-hidden />
        ) : (
          <ChevronDown className="size-6 shrink-0" aria-hidden />
        )}
      </button>
      {open ? <div className="space-y-2 pb-3">{children}</div> : null}
    </li>
  );
}
