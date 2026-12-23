import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

// Peças para telas curtas: quem usa não gosta de digitar nem de rolar.
// À vista fica só o essencial; o resto abre com um toque.

/** Linha que abre e fecha. O conteúdo continua montado: nada do que foi preenchido se perde. */
export function More({
  title = "Mais detalhes",
  sub,
  icon,
  tone = "",
  startOpen = false,
  children,
}: {
  title?: ReactNode;
  /** O que já foi preenchido ou o que tem dentro. */
  sub?: ReactNode;
  icon?: ReactNode;
  /** Cor da borda (ex.: aviso). */
  tone?: string;
  startOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(startOpen);
  return (
    <section className={`rounded-2xl border-2 bg-card ${tone}`}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="press flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left"
      >
        {icon}
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-bold leading-tight">{title}</span>
          {sub ? (
            <span className="block truncate text-base text-muted-foreground">{sub}</span>
          ) : null}
        </span>
        {open ? (
          <ChevronUp className="size-7 shrink-0" aria-hidden />
        ) : (
          <ChevronDown className="size-7 shrink-0" aria-hidden />
        )}
      </button>
      <div className={open ? "space-y-3 border-t-2 p-3" : "hidden"}>{children}</div>
    </section>
  );
}

/** Lista comprida: mostra os primeiros e um botão "Ver mais". */
export function useFirst<T>(list: T[], first: number, step = 10): [T[], ReactNode] {
  const [n, setN] = useState(first);
  const left = list.length - n;
  return [
    list.slice(0, n),
    left > 0 ? (
      <button
        type="button"
        onClick={() => setN(n + step)}
        className="press flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl border-2 bg-card text-lg font-bold"
      >
        <ChevronDown className="size-6" aria-hidden /> Ver mais ({left})
      </button>
    ) : null,
  ];
}
