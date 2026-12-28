import { createFileRoute, Navigate } from "@tanstack/react-router";

// A parte Exames saiu do app (27/12/2026). O endereço antigo leva ao Início.
export const Route = createFileRoute("/_authenticated/exames")({
  component: () => <Navigate to="/app" replace />,
});
