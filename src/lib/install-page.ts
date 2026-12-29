import type { InstallPlatform } from "@/lib/install";
import { siteUrl } from "@/lib/site";

/** Sempre a versão mais nova do app Android (publicada por .github/workflows/android-apk.yml). */
export const APK_URL =
  "https://github.com/danielabukater-oss/meu-cuidado-di-rio/releases/latest/download/cuidar-mais.apk";

/** O que mostrar na página Instalar. Dentro do WhatsApp, quem diz o aparelho é o navegador. */
export function installKind(p: InstallPlatform, ua: string): "android" | "iphone" | "computador" {
  if (p === "ios" || p === "ios-other-browser" || /iphone|ipad|ipod/i.test(ua)) return "iphone";
  return /android/i.test(ua) ? "android" : "computador";
}

export const inviteText = () =>
  `Estou usando o Cuidar+ para cuidar de remédios, consultas e da saúde da família. É grátis: ${siteUrl("instalar")}`;
