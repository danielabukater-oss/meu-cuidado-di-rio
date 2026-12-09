import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Download,
  LogIn,
  Share,
  SquarePlus,
  CheckCircle2,
  Users,
  Pill,
  CalendarDays,
  Siren,
  Footprints,
} from "lucide-react";
import type { ModKey } from "@/lib/modules";
import { bigBtn, Success } from "@/components/big-ui";
import { isStandalone } from "@/lib/pwa";
import { UpdateButton } from "@/components/update-button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Cuidar+ — Saúde simples para idosos e familiares" },
      {
        name: "description",
        content:
          "Instale o Cuidar+ no celular: lembretes de remédios, consultas e acompanhamento da família, com letras grandes.",
      },
      { property: "og:title", content: "Cuidar+ — Saúde simples para idosos" },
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

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

function isIos() {
  const ua = navigator.userAgent;
  return /iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

function Landing() {
  const navigate = useNavigate();
  const [prompt, setPrompt] = useState<BIPEvent | null>(null);
  const [mode, setMode] = useState<"idle" | "ios" | "other" | "done">("idle");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (isStandalone()) {
      void navigate({ to: "/app", replace: true });
      return;
    }
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as BIPEvent);
    };
    const onInstalled = () => setMode("done");
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    setReady(true);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [navigate]);

  async function install() {
    if (prompt) {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      setPrompt(null);
      if (choice.outcome === "accepted") setMode("done");
      return;
    }
    setMode(isIos() ? "ios" : "other");
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <div className="mb-6 flex items-center gap-3">
        <img src="/icon-192.png" alt="" width={64} height={64} className="rounded-2xl" />
        <p className="text-3xl font-bold text-primary">Cuidar+</p>
      </div>
      <h1 className="text-[2.6rem] font-bold leading-[1.1]">
        Remédio na hora certa. Família sempre por perto.
      </h1>
      <p className="mt-4 text-xl">
        Um aplicativo com letras grandes e botões fáceis. Você toca ou fala, e o Cuidar+ faz o
        resto.
      </p>

      <div className="mt-8 space-y-4">
        <button
          onClick={() => void install()}
          disabled={!ready}
          className={`${bigBtn("secondary")} min-h-20 text-2xl`}
        >
          <Download aria-hidden /> Instalar no meu celular
        </button>
        <Link to="/app" className={bigBtn("outline")}>
          <LogIn aria-hidden /> Já instalei, entrar
        </Link>
        <UpdateButton />
      </div>

      {mode === "done" ? (
        <div className="mt-6">
          <Success>Pronto! O Cuidar+ está no seu celular. Procure o ícone na tela inicial.</Success>
        </div>
      ) : null}

      {mode === "ios" ? (
        <section
          aria-labelledby="ios-t"
          className="mt-8 rounded-2xl border-2 border-primary bg-card p-5"
        >
          <h2 id="ios-t" className="mb-4 text-2xl font-bold">
            Para instalar no iPhone, siga 3 passos:
          </h2>
          <ol className="space-y-5">
            <Step
              n={1}
              icon={<Share aria-hidden />}
              text="Toque no botão Compartilhar (quadrado com seta para cima), na barra do Safari."
            />
            <Step
              n={2}
              icon={<SquarePlus aria-hidden />}
              text="Role para baixo e toque em “Adicionar à Tela de Início”."
            />
            <Step
              n={3}
              icon={<CheckCircle2 aria-hidden />}
              text="Toque em “Adicionar”, no canto de cima. Pronto!"
            />
          </ol>
        </section>
      ) : null}

      {mode === "other" ? (
        <section className="mt-8 rounded-2xl border-2 border-primary bg-card p-5 text-lg">
          <h2 className="mb-3 text-2xl font-bold">Como instalar</h2>
          <p>
            Abra este site no navegador <strong>Chrome</strong> do seu celular, toque nos três
            pontinhos no canto de cima e escolha <strong>“Instalar aplicativo”</strong> ou{" "}
            <strong>“Adicionar à tela inicial”</strong>.
          </p>
        </section>
      ) : null}

      <section className="mt-10 space-y-4">
        <h2 className="text-2xl font-bold">O que o Cuidar+ faz</h2>
        <Feature mod="remedios" icon={<Pill aria-hidden />} text="Avisa a hora de cada remédio" />
        <Feature mod="sos" icon={<Siren aria-hidden />} text="Botão SOS que chama a família" />
        <Feature
          mod="consultas"
          icon={<CalendarDays aria-hidden />}
          text="Consultas lembradas no celular"
        />
        <Feature mod="familia" icon={<Users aria-hidden />} text="Família acompanha de longe" />
        <Feature
          mod="atividades"
          icon={<Footprints aria-hidden />}
          text="Caminhadas e encontros com amigos"
        />
      </section>
    </main>
  );
}

function Step({ n, icon, text }: { n: number; icon: React.ReactNode; text: string }) {
  return (
    <li className="flex items-start gap-4">
      <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary text-2xl font-bold text-primary-foreground">
        {n}
      </span>
      <span className="flex items-start gap-2 text-lg [&_svg]:mt-1 [&_svg]:size-7 [&_svg]:shrink-0 [&_svg]:text-primary">
        {icon}
        {text}
      </span>
    </li>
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
