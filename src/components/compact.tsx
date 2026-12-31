import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronsDownUp, ChevronsUpDown, ChevronUp } from "lucide-react";

// Peças para telas curtas: quem usa não gosta de digitar nem de rolar.
// À vista fica só o essencial; o resto abre com um toque.

/** Aberto/fechado; com `key`, lembra a última escolha neste aparelho. */
export function useOpen(start: boolean, key?: string): [boolean, (v: boolean) => void] {
  const [open, setOpen] = useState(() => {
    try {
      const v = key ? localStorage.getItem(`cuidar-aberto-${key}`) : null;
      return v === null ? start : v === "1";
    } catch {
      return start;
    }
  });
  const set = (v: boolean) => {
    setOpen(v);
    try {
      if (key) localStorage.setItem(`cuidar-aberto-${key}`, v ? "1" : "0");
    } catch {
      // Sem memória no aparelho: só não lembra.
    }
  };
  return [open, set];
}

/** Linha que abre e fecha. O conteúdo continua montado: nada do que foi preenchido se perde. */
export function More({
  title = "Mais detalhes",
  sub,
  icon,
  tone = "",
  startOpen = false,
  remember,
  children,
}: {
  title?: ReactNode;
  /** O que já foi preenchido ou o que tem dentro. */
  sub?: ReactNode;
  icon?: ReactNode;
  /** Cor da borda (ex.: aviso). */
  tone?: string;
  startOpen?: boolean;
  /** Nome para lembrar neste aparelho se ficou aberto ou fechado. */
  remember?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useOpen(startOpen, remember);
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
  const [more, setMore] = useState(0);
  // `first` pode crescer com a tela aberta ("Abrir tudo").
  const n = first + more;
  const left = list.length - n;
  return [
    list.slice(0, n),
    left > 0 ? (
      <button
        type="button"
        onClick={() => setMore(more + step)}
        className="press flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl border-2 bg-card text-lg font-bold"
      >
        <ChevronDown className="size-6" aria-hidden /> Ver mais ({left})
      </button>
    ) : null,
  ];
}

/** Com tudo aberto, quantos aparecem antes do "Ver mais". */
export const ALL_FIRST = 31;

/**
 * Históricos: cada linha abre e fecha sozinha, sem mexer nas outras, e "Abrir tudo" abre todas.
 * O "Abrir tudo" vale para todos os históricos e fica lembrado neste aparelho.
 */
export function useOpenAll() {
  const [all, setAll] = useOpen(false, "historico-tudo");
  // Tudo fechado: as que a pessoa abriu. Tudo aberto: as que ela fechou.
  const [ids, setIds] = useState<string[]>([]);
  const isOpen = (id: string) => ids.includes(id) !== all;
  return {
    all,
    isOpen,
    toggle: (id: string) =>
      setIds((old) => (old.includes(id) ? old.filter((x) => x !== id) : [...old, id])),
    button: (
      <button
        type="button"
        onClick={() => {
          setIds([]);
          setAll(!all);
        }}
        className="press flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border-2 bg-card px-3 text-lg font-bold"
      >
        {all ? (
          <ChevronsDownUp className="size-6 shrink-0" aria-hidden />
        ) : (
          <ChevronsUpDown className="size-6 shrink-0" aria-hidden />
        )}
        {all ? "Fechar tudo" : "Abrir tudo"}
      </button>
    ),
  };
}
