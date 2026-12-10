import { Link } from "@tanstack/react-router";
import { BarChart3 } from "lucide-react";
import { bigBtn } from "@/components/big-ui";
import type { AreaKey } from "@/lib/reports";

/** Atalho "Relatórios e gráficos" de cada parte do app (já abre na parte certa). */
export function ReportsLink({ area, className = "" }: { area: AreaKey; className?: string }) {
  return (
    <Link
      to="/relatorios"
      search={{ p: area, d: 30 }}
      className={`${bigBtn("outline")} ${className}`}
    >
      <BarChart3 aria-hidden /> Relatórios e gráficos
    </Link>
  );
}
