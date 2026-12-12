import { createFileRoute, Navigate } from "@tanstack/react-router";
import { z } from "zod";

// "Minha família" agora é uma aba do Perfil. Links antigos (e a voz) continuam funcionando.
export const Route = createFileRoute("/_authenticated/familia")({
  validateSearch: z.object({
    v: z.enum(["contatos", "relatorio"]).optional(),
    /** 1 = abrir já o cadastro com o assistente guiado por voz. */
    voz: z.number().optional(),
  }),
  head: () => ({ meta: [{ title: "Minha família — Cuidar+" }] }),
  component: Familia,
});

export type { Contact } from "@/components/family-contacts";

function Familia() {
  const { voz, v } = Route.useSearch();
  if (v === "relatorio") return <Navigate to="/relatorios" search={{ p: "familia" }} replace />;
  return (
    <Navigate
      to="/configuracoes"
      search={{ aba: "familia", ...(voz === 1 ? { voz: 1 } : {}) }}
      replace
    />
  );
}
