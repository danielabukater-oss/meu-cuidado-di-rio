import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { Hourglass, Home } from "lucide-react";
import { Screen, bigBtn } from "@/components/big-ui";
import { modByTitle } from "@/lib/modules";

export const Route = createFileRoute("/_authenticated/em-breve")({
  validateSearch: z.object({ t: z.string().optional() }),
  head: () => ({ meta: [{ title: "Em breve — Cuidar+" }] }),
  component: EmBreve,
});

function EmBreve() {
  const { t } = Route.useSearch();
  const m = modByTitle(t);
  return (
    <Screen
      title={m?.title ?? t ?? "Em breve"}
      back
      mod={m?.key ?? "neutro"}
      icon={m?.icon ?? Hourglass}
    >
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
