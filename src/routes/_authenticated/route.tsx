import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { canEnterApp } from "@/lib/auth-session";
import { AppShell } from "@/components/app-shell";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  // Usa a sessão guardada no celular (não pergunta ao servidor a cada tela): assim a pessoa
  // não é mandada para "Entrar" por causa de internet fraca. Só sai ao tocar em "Sair".
  beforeLoad: async () => {
    if (!(await canEnterApp())) throw redirect({ to: "/entrar" });
  },
  component: () => (
    <AppShell>
      <Outlet />
    </AppShell>
  ),
});
