import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { BarChart3 } from "lucide-react";
import { Screen } from "@/components/big-ui";
import { AreaData } from "@/components/area-report";
import { AREAS, PERIODS, type AreaKey } from "@/lib/reports";

export const Route = createFileRoute("/_authenticated/relatorios")({
  validateSearch: z.object({
    p: z.enum(["remedios", "como", "consultas", "atividades", "familia"]).optional(),
    d: z.number().optional(),
  }),
  head: () => ({ meta: [{ title: "Relatórios e gráficos — Cuidar+" }] }),
  component: Relatorios,
});

const MOD: Record<AreaKey, "remedios" | "como" | "consultas" | "atividades" | "familia"> = {
  remedios: "remedios",
  como: "como",
  consultas: "consultas",
  atividades: "atividades",
  familia: "familia",
};

function Relatorios() {
  const s = Route.useSearch();
  const area: AreaKey = s.p ?? "remedios";
  const days = PERIODS.some((p) => p.days === s.d) ? (s.d ?? 30) : 30;
  const chip = (on: boolean) =>
    `press min-h-14 rounded-xl border-2 px-2 text-lg font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;
  return (
    <Screen title="Relatórios e gráficos" back mod={MOD[area]} icon={BarChart3}>
      <nav aria-label="Escolha a parte" className="mb-4 grid grid-cols-2 gap-2">
        {AREAS.map((a) => (
          <Link
            key={a.key}
            to="/relatorios"
            search={{ p: a.key, d: days }}
            aria-current={a.key === area ? "page" : undefined}
            className={`${chip(a.key === area)} flex items-center justify-center`}
          >
            {a.title}
          </Link>
        ))}
      </nav>
      {area !== "familia" ? (
        <nav aria-label="Período" className="mb-5 grid grid-cols-4 gap-2">
          {PERIODS.map((p) => (
            <Link
              key={p.days}
              to="/relatorios"
              search={{ p: area, d: p.days }}
              aria-current={p.days === days ? "page" : undefined}
              className={`${chip(p.days === days)} flex items-center justify-center text-base`}
            >
              {p.label}
            </Link>
          ))}
        </nav>
      ) : null}
      <AreaData area={area} days={days} />
    </Screen>
  );
}
