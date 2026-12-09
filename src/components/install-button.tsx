import { useEffect, useState } from "react";
import { Download, Share, SquarePlus, CheckCircle2, Smartphone } from "lucide-react";
import { BigButton, Success } from "@/components/big-ui";
import { isStandalone } from "@/lib/pwa";
import { isNativeApp } from "@/lib/native-health";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

const isIos = () => {
  const ua = navigator.userAgent;
  return /iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
};

/** "Baixar o app no celular": abre a instalação no Android e mostra os passos no iPhone. */
export function InstallButton() {
  const [prompt, setPrompt] = useState<BIPEvent | null>(null);
  const [mode, setMode] = useState<"idle" | "ios" | "other" | "done" | "installed">("idle");

  useEffect(() => {
    if (isStandalone() || isNativeApp()) setMode("installed");
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as BIPEvent);
    };
    const onInstalled = () => setMode("done");
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const install = async () => {
    if (prompt) {
      await prompt.prompt();
      const c = await prompt.userChoice;
      setPrompt(null);
      if (c.outcome === "accepted") setMode("done");
      return;
    }
    setMode(isIos() ? "ios" : "other");
  };

  if (mode === "installed")
    return (
      <p className="flex items-center gap-2 text-lg">
        <Smartphone className="size-6 text-success" aria-hidden /> O app já está instalado neste
        celular.
      </p>
    );

  return (
    <div className="space-y-3">
      <BigButton variant="secondary" onClick={() => void install()}>
        <Download aria-hidden /> Baixar o app no celular
      </BigButton>
      {mode === "done" ? (
        <Success>Pronto! Procure o ícone do Cuidar+ na tela inicial do celular.</Success>
      ) : null}
      {mode === "ios" ? (
        <ol className="space-y-3 rounded-2xl border-2 p-4 text-lg">
          <li className="flex gap-3">
            <Share className="size-7 shrink-0 text-primary" aria-hidden />
            1. Toque em Compartilhar (quadrado com seta), na barra do Safari.
          </li>
          <li className="flex gap-3">
            <SquarePlus className="size-7 shrink-0 text-primary" aria-hidden />
            2. Toque em “Adicionar à Tela de Início”.
          </li>
          <li className="flex gap-3">
            <CheckCircle2 className="size-7 shrink-0 text-primary" aria-hidden />
            3. Toque em “Adicionar”. Pronto!
          </li>
        </ol>
      ) : null}
      {mode === "other" ? (
        <p className="rounded-2xl border-2 p-4 text-lg">
          Abra este endereço no <b>Chrome</b> do celular, toque nos três pontinhos e escolha{" "}
          <b>“Instalar aplicativo”</b>.
        </p>
      ) : null}
    </div>
  );
}
