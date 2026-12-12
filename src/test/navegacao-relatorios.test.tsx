// Navegação: barra de baixo com Relatórios (sem Início), casinha no topo de cada parte,
// área Relatórios com 4 seções, relatórios fora das partes e Consultas com a aba
// "Registrar consulta" no lugar de "Por médico".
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

const today = (() => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
})();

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
  db["profiles"] = [{ id: "u1", full_name: "Maria Silva", consent_at: "2026-01-01T00:00:00Z" }];
  db["symptom_logs"] = [];
  db["vital_signs"] = [];
  db["medications"] = [];
  db["dose_logs"] = [];
  db["emergency_contacts"] = [];
  db["appointments"] = [
    {
      id: "c1",
      owner_id: "u1",
      doctor: "Dra. Ana",
      specialty: "Cardiologia",
      place: null,
      starts_at: new Date(Date.now() - 3 * 86400000).toISOString(),
      questions: [],
      notes: null,
    },
  ];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(cleanup);

const menu = () => screen.getByRole("navigation", { name: "Menu principal" });

describe("Navegação", () => {
  it("barra de baixo com Relatórios por último e casinha no topo de cada parte", async () => {
    for (const path of ["/remedios", "/como-estou", "/consultas", "/atividades", "/relatorios"]) {
      await open(path);
      await screen.findByRole("link", { name: "Voltar para o início" }, { timeout: 5000 });
      const links = within(menu())
        .getAllByRole("link")
        .map((l) => l.textContent?.trim());
      expect(links).toEqual(["Remédios", "Como estou", "Consultas", "Exercício", "Relatórios"]);
      cleanup();
    }
  }, 60000);

  it("as partes não têm mais a aba Relatórios", async () => {
    for (const [path, label] of [
      ["/remedios", "Partes de Meus remédios"],
      ["/como-estou", "Partes de Como estou"],
      ["/consultas", "Partes de Minhas consultas"],
      ["/atividades", "Partes de Exercício e amigos"],
    ] as const) {
      await open(path);
      const tabs = await screen.findByRole("navigation", { name: label }, { timeout: 5000 });
      expect(within(tabs).queryByText(/Relatório/)).toBeNull();
      cleanup();
    }
  }, 60000);
});

describe("Área Relatórios", () => {
  it("4 seções, cada uma com o seu relatório; links antigos levam para cá", async () => {
    await open("/relatorios");
    const tabs = await screen.findByRole(
      "navigation",
      { name: "Escolha o relatório" },
      { timeout: 5000 },
    );
    expect(
      within(tabs)
        .getAllByRole("link")
        .map((l) => l.textContent?.trim()),
    ).toEqual(["Remédios", "Como estou", "Consultas", "Exercício"]);
    await screen.findByRole("button", { name: /Compartilhar pelo WhatsApp/ }, { timeout: 5000 });
    // Filtros em caixas que abrem e fecham: Período, Remédios e Situação.
    const periodo = screen.getByRole("button", { name: /Período/ });
    expect(periodo.textContent).toMatch(/Últimos 30 dias/);
    expect(screen.queryByRole("group", { name: "Período" })).toBeNull();
    await act(async () => {
      fireEvent.click(periodo);
    });
    const opts = within(screen.getByRole("group", { name: "Período" }))
      .getAllByRole("button")
      .map((b) => b.textContent?.trim());
    expect(opts).toEqual(["7 dias", "15 dias", "30 dias", "60 dias", "90 dias"]);
    expect(screen.getByRole("button", { name: /Editar datas/ })).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "15 dias" }));
    });
    // Escolheu: a caixa se fecha e mostra o novo período.
    expect(screen.queryByRole("group", { name: "Período" })).toBeNull();
    expect(screen.getByRole("button", { name: /Período/ }).textContent).toMatch(/Últimos 15 dias/);
    // Filtrar por: Remédio e Situação (ligar mostra a caixa; tirar esconde).
    const by = screen.getByRole("group", { name: "Filtrar por" });
    expect(screen.queryByRole("button", { name: /^Remédios/ })).toBeNull();
    await act(async () => {
      fireEvent.click(within(by).getByRole("button", { name: /Remédio/ }));
    });
    expect(screen.getByRole("button", { name: /^Remédios/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Situação/ })).toBeNull();
    cleanup();

    await open("/consultas?tab=relatorio");
    await screen.findByText("Relatório de consultas", {}, { timeout: 5000 });
    expect(screen.getByRole("link", { name: "Consultas", current: "page" })).toBeTruthy();
    cleanup();

    await open("/familia?v=relatorio");
    // Sem relatório da Família: o link antigo abre o de Remédios.
    await screen.findByRole("link", { name: "Remédios", current: "page" }, { timeout: 5000 });
    cleanup();

    await open("/remedios?v=relatorio");
    await screen.findByRole("link", { name: "Remédios", current: "page" }, { timeout: 5000 });
  }, 60000);
});

describe("Exercício e amigos e Família no Perfil", () => {
  it("abas Próximos, Marcar e Histórico; Família abre no Perfil", async () => {
    await open("/atividades");
    const tabs = await screen.findByRole(
      "navigation",
      { name: "Partes de Exercício e amigos" },
      { timeout: 5000 },
    );
    expect(
      within(tabs)
        .getAllByRole("link")
        .map((l) => l.textContent?.trim()),
    ).toEqual(["Próximos", "Marcar", "Histórico"]);
    expect(screen.getByRole("heading", { name: "Exercício e amigos" })).toBeTruthy();
    cleanup();

    await open("/atividades?v=historico");
    await screen.findByRole("group", { name: "Período" }, { timeout: 5000 });
    expect(screen.getByRole("group", { name: "O que mostrar" })).toBeTruthy();
    cleanup();

    // Marcar: no padrão da consulta (marcar, falar, já fiz e a lista para registrar).
    await open("/atividades?v=marcar");
    await screen.findByRole("button", { name: /Já fiz: registrar agora/ }, { timeout: 5000 });
    expect(screen.getByRole("button", { name: /Marcar falando/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Marcar exercício ou encontro/ }));
    expect(await screen.findByRole("button", { name: /Academia/ })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Dia" })).toBeTruthy();
    cleanup();

    await open("/relatorios?p=atividades");
    await screen.findByRole("link", { name: "Exercício", current: "page" }, { timeout: 5000 });
    cleanup();

    await open("/familia");
    await screen.findByRole("link", { name: /Família/, current: "page" }, { timeout: 5000 });
    expect(screen.getByRole("navigation", { name: "Partes do perfil" })).toBeTruthy();
    await act(async () => {
      fireEvent.click(
        await screen.findByRole("button", { name: /Adicionar pessoa/ }, { timeout: 5000 }),
      );
    });
    expect(screen.getByRole("button", { name: "Filha" })).toBeTruthy();
  }, 60000);
});

describe("Consultas", () => {
  it("aba Registrar consulta abre o formulário; Histórico sem botão de registrar", async () => {
    await open("/consultas");
    const tabs = await screen.findByRole(
      "navigation",
      { name: "Partes de Minhas consultas" },
      { timeout: 5000 },
    );
    const names = within(tabs)
      .getAllByRole("link")
      .map((l) => l.textContent?.trim() ?? "");
    expect(names.some((n) => /Próximas/.test(n))).toBe(true);
    expect(names.some((n) => /Histórico/.test(n))).toBe(true);
    expect(names).toContain("Registrar consulta");
    // Ordem: Próximas, Registrar consulta, Histórico
    expect(names.findIndex((n) => /Próximas/.test(n))).toBe(0);
    expect(names[1]).toBe("Registrar consulta");
    expect(/Histórico/.test(names[2] ?? "")).toBe(true);
    expect(names.some((n) => /Por médico/.test(n))).toBe(false);
    cleanup();

    await open("/consultas?tab=historico");
    await screen.findByRole("group", { name: "O que ver" }, { timeout: 5000 });
    expect(screen.getByRole("button", { name: /Agendadas/ })).toBeTruthy();
    const main = screen.getByRole("main");
    // Só a aba tem "Registrar consulta"; nenhum botão no conteúdo do Histórico.
    const regs = within(main)
      .queryAllByRole("link", { name: /Registrar consulta/ })
      .filter((l) => !l.closest('nav[aria-label="Partes de Minhas consultas"]'));
    expect(regs).toHaveLength(0);
    cleanup();

    await open("/consultas?tab=registrar");
    await screen.findByRole(
      "link",
      { name: "Registrar consulta", current: "page" },
      { timeout: 5000 },
    );
    // Formulário fechado; abre ao tocar em "Registrar consulta". "Registrar falando" logo abaixo.
    expect(screen.queryByLabelText(/Médico/)).toBeNull();
    expect(
      await screen.findByRole("button", { name: /Registrar falando/ }, { timeout: 5000 }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: /Marcadas/ })).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Registrar consulta/ }));
    });
    expect(await screen.findByLabelText(/Médico/, {}, { timeout: 5000 })).toBeTruthy();
    cleanup();

    // Link antigo "Por médico" abre o Histórico.
    await open("/consultas?tab=medicos");
    await screen.findByRole("link", { name: /Histórico/, current: "page" }, { timeout: 5000 });
  }, 60000);
});
