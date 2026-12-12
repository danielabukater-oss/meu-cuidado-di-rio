// @lovable.dev/vite-tanstack-config already includes tanstackStart, react, tailwind, nitro etc. Do NOT add them manually.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { VitePWA } from "vite-plugin-pwa";

// Versão automática: data e hora do build em Brasília (AAAA.MM.DD.HHMM). Cada publicação
// gera um número maior, sem precisar lembrar de mudar à mão.
const buildStamp = (() => {
  const d = new Date(Date.now() - 3 * 60 * 60 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}.${p(d.getUTCMonth() + 1)}.${p(d.getUTCDate())}.${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;
})();

export default defineConfig({
  tanstackStart: {
    server: { entry: "server" },
  },
  vite: {
    define: { __APP_BUILD__: JSON.stringify(buildStamp) },
    plugins: [
      VitePWA({
        registerType: "prompt",
        injectRegister: null,
        devOptions: { enabled: false },
        manifest: false,
        filename: "sw.js",
        outDir: "dist/client",
        workbox: {
          navigateFallback: null,
          globPatterns: ["**/*.{js,css,png,svg,webmanifest}"],
          runtimeCaching: [
            {
              urlPattern: ({ request, url }) =>
                request.mode === "navigate" && !url.pathname.startsWith("/~oauth"),
              handler: "NetworkFirst",
            },
          ],
        },
      }),
    ],
  },
});
