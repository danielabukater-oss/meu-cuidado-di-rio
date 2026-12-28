import { render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { activePersonId, setActivePerson } from "@/lib/person";
import { guardarToque } from "@/lib/widgets";

const h = vi.hoisted(() => ({ nav: vi.fn(), abrir: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => h.nav }));
vi.mock("@/lib/logger", () => ({ logEvent: vi.fn(), reportBackendError: vi.fn() }));
vi.mock("@/lib/profile", () => ({
  titularQuery: () => ({ queryKey: ["t"], queryFn: () => ({ id: "eu", full_name: "Marina S" }) }),
}));
vi.mock("@/lib/person-data", () => ({
  usePeople: () => ({
    q: { data: [{ id: "ana" }], isFetchedAfterMount: true },
    list: [{ id: "ana", name: "Ana" }],
  }),
}));
vi.mock("@/lib/visible-mods-data", () => ({
  useVisibleMap: () => ({ data: {} }),
  visibleKey: (x: string | null) => x,
}));
vi.mock("@/lib/share-data", () => {
  const data = { me: "eu", joined: [{ owner_id: "avo", owner_name: "Lúcia" }], given: [] };
  return { openAccount: h.abrir, useCareLinks: () => ({ data }) };
});

import { WidgetLink } from "@/components/widget-link";

const abre = (vai: string, owner: string, pessoa: string) => {
  guardarToque({ vai, owner, pessoa });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <WidgetLink />
    </QueryClientProvider>,
  );
};
const telas = () => h.nav.mock.calls.map((c) => c[0] as unknown);

describe("abrir pelo widget", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
    h.nav.mockResolvedValue(undefined);
    setActivePerson(null);
  });
  it("troca para a pessoa do widget antes de abrir o formulário", async () => {
    let quem: string | null = "";
    h.nav.mockImplementation((t: { to: string }) => {
      if (t.to === "/como-estou") quem = activePersonId();
      return Promise.resolve();
    });
    abre("medir", "eu", "ana");
    await waitFor(() => expect(h.nav).toHaveBeenCalledTimes(2));
    expect(telas()).toEqual([{ to: "/app" }, { to: "/como-estou", search: { v: "medir" } }]);
    expect(quem).toBe("ana");
  });
  it("mesma pessoa: vai direto, sem fechar o que está aberto", async () => {
    setActivePerson("ana");
    abre("consulta", "eu", "ana");
    await waitFor(() => expect(telas()).toEqual([{ to: "/consultas", search: { v: "nova" } }]));
  });
  it("pessoa apagada: abre o Início e não anota em nome de outra", async () => {
    abre("medir", "eu", "sumiu");
    await waitFor(() => expect(telas()).toEqual([{ to: "/app" }]));
    expect(activePersonId()).toBeNull();
  });
  it("cadastro compartilhado: troca de cadastro; sem acesso, não troca", async () => {
    abre("remedios", "avo", "");
    await waitFor(() =>
      expect(h.abrir).toHaveBeenCalledWith({ me: "eu", owner: "avo", name: "Lúcia" }),
    );
    expect(sessionStorage.getItem("cuidar-widget-toque")).toContain("avo");
    h.abrir.mockClear();
    sessionStorage.clear();
    abre("remedios", "estranho", "");
    await waitFor(() => expect(telas()).toContainEqual({ to: "/app" }));
    expect(h.abrir).not.toHaveBeenCalled();
  });
});
