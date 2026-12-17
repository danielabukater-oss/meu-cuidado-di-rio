import { createFileRoute, Link, useLocation } from "@tanstack/react-router";
import { z } from "zod";
import { Hourglass, Home } from "lucide-react";
import { Screen, bigBtn } from "@/components/big-ui";
import { modByTitle } from "@/lib/modules";
import { l2Label, navItem, resolveNav } from "@/lib/nav";

export const Route = createFileRoute("/_authenticated/em-breve")({
  validateSearch: z.object({ t: z.string().optional() }),
  head: () => ({ meta: [{ title: "Em breve — Cuidar+" }] }),
  component: EmBreve,
});

function EmBreve() {
  const { t } = Route.useSearch();
  const loc = useLocation();
  // Subitem da navegação (ex.: Rotina → Água) ou parte antiga pelo título.
  const nav = resolveNav(loc.pathname, { t });
  const m = modByTitle(t);
  const title = nav ? `${navItem(nav.l1).label} — ${l2Label(nav)}` : (m?.title ?? t ?? "Em breve");
  const mod = nav ? navItem(nav.l1).mod : (m?.key ?? "neutro");
  return (
    <Screen title={title} back mod={mod as never} icon={m?.icon ?? Hourglass}>
      <div className="space-y-6 text-center">
        <p className="text-2xl font-bold">Esta parte chega em breve.</p>
        <p className="text-xl">
          Quando estiver pronta, ela aparece aqui sozinha. Você não precisa fazer nada.
        </p>
        <Link to="/app" className={bigBtn("outline")}>
          <Home aria-hidden /> Voltar ao início
        </Link>
      </div>
    </Screen>
  );
}
