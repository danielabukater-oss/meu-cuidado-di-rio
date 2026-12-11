import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { z } from "zod";
import { BarChart3, CalendarDays, HeartPulse, Pill, Users } from "lucide-react";
import { Screen } from "@/components/big-ui";
import { ModuleTabs, tabCls } from "@/components/module-tabs";
import { AreaReport } from "@/components/area-report";
import { MedReportView } from "@/components/med-report-view";
import { SymptomReportView } from "@/components/symptom-report-view";

// Área Relatórios (botão do meio da barra de baixo). Junta os relatórios que antes ficavam
// dentro de cada parte do app, cada um com os mesmos filtros, gráficos e botões de antes.
export const Route = createFileRoute("/_authenticated/relatorios")({
  validateSearch: z.object({
    p: z.enum(["remedios", "como", "consultas", "atividades", "familia"]).optional(),
    /** Antigo: período escolhido. Mantido para links antigos continuarem abrindo. */
    d: z.number().optional(),
  }),
  head: () => ({ meta: [{ title: "Relatórios — Cuidar+" }] }),
  component: Relatorios,
});

const SECTIONS = [
  { key: "remedios", title: "Remédios", icon: Pill },
  { key: "como", title: "Como estou", icon: HeartPulse },
  { key: "consultas", title: "Consultas", icon: CalendarDays },
  { key: "familia", title: "Família", icon: Users },
] as const;
type Section = (typeof SECTIONS)[number]["key"];

function Relatorios() {
  const s = Route.useSearch();
  // Atividades continua com o relatório dentro da própria parte.
  if (s.p === "atividades")
    return <Navigate to="/atividades" search={{ v: "relatorio" }} replace />;
  const area: Section = s.p ?? "remedios";
  return (
    <Screen
      title="Relatórios"
      back
      mod={area}
      icon={BarChart3}
      tabs={
        <ModuleTabs label="Escolha o relatório">
          {SECTIONS.map((x) => (
            <Link
              key={x.key}
              to="/relatorios"
              search={{ p: x.key }}
              aria-current={x.key === area ? "page" : undefined}
              className={`mod-${x.key} ${tabCls(x.key === area)}`}
            >
              <x.icon aria-hidden /> {x.title}
            </Link>
          ))}
        </ModuleTabs>
      }
    >
      {area === "remedios" ? (
        <MedReportView />
      ) : area === "como" ? (
        <SymptomReportView />
      ) : area === "consultas" ? (
        <AreaReport area="consultas" />
      ) : (
        <AreaReport area="familia" />
      )}
    </Screen>
  );
}
