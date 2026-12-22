// O app mora numa subpasta do GitHub Pages (/meu-cuidado-di-rio/). Todo endereço completo sai daqui.
const BASE = import.meta.env.BASE_URL || "/";

/** Arquivo público do app: asset("icon-192-v2.png"). */
export const asset = (file: string) => `${BASE}${file.replace(/^\//, "")}`;

/** Endereço completo de uma tela (para e-mail, WhatsApp etc.): siteUrl("/reset-password"). */
export const siteUrl = (path = "") =>
  typeof window === "undefined" ? "" : `${window.location.origin}${asset(path)}`;
