import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { Hourglass, Home } from "lucide-react";
import { Screen, bigBtn } from "@/components/big-ui";

export const Route = createFileRoute("/_authenticated/em-breve")({
  validateSearch: z.object({ t: z.string().optional() }),
  head: () => ({ meta: [{ title: "Em breve — Cuidar+" }] }),
  component: EmBreve,
});

function EmBreve() {
  const { t } = Route.useSearch();
  return (
    <Screen title={t ?? "Em breve"} back>
      <div className="space-y-6 rounded-2xl border-2 bg-card p-6 text-center">
        <Hourglass className="mx-auto size-16 text-primary" aria-hidden />
        <p className="text-2xl font-bold">Em breve</p>
        <p className="text-xl">Esta parte do Cuidar+ está sendo preparada.</p>
        <Link to="/app" className={bigBtn()}>
          <Home aria-hidden /> Voltar ao início
        </Link>
      </div>
    </Screen>
  );
}
