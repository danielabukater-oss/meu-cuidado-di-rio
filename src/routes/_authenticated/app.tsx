import { createFileRoute } from "@tanstack/react-router";
import { Screen } from "@/components/big-ui";

export const Route = createFileRoute("/_authenticated/app")({
  head: () => ({ meta: [{ title: "Início — Cuidar+" }, { name: "description", content: "Seu Cuidar+." }] }),
  component: () => (
    <main>
      <Screen title="Bem-vindo ao Cuidar+">
        <p className="text-xl">Esta tela está sendo finalizada.</p>
      </Screen>
    </main>
  ),
});
