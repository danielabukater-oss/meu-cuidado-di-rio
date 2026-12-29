// Cuidar+ no GitHub Pages: só arquivos estáticos, sem servidor. As funções de servidor ficam no
// Supabase (supabase/functions/cuidar). Quem publica é .github/workflows/publicar.yml.
import { copyFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";
import tailwindcss from "@tailwindcss/vite";
import viteReact from "@vitejs/plugin-react";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { VitePWA } from "vite-plugin-pwa";
import tsconfigPaths from "vite-tsconfig-paths";

const OUT = "dist/client";

// Versão automática: data e hora do build em Brasília (AAAA.MM.DD.HHMM). Cada publicação
// gera um número maior, sem precisar lembrar de mudar à mão.
const s = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
const buildStamp = `${s.slice(0, 10).replaceAll("-", ".")}.${s.slice(11, 13)}${s.slice(14, 16)}`;

// O GitHub Pages procura um arquivo para cada endereço: /remedios abre remedios.html.
// Toda tela é a mesma página, então copiamos. Tela nova: acrescentar aqui.
const TELAS = [
  "404",
  "admin",
  "app",
  "atividades",
  "boas-vindas",
  "como-estou",
  "configuracoes",
  "consultas",
  "em-breve",
  "entrar",
  "exames",
  "familia",
  "instalar",
  "privacidade",
  "relatorios",
  "remedios",
  "reset-password",
  "sos",
  "vacinas",
];
let gerarSw: (() => Promise<unknown>) | undefined;
const finalizar = (): Plugin => ({
  name: "cuidar-finalizar",
  apply: "build",
  enforce: "post",
  configResolved(config) {
    const pwa = config.plugins.find((p) => p.name === "vite-plugin-pwa");
    gerarSw = (pwa?.api as { generateSW?: () => Promise<unknown> } | undefined)?.generateSW;
  },
  buildApp: {
    order: "post",
    handler: async () => {
      // O sw.js (app instalado e atualização remota) é gerado depois de todas as páginas prontas.
      if (!gerarSw) throw new Error("vite-plugin-pwa sem generateSW: o app ficaria sem sw.js.");
      await gerarSw();
      for (const t of TELAS) copyFileSync(`${OUT}/index.html`, `${OUT}/${t}.html`);
    },
  },
});

export default defineConfig({
  base: "/meu-cuidado-di-rio/",
  define: { __APP_BUILD__: JSON.stringify(buildStamp) },
  css: { transformer: "lightningcss" },
  resolve: {
    alias: { "@": `${process.cwd()}/src` },
    dedupe: ["react", "react-dom", "@tanstack/react-query", "@tanstack/query-core"],
  },
  plugins: [
    tailwindcss(),
    tsconfigPaths({ projects: ["./tsconfig.json"] }),
    tanstackStart({ spa: { enabled: true, prerender: { outputPath: "/index.html" } } }),
    viteReact(),
    VitePWA({
      registerType: "prompt",
      injectRegister: null,
      devOptions: { enabled: false },
      manifest: false,
      filename: "sw.js",
      outDir: OUT,
      workbox: {
        navigateFallback: null,
        importScripts: ["aviso-sw.js"],
        globIgnores: ["aviso-sw.js"],
        globPatterns: ["**/*.{js,css,png,svg,webmanifest}"],
        runtimeCaching: [
          { urlPattern: ({ request }) => request.mode === "navigate", handler: "NetworkFirst" },
        ],
      },
    }),
    finalizar(),
  ],
});
