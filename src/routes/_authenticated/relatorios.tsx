import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { Share2 } from "lucide-react";
import { Screen } from "@/components/big-ui";
import { ShareReport } from "@/components/share-report";
import { l2For, navItem, reportPeriod, reportType, type ReportType } from "@/lib/nav";
import { useVisibleMods } from "@/lib/visible-mods-data";

// Não é mais aba: no app, o relatório sai pelo botão Enviar no canto do topo (share-button.tsx).
// Esta tela continua para a voz ("quero o PDF dos remédios") e para links antigos.
export const Route = createFileRoute("/_authenticated/relatorios")({
  validateSearch: z.object({
    p: z.enum(["remedios", "como", "consultas", "vacinas", "atividades", "familia"]).optional(),
    /** Últimos dias: 7, 15, 30 ou 90. */
    d: z.number().optional(),
    /** Antigo (Semanal/Adesão/Exportar): links antigos continuam abrindo. */
    v: z.string().optional(),
  }),
  head: () => ({ meta: [{ title: "Compartilhar — Cuidar+" }] }),
  component: Relatorios,
});

function Relatorios() {
  const s = Route.useSearch();
  const visible = useVisibleMods();
  const allowed = l2For(navItem("relatorios"), visible).map((x) => x.key as ReportType);
  const asked = reportType(s);
  // Tipo escondido para esta pessoa: abre o primeiro que aparece.
  const type = allowed.includes(asked) ? asked : (allowed[0] ?? "remedios");
  const days = reportPeriod(s);
  return (
    <Screen title="Compartilhar" back mod={type} icon={Share2}>
      <ShareReport key={`${type}${days}`} type={type} days={days} />
    </Screen>
  );
}
