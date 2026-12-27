import { createFileRoute, Navigate } from "@tanstack/react-router";
import { z } from "zod";

// A Rede de Apoio fica no Perfil. Links antigos e a voz ("cadastrar telefone da minha filha")
// continuam chegando aqui e vão para lá.
export const Route = createFileRoute("/_authenticated/familia")({
  validateSearch: z.object({
    v: z.enum(["familia", "medicos", "emergencia", "contatos", "relatorio"]).optional(),
    /** 1 = abrir já o cadastro com o assistente guiado por voz. */
    voz: z.number().optional(),
  }),
  component: RedeDeApoio,
});

function RedeDeApoio() {
  const { voz, v } = Route.useSearch();
  if (v === "relatorio") return <Navigate to="/relatorios" search={{ v: "exportar" }} replace />;
  return <Navigate to="/configuracoes" search={{ aba: "rede", ...(voz ? { voz } : {}) }} replace />;
}
