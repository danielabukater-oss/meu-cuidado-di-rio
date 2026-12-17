import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { BarChart3 } from "lucide-react";
import { Screen } from "@/components/big-ui";
import { AreaReport } from "@/components/area-report";
import { MedReportView } from "@/components/med-report-view";
import { SymptomReportView } from "@/components/symptom-report-view";
import { MyRecords } from "@/components/my-records";
import { l2For, navItem, resolveNav } from "@/lib/nav";
import { useVisibleMods } from "@/lib/visible-mods-data";

// Relatórios: Semanal | Adesão | Exportar (Nível 2 da navegação, ver src/lib/nav.ts).
export const Route = createFileRoute("/_authenticated/relatorios")({
  validateSearch: z.object({
    v: z.enum(["semanal", "adesao", "exportar"]).optional(),
    /** Antigo: relatório de uma parte. Mantido para links antigos (e a voz) continuarem abrindo. */
    p: z.enum(["remedios", "como", "consultas", "atividades", "familia"]).optional(),
    /** Antigo: período escolhido. */
    d: z.number().optional(),
  }),
  head: () => ({ meta: [{ title: "Relatórios — Cuidar+" }] }),
  component: Relatorios,
});

function Relatorios() {
  const s = Route.useSearch();
  const visible = useVisibleMods();
  const allowed = l2For(navItem("relatorios"), visible).map((x) => x.key);
  const asked = resolveNav("/relatorios", s)?.l2 ?? "semanal";
  // Subitem escondido para esta pessoa: abre o primeiro que aparece.
  const v = allowed.includes(asked) ? asked : (allowed[0] ?? "exportar");
  // Links antigos de Consultas e Exercício continuam mostrando o relatório deles.
  const legacy = v === "semanal" && (s.p === "consultas" || s.p === "atividades") ? s.p : null;
  return (
    <Screen
      title="Relatórios"
      back
      mod={v === "adesao" ? "remedios" : v === "semanal" ? (legacy ?? "como") : "neutro"}
      icon={BarChart3}
    >
      {legacy ? (
        <AreaReport area={legacy} />
      ) : v === "semanal" ? (
        <SymptomReportView />
      ) : v === "adesao" ? (
        <MedReportView />
      ) : (
        <MyRecords />
      )}
    </Screen>
  );
}
