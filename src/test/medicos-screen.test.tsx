// Teste de tela do Cadastro médico: só os cadastrados, com filtro por especialidade.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const db: Record<string, Row[]> = {};
const USER = { id: "u1", email: "maria@example.com" };

function builder(table: string) {
  const rows = () => (db[table] ??= []);
  const filters: ((r: Row) => boolean)[] = [];
  let op: { kind: string; v?: unknown; o?: { onConflict?: string } | undefined } = {
    kind: "select",
  };
  let range: [number, number] | null = null;
  const run = () => {
    const list = rows();
    if (op.kind === "insert") {
      for (const r of [op.v].flat() as Row[]) list.push({ id: crypto.randomUUID(), ...r });
      return { data: null, error: null };
    }
    if (op.kind === "upsert") {
      const keys = (op.o?.onConflict ?? "id").split(",");
      for (const r of [op.v].flat() as Row[]) {
        const hit = list.find((x) => keys.every((k) => x[k] === r[k]));
        if (hit) Object.assign(hit, r);
        else list.push({ id: crypto.randomUUID(), ...r });
      }
      return { data: null, error: null };
    }
    const hits = list.filter((r) => filters.every((f) => f(r)));
    if (op.kind === "update") {
      hits.forEach((h) => Object.assign(h, op.v));
      return { data: null, error: null };
    }
    if (op.kind === "delete") {
      db[table] = list.filter((r) => !hits.includes(r));
      return { data: null, error: null };
    }
    const out = range ? hits.slice(range[0], range[1] + 1) : hits;
    return { data: out.map((r) => ({ ...r })), error: null };
  };
  const q: Record<string, unknown> = {
    select: () => q,
    insert: (v: unknown) => ((op = { kind: "insert", v }), q),
    upsert: (v: unknown, o?: { onConflict?: string }) => ((op = { kind: "upsert", v, o }), q),
    update: (v: unknown) => ((op = { kind: "update", v }), q),
    delete: () => ((op = { kind: "delete" }), q),
    eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
    gte: (c: string, v: string) => (filters.push((r) => String(r[c]) >= v), q),
    lte: (c: string, v: string) => (filters.push((r) => String(r[c]) <= v), q),
    in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), q),
    is: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), q),
    order: () => q,
    limit: () => q,
    range: (a: number, b: number) => ((range = [a, b]), q),
    maybeSingle: () => Promise.resolve({ data: run().data?.[0] ?? null, error: null }),
    single: () => Promise.resolve({ data: run().data?.[0] ?? null, error: null }),
    then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
      Promise.resolve(run()).then(res, rej),
  };
  return q;
}

vi.mock("@/integrations/supabase/client", () => {
  const supabase = {
    from: (t: string) => builder(t),
    rpc: () => Promise.resolve({ data: null, error: null }),
    auth: {
      getUser: () => Promise.resolve({ data: { user: USER }, error: null }),
      getSession: () =>
        Promise.resolve({ data: { session: { user: USER, access_token: "x" } }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    functions: { invoke: () => Promise.resolve({ data: null, error: null }) },
    channel: () => ({ on: () => ({ subscribe: () => ({}) }), subscribe: () => ({}) }),
    removeChannel: () => {},
  };
  return { supabase };
});

async function open(path: string) {
  const { routeTree } = await import("@/routeTree.gen");
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createRouter({
    routeTree,
    context: { queryClient },
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  await act(async () => {
    await router.load();
  });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

beforeEach(() => {
  for (const k of Object.keys(db)) delete db[k];
  localStorage.clear();
  db["profiles"] = [{ id: "u1", full_name: "Maria Silva", consent_at: "2026-01-01T00:00:00Z" }];
  const d = (id: string, name: string, specialty: string | null, place: string | null = null) => ({
    id,
    owner_id: "u1",
    name,
    specialty,
    place,
    phone: null,
  });
  db["doctors"] = [
    d("d1", "Ana Lima", "Cardiologista", "Rua A, 10, Sorocaba - SP"),
    d("d2", "Bruno Reis", "Pediatra"),
    d("d3", "Carla Dias", "cardiologia"),
  ];
  db["appointments"] = [
    {
      id: "c1",
      owner_id: "u1",
      doctor: "Davi Antigo",
      specialty: "Ortopedista",
      place: null,
      starts_at: "2026-02-01T12:00:00Z",
      questions: [],
      notes: null,
    },
  ];
});
afterEach(cleanup);

describe("Cadastro médico", () => {
  const nomes = () =>
    screen.getAllByRole("button", { name: /^Corrigir / }).map((b) => b.getAttribute("aria-label"));

  it("filtra por várias especialidades e organiza por cidade, só com os cadastrados", async () => {
    await open("/consultas?v=medico");
    fireEvent.click(await screen.findByRole("button", { name: "Filtrar" }, { timeout: 5000 }));
    const esp = within(screen.getByRole("group", { name: "Especialidade" }));
    expect(esp.getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Cardiologista (2)",
      "Pediatra (1)",
    ]);
    expect(screen.queryByText("Davi Antigo")).toBeNull();
    fireEvent.click(esp.getByRole("button", { name: /Cardiologista/ }));
    expect(nomes()).toEqual(["Corrigir Ana Lima", "Corrigir Carla Dias"]);
    // Várias de uma vez; tocar de novo desmarca.
    fireEvent.click(esp.getByRole("button", { name: /Pediatra/ }));
    expect(nomes()).toHaveLength(3);
    expect(screen.getByRole("button", { name: "Filtrar (2)" })).toBeTruthy();
    fireEvent.click(esp.getByRole("button", { name: /Cardiologista/ }));
    expect(nomes()).toEqual(["Corrigir Bruno Reis"]);
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));

    fireEvent.click(screen.getByRole("button", { name: "Organizar" }));
    fireEvent.click(screen.getByRole("button", { name: "Cidade" }));
    expect(screen.getByText("Sorocaba - SP (1)")).toBeTruthy();
    expect(screen.getByText("Sem cidade (2)")).toBeTruthy();
  }, 30000);

  it("cidade usada entra com um toque, no fim do endereço", async () => {
    await open("/consultas?v=medico");
    fireEvent.click(
      await screen.findByRole("button", { name: "Corrigir Bruno Reis" }, { timeout: 5000 }),
    );
    fireEvent.click(screen.getByRole("button", { name: /^Cidade, endereço e telefone/ }));
    fireEvent.change(screen.getByLabelText("Endereço (rua e número)"), {
      target: { value: "Rua B, 20" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sorocaba - SP" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Salvar médico" }));
    });
    await waitFor(() =>
      expect(db["doctors"]!.find((x) => x["id"] === "d2")!["place"]).toBe(
        "Rua B, 20, Sorocaba - SP",
      ),
    );
  }, 30000);
});
