// Navegação em 2 níveis: Nível 1 (barra rolável no topo, 8 itens) e Nível 2 (3 abas abaixo
// do título). Só 1 item de cada nível ativo, sem barra de baixo. Links antigos continuam.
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
const level2 = (name: string) => screen.findByRole("navigation", { name }, { timeout: 5000 });
const texts = (el: HTMLElement) =>
  within(el)
    .getAllByRole("link")
    .map((l) => l.textContent?.trim());
const L1 = ["Remédios", "Como estou", "Consultas", "Vacinas", "Exercício", "Relatórios"];

describe("Navegação simples", () => {
  it("barra de baixo com 6 partes, casinha no topo e 3 abas abaixo do título", async () => {
    for (const [path, active, sub, subs] of [
      [
        "/remedios",
        "Remédios",
        "Partes de Remédios",
        ["Agenda e registro", "Cadastro remédio", "Histórico"],
      ],
      [
        "/como-estou",
        "Como estou",
        "Partes de Como estou",
        ["Registrar medições", "Registrar sintomas", "Evolução"],
      ],
      [
        "/consultas",
        "Consultas",
        "Partes de Consultas",
        ["Agenda consulta", "Cadastro médico", "Histórico"],
      ],
      ["/atividades", "Exercício", "Partes de Exercício", ["Próximos", "Registrar", "Histórico"]],
      [
        "/relatorios",
        "Relatórios",
        "Partes de Relatórios",
        ["Remédios", "Como estou", "Consultas", "Vacinas", "Exercício"],
      ],
    ] as const) {
      await open(path);
      await screen.findByRole("link", { name: "Voltar para o início" }, { timeout: 5000 });
      expect(texts(menu())).toEqual(L1);
      const on1 = within(menu()).getAllByRole("link", { current: "page" });
      expect(on1.map((l) => l.textContent?.trim())).toEqual([active]);
      const nav2 = await level2(sub);
      expect(texts(nav2)).toEqual([...subs]);
      expect(within(nav2).getAllByRole("link", { current: "page" })).toHaveLength(1);
      // Só a barra de baixo e as abas da parte (Relatórios tem também o período: 3 níveis).
      expect(screen.getAllByRole("navigation")).toHaveLength(path === "/relatorios" ? 3 : 2);
      cleanup();
    }
  }, 90000);

  it("Vacinas com Caderneta e Histórico; Exames saiu do app", async () => {
    await open("/vacinas");
    const nav2 = await level2("Partes de Vacinas");
    expect(texts(nav2)).toEqual(["Agenda vacina", "Caderneta e registro", "Histórico"]);
    cleanup();
    await open("/exames");
    await screen.findByRole("link", { name: /Perfil/ }, { timeout: 5000 });
    expect(document.body.textContent).not.toMatch(/exames/i);
  }, 60000);
});

describe("Relatórios", () => {
  it("3 níveis: Relatórios → tipo → período (7, 15, 30, 90 ou datas)", async () => {
    await open("/relatorios?p=remedios");
    await screen.findByRole("button", { name: /Compartilhar pelo WhatsApp/ }, { timeout: 5000 });
    expect(screen.getByRole("link", { name: "Remédios", current: "page" })).toBeTruthy();
    const periodo = await level2("Período do relatório");
    expect(texts(periodo)).toEqual(["7 dias", "15 dias", "30 dias", "90 dias", "Escolher datas"]);
    expect(within(periodo).getByRole("link", { current: "page" }).textContent).toBe("30 dias");
    // Período escolhido na aba: sem a caixa Período repetida embaixo.
    expect(screen.queryByRole("button", { name: /^Período/ })).toBeNull();
    cleanup();

    // Escolher datas: De e Até já aparecem, sem caixa para abrir.
    await open("/relatorios?p=remedios&d=0");
    const datas = await screen.findByRole(
      "group",
      { name: "Datas do relatório" },
      { timeout: 5000 },
    );
    await screen.findByRole("button", { name: /Compartilhar pelo WhatsApp/ }, { timeout: 5000 });
    const campo = (l: string) => within(datas).getByLabelText(l, { selector: "input" });
    await act(async () => {
      fireEvent.change(campo("De"), { target: { value: "01/02/2026" } });
    });
    await act(async () => {
      fireEvent.change(campo("Até"), { target: { value: "10/02/2026" } });
    });
    expect(await screen.findByText("01/02/2026 a 10/02/2026")).toBeTruthy();
    // Trocar o tipo não perde as datas.
    const outros = await level2("Partes de Relatórios");
    await act(async () => {
      fireEvent.click(within(outros).getByRole("link", { name: "Consultas" }));
    });
    await screen.findByText("Relatório de consultas", {}, { timeout: 5000 });
    expect((campo("De") as HTMLInputElement).value).toBe("01/02/2026");
    cleanup();

    // Trocar o tipo mantém o período escolhido.
    await open("/relatorios?p=remedios&d=7");
    const tipos = await level2("Partes de Relatórios");
    expect(within(tipos).getByRole("link", { name: "Consultas" }).getAttribute("href")).toMatch(
      /d=7/,
    );
    cleanup();

    await open("/consultas?tab=relatorio");
    await screen.findByText("Relatório de consultas", {}, { timeout: 5000 });
    expect(screen.getByRole("link", { name: "Consultas", current: "page" })).toBeTruthy();
    cleanup();

    // Links antigos: Adesão abre Remédios.
    await open("/relatorios?v=adesao");
    await screen.findByRole("link", { name: "Remédios", current: "page" }, { timeout: 5000 });
  }, 60000);
});

describe("Exercício e Rede de Apoio", () => {
  it("Próximos, Registrar e Histórico; Rede de Apoio abre no Perfil", async () => {
    await open("/atividades");
    await screen.findByRole("link", { name: "Próximos", current: "page" }, { timeout: 5000 });
    expect(screen.getByRole("heading", { name: "Exercício" })).toBeTruthy();
    cleanup();

    await open("/atividades?v=historico");
    await screen.findByRole("combobox", { name: "Período" }, { timeout: 5000 });
    expect(screen.getByRole("combobox", { name: "Intensidade" })).toBeTruthy();
    cleanup();

    // Registrar: só o que já fez. Marcar fica em Próximos.
    await open("/atividades?v=registrar");
    await screen.findByRole("button", { name: /Já fiz: registrar agora/ }, { timeout: 5000 });
    expect(screen.getByRole("link", { name: "Registrar", current: "page" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Marcar exercício/ })).toBeNull();
    cleanup();

    await open("/atividades");
    fireEvent.click(
      await screen.findByRole("button", { name: /^Marcar exercício/ }, { timeout: 5000 }),
    );
    expect(screen.queryByRole("button", { name: /Já fiz/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Próximos", current: "page" })).toBeTruthy();
    // Tudo agrupado; escolheu, a lista se recolhe.
    expect(screen.queryByRole("button", { name: /^\S* ?Caminhada$/ })).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: /Andar e pedalar/ }));
    fireEvent.click(screen.getByRole("button", { name: /Caminhada$/ }));
    expect(screen.getByRole("button", { name: "Trocar" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Na água/ })).toBeNull();
    cleanup();

    // Rede de Apoio fica no Perfil: o link antigo abre lá.
    await open("/familia");
    await act(async () => {
      fireEvent.click(
        await screen.findByRole("button", { name: /Adicionar pessoa/ }, { timeout: 5000 }),
      );
    });
    expect(screen.getByRole("button", { name: "Rede de Apoio", expanded: true })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Filha" })).toBeTruthy();
  }, 60000);
});

describe("Consultas", () => {
  it("Marcar consulta e Cadastro médico abrem nas abas certas; Registrar consulta abre pelo Histórico", async () => {
    await open("/consultas?tab=historico");
    fireEvent.click(
      await screen.findByRole("link", { name: "Registrar consulta" }, { timeout: 5000 }),
    );
    expect(
      await screen.findByRole("button", { name: /^Registrar consulta/ }, { timeout: 5000 }),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Histórico", current: "page" })).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Registrar consulta/ }));
    });
    expect(
      await screen.findByRole("button", { name: /Cadastrar médico/ }, { timeout: 5000 }),
    ).toBeTruthy();
    cleanup();

    await open("/consultas?v=nova");
    await screen.findByRole(
      "link",
      { name: "Agenda consulta", current: "page" },
      { timeout: 5000 },
    );
    cleanup();

    await open("/consultas?v=medico");
    await screen.findByRole(
      "link",
      { name: "Cadastro médico", current: "page" },
      { timeout: 5000 },
    );
    fireEvent.click(await screen.findByRole("button", { name: /Cadastrar médico/ }));
    expect(screen.getByRole("button", { name: /^Salvar médico/ })).toBeTruthy();
    cleanup();

    // Link antigo "Por médico" abre o Histórico.
    await open("/consultas?tab=medicos");
    await screen.findByRole("link", { name: "Histórico", current: "page" }, { timeout: 5000 });
  }, 60000);
});
