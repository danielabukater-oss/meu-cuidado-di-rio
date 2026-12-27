import { siteUrl } from "@/lib/site";
import { useState } from "react";
import {
  Download,
  Share,
  SquarePlus,
  CheckCircle2,
  Smartphone,
  MoreVertical,
  AppWindow,
  Copy,
  X,
} from "lucide-react";
import { BigButton, Success } from "@/components/big-ui";
import { useInstall } from "@/lib/install";
import { isPreview } from "@/lib/pwa";

/**
 * "Instalar o app". Funciona em cada situação:
 * Android/Chrome abre a instalação; Firefox mostra os passos do menu dele; iPhone mostra os passos do Safari;
 * dentro do WhatsApp/Instagram explica como abrir no navegador.
 */
export function InstallButton({ big = false }: { big?: boolean }) {
  const { platform, waitPrompt, promptInstall } = useInstall();
  const [show, setShow] = useState(false);
  const [done, setDone] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [copied, setCopied] = useState(false);

  if (platform === "installed")
    return (
      <p className="flex items-center gap-2 text-lg">
        <Smartphone className="size-6 text-success" aria-hidden /> O app já está instalado neste
        celular.
      </p>
    );

  const click = async () => {
    // O Chrome às vezes libera a instalação uns segundos depois de abrir a página: espera um pouco.
    setWaiting(true);
    const ready = await waitPrompt();
    setWaiting(false);
    if (ready) {
      setShow(false);
      setDone(await promptInstall());
    } else setShow(true);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(siteUrl());
      setCopied(true);
    } catch {
      /* sem permissão */
    }
  };

  const box = "space-y-3 rounded-2xl border-2 border-primary bg-card p-4 text-lg";
  const step = (icon: React.ReactNode, text: React.ReactNode) => (
    <li className="flex gap-3 [&_svg]:size-7 [&_svg]:shrink-0 [&_svg]:text-primary">
      {icon}
      <span>{text}</span>
    </li>
  );

  return (
    <div className="space-y-3">
      <BigButton
        variant="secondary"
        className={big ? "min-h-20 text-2xl" : ""}
        loading={waiting}
        onClick={() => void click()}
      >
        <Download aria-hidden /> Instalar o app
      </BigButton>
      {done ? (
        <Success>Pronto! Procure o ícone do Cuidar+ junto dos outros aplicativos.</Success>
      ) : null}
      {show && isPreview() ? (
        <p className={box}>
          Esta é uma pré-visualização. Para instalar, abra o endereço publicado do Cuidar+ no
          celular.
        </p>
      ) : show && platform === "inapp" ? (
        <div className={box}>
          <p className="font-bold">
            Você abriu o link dentro de outro aplicativo (como o WhatsApp).
          </p>
          <ol className="space-y-2">
            {step(
              <MoreVertical aria-hidden />,
              <>
                Toque nos <b>três pontinhos</b> ou em <b>Compartilhar</b>, no canto da tela.
              </>,
            )}
            {step(
              <Smartphone aria-hidden />,
              <>
                Escolha <b>“Abrir no navegador”</b> (Chrome no Android, Safari no iPhone).
              </>,
            )}
            {step(
              <Download aria-hidden />,
              <>
                Lá, toque de novo em <b>Instalar o app</b>.
              </>,
            )}
          </ol>
          <BigButton variant="outline" onClick={() => void copy()}>
            <Copy aria-hidden /> {copied ? "Endereço copiado!" : "Copiar o endereço"}
          </BigButton>
        </div>
      ) : show && platform === "ios" ? (
        <ol className={box}>
          {step(
            <Share aria-hidden />,
            <>
              Toque em <b>Compartilhar</b> (quadrado com seta para cima), na barra do Safari.
            </>,
          )}
          {step(
            <SquarePlus aria-hidden />,
            <>
              Role e toque em <b>“Adicionar à Tela de Início”</b>.
            </>,
          )}
          {step(
            <CheckCircle2 aria-hidden />,
            <>
              Toque em <b>“Adicionar”</b>. Pronto!
            </>,
          )}
        </ol>
      ) : show && platform === "ios-other-browser" ? (
        <ol className={box}>
          {step(
            <Share aria-hidden />,
            <>
              Toque em <b>Compartilhar</b> no navegador.
            </>,
          )}
          {step(
            <SquarePlus aria-hidden />,
            <>
              Role e toque em <b>“Adicionar à Tela de Início”</b>.
            </>,
          )}
          {step(
            <Smartphone aria-hidden />,
            <>
              Não apareceu? Abra este endereço no <b>Safari</b> e toque em <b>Instalar o app</b>.
            </>,
          )}
        </ol>
      ) : show && platform === "firefox-android" ? (
        <ol className={box}>
          {step(
            <MoreVertical aria-hidden />,
            <>
              No <b>Firefox</b>, toque nos <b>três pontinhos</b>, na barra do endereço.
            </>,
          )}
          {step(
            <Download aria-hidden />,
            <>
              Toque em <b>“Instalar”</b> ou <b>“Adicionar à tela inicial”</b>. Se não aparecer,
              toque antes em <b>“Mais”</b>.
            </>,
          )}
          {step(
            <CheckCircle2 aria-hidden />,
            <>
              Toque em <b>“Adicionar”</b>. O ícone do Cuidar+ aparece na tela do celular.
            </>,
          )}
        </ol>
      ) : show && platform === "firefox-desktop" ? (
        <ol className={box}>
          {step(
            <AppWindow aria-hidden />,
            <>
              No <b>Firefox do Windows</b>, clique no ícone de <b>aplicativo</b>, no fim da barra do
              endereço.
            </>,
          )}
          {step(
            <CheckCircle2 aria-hidden />,
            <>O Cuidar+ aparece na barra de tarefas e no menu Iniciar.</>,
          )}
          {step(
            <Smartphone aria-hidden />,
            <>
              O ícone não apareceu? Atualize o Firefox. No Mac e no Linux, use o <b>Chrome</b>.
            </>,
          )}
        </ol>
      ) : show ? (
        <ol className={box}>
          {step(
            <MoreVertical aria-hidden />,
            <>
              No <b>Chrome</b>, toque nos <b>três pontinhos</b> no canto de cima.
            </>,
          )}
          {step(
            <Download aria-hidden />,
            <>
              Toque em <b>“Instalar aplicativo”</b> ou <b>“Adicionar à tela inicial”</b>.
            </>,
          )}
          {step(
            <CheckCircle2 aria-hidden />,
            <>
              Confirme. Se aparecer <b>“Abrir no Cuidar+”</b>, ele já está instalado.
            </>,
          )}
        </ol>
      ) : null}
    </div>
  );
}

const HIDE = "cuidar-instalar-depois";

/** Início aberto no navegador: oferece instalar, só quando o Chrome libera e até tocar no X. */
export function InstallCard() {
  const { platform, canPrompt, promptInstall } = useInstall();
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(HIDE) === "1";
    } catch {
      return false;
    }
  });
  // O Firefox não avisa se já instalou: oferece os passos até a pessoa tocar no X.
  const firefox = platform === "firefox-android";
  if (hidden || platform === "installed" || (!canPrompt && !firefox)) return null;
  return (
    <section
      aria-label="Instalar o app"
      className="mt-3 flex items-start gap-1 rounded-2xl border-2 bg-card p-1.5"
    >
      {firefox ? (
        <div className="min-w-0 flex-1">
          <InstallButton />
        </div>
      ) : (
        <button
          type="button"
          className="press flex min-h-14 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl bg-secondary px-3 text-lg font-bold text-secondary-foreground"
          onClick={() => void promptInstall()}
        >
          <Download className="size-6 shrink-0" aria-hidden /> Instalar o app
        </button>
      )}
      <button
        type="button"
        aria-label="Agora não"
        className="press flex size-14 shrink-0 items-center justify-center rounded-xl"
        onClick={() => {
          setHidden(true);
          try {
            localStorage.setItem(HIDE, "1");
          } catch {
            /* só some agora */
          }
        }}
      >
        <X className="size-7" aria-hidden />
      </button>
    </section>
  );
}
