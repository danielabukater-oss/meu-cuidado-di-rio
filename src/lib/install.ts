import { useEffect, useState } from "react";
import { logEvent } from "@/lib/logger";
import { isStandalone } from "@/lib/pwa";
import { isNativeApp } from "@/lib/native-health";

// Instalação do app (PWA). O evento "beforeinstallprompt" do Chrome acontece uma vez só,
// logo ao abrir a página; um script no <head> (__root.tsx) guarda o evento em window.__bip
// para os botões de instalar usarem depois, em qualquer tela.

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
type W = Window & { __bip?: BIPEvent | null; __bipSubs?: Set<() => void> };

export const INSTALL_CAPTURE_SCRIPT = `(function(){var w=window;w.__bipSubs=w.__bipSubs||new Set();w.addEventListener('beforeinstallprompt',function(e){e.preventDefault();w.__bip=e;w.__bipSubs.forEach(function(f){f()})});w.addEventListener('appinstalled',function(){w.__bip=null;w.__bipInstalled=true;w.__bipSubs.forEach(function(f){f()})});})();`;

export type InstallResult = "aceito" | "cancelado" | "falhou";
export type InstallPlatform =
  | "installed"
  | "ios"
  | "ios-other-browser"
  | "inapp"
  | "android"
  | "desktop"
  | "firefox-android"
  | "firefox-desktop";

export function detectPlatform(ua: string, standalone: boolean, native: boolean): InstallPlatform {
  if (standalone || native) return "installed";
  // Navegador de dentro do WhatsApp, Instagram, Facebook etc.: não instala.
  if (/FBAN|FBAV|Instagram|WhatsApp|Line\/|; wv\)|GSA\//i.test(ua)) return "inapp";
  const ios = /iphone|ipad|ipod/i.test(ua);
  if (ios) return /CriOS|FxiOS|EdgiOS/i.test(ua) ? "ios-other-browser" : "ios";
  // Firefox instala pelo menu dele; não tem o convite automático do Chrome.
  const firefox = /Firefox\//i.test(ua) && !/Seamonkey/i.test(ua);
  if (/android/i.test(ua)) return firefox ? "firefox-android" : "android";
  if (firefox) return "firefox-desktop";
  return "desktop";
}

export function useInstall() {
  const w = (typeof window !== "undefined" ? window : undefined) as W | undefined;
  const [, force] = useState(0);
  const [platform, setPlatform] = useState<InstallPlatform>("desktop");

  useEffect(() => {
    if (!w) return;
    const ipadOs = /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
    setPlatform(
      detectPlatform(
        ipadOs ? "iPhone " + navigator.userAgent : navigator.userAgent,
        isStandalone(),
        isNativeApp(),
      ),
    );
    w.__bipSubs ??= new Set();
    const f = () => {
      force((n) => n + 1);
    };
    w.__bipSubs.add(f);
    return () => void w.__bipSubs?.delete(f);
  }, [w]);

  const canPrompt = !!w?.__bip;
  /** Espera o Chrome liberar a instalação (até 2,5 s; no iPhone e dentro do WhatsApp nunca libera). */
  const waitPrompt = async (): Promise<boolean> => {
    if (platform !== "android" && platform !== "desktop") return false;
    for (let i = 0; i < 10 && !w?.__bip; i++) await new Promise((r) => setTimeout(r, 250));
    return !!w?.__bip;
  };
  /** "aceito" = o celular começou a instalar (o ícone pode levar até 1 minuto). */
  const promptInstall = async (): Promise<InstallResult> => {
    const e = w?.__bip;
    if (!e) return "falhou";
    let r: InstallResult = "falhou";
    try {
      await e.prompt();
      r = (await e.userChoice).outcome === "accepted" ? "aceito" : "cancelado";
    } catch {
      /* o navegador recusou: a tela mostra os passos pelo menu */
    }
    if (w) w.__bip = null;
    force((n) => n + 1);
    void logEvent("info", "Ação: instalar o app", { extra: { resultado: r, onde: platform } });
    return r;
  };
  const installed = !!(w as (W & { __bipInstalled?: boolean }) | undefined)?.__bipInstalled;
  return { installed, platform, canPrompt, waitPrompt, promptInstall };
}
