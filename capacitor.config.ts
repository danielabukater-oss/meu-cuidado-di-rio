import type { CapacitorConfig } from "@capacitor/cli";

// App nativo "casca": abre o site publicado do Cuidar+ dentro de um app Android/iPhone.
// Vantagem: toda atualização publicada pelo GitHub chega sozinha, sem nova versão do app,
// e o app ganha acesso à Apple Saúde / Health Connect.
// O endereço vem da variável CUIDAR_URL (definida no build pelo GitHub Actions).
const url = process.env["CUIDAR_URL"] ?? "https://danielabukater-oss.github.io/meu-cuidado-di-rio/";

const config: CapacitorConfig = {
  appId: "br.com.cuidarmais.app",
  appName: "Cuidar+",
  webDir: "native-shell",
  server: {
    url,
    cleartext: false,
    allowNavigation: [new URL(url).host],
  },
  android: { allowMixedContent: false },
};

export default config;
