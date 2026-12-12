// Versão do app: gerada sozinha a cada build (data e hora de Brasília, AAAA.MM.DD.HHMM).
// Aparece em Perfil → App e conta e vai junto em cada registro de erro na gerência.
declare const __APP_BUILD__: string | undefined;

export const APP_VERSION: string =
  typeof __APP_BUILD__ === "string" && __APP_BUILD__ ? __APP_BUILD__ : "dev";

/** "2026.12.12.1530" → "12/12/2026 15:30" (para mostrar à pessoa). */
export function versionLabel(v: string = APP_VERSION): string {
  const m = /^(\d{4})\.(\d{2})\.(\d{2})\.(\d{2})(\d{2})$/.exec(v);
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : v;
}
