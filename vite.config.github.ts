// Build do Cuidar+ SEM Lovable: GitHub Actions compila e publica no Cloudflare (plano gratuito).
// Usado por .github/workflows/publicar.yml. O vite.config.ts continua sendo o do Lovable até a virada;
// depois dela, este arquivo toma o lugar dele.
import { defineConfig, type Plugin } from "vite";
import tailwindcss from "@tailwindcss/vite";
import viteReact from "@vitejs/plugin-react";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { nitro } from "nitro/vite";
import { VitePWA } from "vite-plugin-pwa";
import tsconfigPaths from "vite-tsconfig-paths";

// Versão automática: data e hora do build em Brasília (AAAA.MM.DD.HHMM).
const s = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
const buildStamp = `${s.slice(0, 10).replaceAll("-", ".")}.${s.slice(11, 13)}${s.slice(14, 16)}`;

export default defineConfig({
  define: { __APP_BUILD__: JSON.stringify(buildStamp) },
  css: { transformer: "lightningcss" },
  resolve: {
    alias: { "@": `${process.cwd()}/src` },
    dedupe: ["react", "react-dom", "@tanstack/react-query", "@tanstack/query-core"],
  },
  plugins: [
    tailwindcss(),
    tsconfigPaths({ projects: ["./tsconfig.json"] }),
    tanstackStart({
      server: { entry: "server" },
      importProtection: {
        behavior: "error",
        client: { files: ["**/server/**"], specifiers: ["server-only"] },
      },
    }),
    nitro({
      preset: "cloudflare-module",
      output: { dir: "dist", serverDir: "dist/server", publicDir: "dist/client" },
      cloudflare: { nodeCompat: true, deployConfig: true },
    }) as Plugin[],
    viteReact(),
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
});
