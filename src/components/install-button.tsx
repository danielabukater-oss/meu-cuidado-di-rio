import { siteUrl } from "@/lib/site";
import { useState } from "react";
import {
  Download,
  Share,
  SquarePlus,
  CheckCircle2,
  Smartphone,
  MoreVertical,
  Copy,
} from "lucide-react";
import { BigButton, Success } from "@/components/big-ui";
import { useInstall } from "@/lib/install";
import { isPreview } from "@/lib/pwa";

/**
 * "Baixar o app no celular". Funciona em cada situação:
 * Android/Chrome abre a instalação; iPhone mostra os passos do Safari;
 * dentro do WhatsApp/Instagram explica como abrir no navegador.
 */
export function InstallButton({ big = false }: { big?: boolean }) {
  const { platform, canPrompt, promptInstall } = useInstall();
  const [show, setShow] = useState(false);
  const [done, setDone] = useState(false);
  const [copied, setCopied] = useState(false);

  if (platform === "installed")
    return (
      <p className="flex items-center gap-2 text-lg">
        <Smartphone className="size-6 text-success" aria-hidden /> O app já está instalado neste
        celular.
      </p>
    );

  const click = async () => {
    if (canPrompt) {
      setDone(await promptInstall());
      return;
    }
    setShow(true);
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
        onClick={() => void click()}
      >
        <Download aria-hidden /> Baixar o app no celular
      </BigButton>
      {done ? (
        <Success>Pronto! Procure o ícone do Cuidar+ na tela inicial do celular.</Success>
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
                Lá, toque de novo em <b>Baixar o app no celular</b>.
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
        <p className={box}>
          No iPhone, só o <b>Safari</b> instala apps. Abra este endereço no Safari e toque de novo
          em Baixar o app.
        </p>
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
            <>Confirme. O ícone do Cuidar+ aparece na tela do celular.</>,
          )}
        </ol>
      ) : null}
    </div>
  );
}
