import { createFileRoute, Link } from "@tanstack/react-router";
import { LogIn, MessageCircle } from "lucide-react";
import { bigBtn } from "@/components/big-ui";
import { InstallButton } from "@/components/install-button";
import { Logo } from "@/components/logo";
import { inviteText } from "@/lib/install-page";

export const Route = createFileRoute("/instalar")({
  head: () => ({
    meta: [
      { title: "Cuidar+ no seu celular" },
      { name: "description", content: "Abre no navegador, sem baixar nada. É grátis." },
      { property: "og:title", content: "Cuidar+ no seu celular" },
      { property: "og:description", content: "Remédios, consultas e família. Sem baixar nada." },
    ],
  }),
  component: Instalar,
});

/** Link para mandar aos amigos: tudo pelo navegador, sem arquivo para baixar. */
function Instalar() {
  return (
    <main className="mx-auto max-w-xl space-y-5 px-4 py-6">
      <Logo size={56} />
      <h1 className="text-3xl font-bold leading-tight">Cuidar+ no seu celular</h1>
      <p className="text-xl">
        Remédios, consultas e saúde da família num app simples. É grátis e abre no navegador, sem
        baixar nenhum arquivo.
      </p>
      <Link to="/app" className={bigBtn("primary")}>
        <LogIn aria-hidden /> Usar agora
      </Link>
      <section aria-label="Ícone na tela" className="space-y-3 rounded-3xl border-2 bg-card p-4">
        <p className="text-lg font-bold">Quer o ícone na tela do celular?</p>
        <InstallButton />
      </section>
      <a
        href={`https://wa.me/?text=${encodeURIComponent(inviteText())}`}
        target="_blank"
        rel="noreferrer"
        className={bigBtn("outline")}
      >
        <MessageCircle aria-hidden /> Mandar para um amigo
      </a>
      <p className="text-center text-lg">
        <Link to="/privacidade" className="font-bold text-primary underline">
          Privacidade
        </Link>
      </p>
    </main>
  );
}
