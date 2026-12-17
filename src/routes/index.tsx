import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { LogIn, Users, Pill, CalendarDays, Siren, Footprints, HeartPulse } from "lucide-react";
import type { ModKey } from "@/lib/modules";
import { bigBtn } from "@/components/big-ui";
import { isStandalone } from "@/lib/pwa";
import { InstallButton } from "@/components/install-button";
import { UpdateButton } from "@/components/update-button";
import { Logo } from "@/components/logo";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Cuidar+ — Saúde simples para você e sua família" },
      {
        name: "description",
        content:
          "Instale o Cuidar+ no celular: lembretes de remédios, consultas e acompanhamento da família, com letras grandes.",
      },
      { property: "og:title", content: "Cuidar+ — Saúde simples para você e sua família" },
      {
        property: "og:description",
        content: "Remédios, consultas e família em um app fácil de usar.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

function Landing() {
  const navigate = useNavigate();
  useEffect(() => {
    if (isStandalone()) void navigate({ to: "/app", replace: true });
  }, [navigate]);

  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <Logo size={64} className="mb-8" />
      <h1 className="text-[2.4rem] font-bold leading-[1.1]">
        Remédio na hora certa. Família sempre por perto.
      </h1>
      <p className="mt-4 text-xl">
        Um aplicativo com letras grandes e botões fáceis. Você toca ou fala, e o Cuidar+ ajuda no
        resto.
      </p>

      <div className="mt-8 space-y-4">
        <InstallButton big />
        <Link to="/app" className={bigBtn("outline")}>
          <LogIn aria-hidden /> Já instalei, entrar
        </Link>
      </div>

      <section className="mt-10 space-y-3">
        <h2 className="text-2xl font-bold">O que o Cuidar+ faz</h2>
        <Feature mod="remedios" icon={<Pill aria-hidden />} text="Avisa a hora de cada remédio" />
        <Feature
          mod="como"
          icon={<HeartPulse aria-hidden />}
          text="Anota pressão, glicemia e como você está"
        />
        <Feature
          mod="consultas"
          icon={<CalendarDays aria-hidden />}
          text="Lembra as consultas e prepara as perguntas"
        />
        <Feature mod="familia" icon={<Users aria-hidden />} text="A família acompanha de longe" />
        <Feature
          mod="atividades"
          icon={<Footprints aria-hidden />}
          text="Caminhadas e encontros com amigos"
        />
        <Feature mod="sos" icon={<Siren aria-hidden />} text="Pedido de ajuda com localização" />
      </section>

      <section className="mt-10 space-y-3 border-t-2 pt-6">
        <h2 className="text-xl font-bold">Já usa o Cuidar+?</h2>
        <UpdateButton />
        <p className="text-center">
          <Link to="/privacidade" className="text-lg text-primary underline">
            Privacidade
          </Link>
        </p>
      </section>
    </main>
  );
}

function Feature({ icon, text, mod }: { icon: React.ReactNode; text: string; mod: ModKey }) {
  return (
    <div
      className={`mod-${mod} flex items-center gap-4 rounded-2xl border-2 bg-card p-3 text-xl font-semibold`}
    >
      <span className="mod-solid flex size-14 shrink-0 items-center justify-center rounded-2xl [&_svg]:size-8">
        {icon}
      </span>
      {text}
    </div>
  );
}
