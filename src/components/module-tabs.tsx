import type { ReactNode } from "react";
import { BarChart3 } from "lucide-react";

/**
 * Abas de cada parte do app. Ficam no topo da tela e não saem do lugar ao rolar
 * (use pela prop `tabs` do Screen). Os relatórios ficam na área Relatórios (barra de baixo).
 */
export function ModuleTabs({ children, label }: { children: ReactNode; label: string }) {
  return (
    <nav aria-label={label} className="flex gap-2">
      {children}
    </nav>
  );
}

/** Estilo de uma aba (Link ou botão). */
export const tabCls = (on: boolean) =>
  `press flex min-h-16 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl border-2 px-1 text-center text-base font-bold leading-tight [&_svg]:size-6 [&_svg]:shrink-0 ${on ? "mod-solid mod-edge mod-icon" : "bg-card mod-text"}`;

/** Conteúdo padrão da aba "Relatórios". */
export function ReportTabLabel() {
  return (
    <>
      <BarChart3 aria-hidden /> Relatórios
    </>
  );
}
