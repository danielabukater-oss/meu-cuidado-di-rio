import { createFileRoute, Link } from "@tanstack/react-router";
import { Download, MessageCircle } from "lucide-react";
import { bigBtn } from "@/components/big-ui";
import { More } from "@/components/compact";
import { InstallButton } from "@/components/install-button";
import { Logo } from "@/components/logo";
import { APK_URL, inviteText, installKind } from "@/lib/install-page";
import { useInstall } from "@/lib/install";

export const Route = createFileRoute("/instalar")({
  head: () => ({
    meta: [
      { title: "Instalar o Cuidar+" },
      { name: "description", content: "Baixe o Cuidar+ no seu celular. É grátis." },
      { property: "og:title", content: "Instalar o Cuidar+" },
      { property: "og:description", content: "Remédios, consultas e família em um app fácil." },
    ],
  }),
  component: Instalar,
});

/** Página para mandar aos amigos: sem login. Android baixa o app; iPhone põe na tela inicial. */
function Instalar() {
  const { platform } = useInstall();
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  const kind = installKind(platform, ua);
  return (
    <main className="mx-auto max-w-xl space-y-5 px-4 py-6">
      <Logo size={56} />
      <h1 className="text-3xl font-bold leading-tight">Instalar o Cuidar+</h1>
      <p className="text-xl">Remédios, consultas e saúde da família num app simples. É grátis.</p>

      {kind !== "iphone" ? (
        <section aria-label="Android" className="space-y-3 rounded-3xl border-2 bg-card p-4">
          {kind === "computador" ? (
            <p className="text-lg font-bold">Celular Android: abra esta página nele.</p>
          ) : null}
          <a href={APK_URL} className={`${bigBtn("primary")} min-h-20 text-2xl`}>
            <Download aria-hidden /> Baixar o Cuidar+
          </a>
          <ol className="list-decimal space-y-2 pl-6 text-lg leading-snug">
            <li>
              Quando terminar de baixar, toque em <b>Abrir</b>.
            </li>
            <li>
              O celular avisa que o app não veio da Play Store e pede permissão. Toque em{" "}
              <b>Configurações</b>, permita e volte.
            </li>
            <li>
              Toque em <b>Instalar</b>.
            </li>
          </ol>
          <More title="Apareceu “App não instalado”?">
            <p className="text-lg">
              Você tem uma versão antiga. Desinstale o Cuidar+ do celular e instale de novo. O que
              você anotou fica guardado na sua conta: é só entrar com o mesmo e-mail e senha.
            </p>
          </More>
        </section>
      ) : null}

      {kind !== "android" ? (
        <section aria-label="iPhone" className="space-y-3 rounded-3xl border-2 bg-card p-4">
          <p className="text-lg font-bold">
            {kind === "iphone"
              ? "No iPhone, o Cuidar+ vai direto para a tela inicial:"
              : "iPhone ou computador: instale pelo navegador."}
          </p>
          <InstallButton big={kind === "iphone"} />
        </section>
      ) : null}

      <a
        href={`https://wa.me/?text=${encodeURIComponent(inviteText())}`}
        target="_blank"
        rel="noreferrer"
        className={bigBtn("outline")}
      >
        <MessageCircle aria-hidden /> Mandar para um amigo
      </a>
      <p className="text-center text-lg">
        Já instalou?{" "}
        <Link to="/app" className="font-bold text-primary underline">
          Entrar
        </Link>{" "}
        ·{" "}
        <Link to="/privacidade" className="font-bold text-primary underline">
          Privacidade
        </Link>
      </p>
    </main>
  );
}
