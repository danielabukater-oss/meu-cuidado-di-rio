import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { BarChart3 } from "lucide-react";
import { Screen } from "@/components/big-ui";
import { ChipRow } from "@/components/app-nav";
import { AreaReport } from "@/components/area-report";
import { MedReportView } from "@/components/med-report-view";
import { SymptomReportView } from "@/components/symptom-report-view";
import {
  REPORT_PERIODS,
  l2For,
  navItem,
  reportPeriod,
  reportType,
  type ReportType,
} from "@/lib/nav";
import { useVisibleMods } from "@/lib/visible-mods-data";

// Relatórios em 3 níveis: Relatórios (barra de baixo) → tipo (Remédios, Como estou,
// Consultas, Vacinas, Exercício) → período (7, 30, 90 dias ou Outras datas). Ver src/lib/nav.ts.
export const Route = createFileRoute("/_authenticated/relatorios")({
  validateSearch: z.object({
    p: z.enum(["remedios", "como", "consultas", "vacinas", "atividades", "familia"]).optional(),
    /** Período: 7, 30 ou 0 (outro período, escolher as datas). */
    d: z.number().optional(),
    /** Antigo (Semanal/Adesão/Exportar): links antigos continuam abrindo. */
    v: z.string().optional(),
  }),
  head: () => ({ meta: [{ title: "Relatórios — Cuidar+" }] }),
  component: Relatorios,
});

function Relatorios() {
  const s = Route.useSearch();
  const visible = useVisibleMods();
  const allowed = l2For(navItem("relatorios"), visible).map((x) => x.key as ReportType);
  const asked = reportType(s);
  // Tipo escondido para esta pessoa: abre o primeiro que aparece.
  const type = allowed.includes(asked) ? asked : (allowed[0] ?? "remedios");
  const d = reportPeriod(s);
  const period = d || undefined;
  return (
    <Screen
      title="Relatórios"
      back
      mod={type}
      icon={BarChart3}
      subnav={
        <ChipRow
          label="Período do relatório"
          title="Período"
          mod={type}
          items={REPORT_PERIODS.map((x) => ({
            key: String(x.d),
            label: x.label,
            on: x.d === d,
            target: { to: "/relatorios", search: { p: type, d: x.d } },
          }))}
        />
      }
    >
      {/* key: ao trocar o tipo ou o período, o relatório recomeça com as datas certas. */}
      {type === "remedios" ? (
        <MedReportView key={`r${d}`} period={period} />
      ) : type === "como" ? (
        <SymptomReportView key={`c${d}`} period={period} />
      ) : (
        <AreaReport key={`${type}${d}`} area={type} period={period} />
      )}
    </Screen>
  );
}
