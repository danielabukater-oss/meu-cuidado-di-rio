import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { keepSaved } from "./lib/query-cache";
import { captureInvite } from "./lib/shared-account";
import { captureWidget } from "./lib/widgets";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  // Link do convite: guarda o código antes de qualquer tela mudar o endereço.
  if (typeof window !== "undefined") {
    captureInvite();
    captureWidget();
  }
  // One client per request: a module-level QueryClient leaks cached data between SSR requests.
  const queryClient = new QueryClient({
    // Voltar para uma tela já vista abre na hora (e atualiza por trás).
    defaultOptions: { queries: { gcTime: 30 * 60000 } },
  });
  if (typeof window !== "undefined") keepSaved(queryClient);

  const router = createRouter({
    routeTree,
    basepath: import.meta.env.BASE_URL,
    context: { queryClient },
    scrollRestoration: true,
    // Lets Query own freshness; set caching defaults on the QueryClient, not the router.
    defaultPreloadStaleTime: 0,
  });

  return router;
};
