import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { canEnterApp, storedSessionExists } from "@/lib/auth-session";
import { asset } from "@/lib/site";
import { AppShell } from "@/components/app-shell";

let checked = false;

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  // Usa a sessão guardada no celular (não pergunta ao servidor a cada tela): assim a pessoa
  // não é mandada para "Entrar" por causa de internet fraca. Só sai ao tocar em "Sair".
  beforeLoad: async () => {
    // Já entrou neste celular: abre a tela na hora e confere a sessão por trás.
    if (storedSessionExists()) {
      if (!checked) {
        checked = true;
        void canEnterApp().then((ok) => {
          if (!ok) globalThis.location?.assign(asset("entrar"));
        });
      }
      return;
    }
    if (!(await canEnterApp())) throw redirect({ to: "/entrar" });
  },
  component: () => (
    <AppShell>
      <Outlet />
    </AppShell>
  ),
});
