// Teste de tela de "Como estou" com um banco de mentira em memória:
// "Se sentindo" grava um registro com vários sintomas × lugares, o histórico edita sem
// duplicar, e Relatório e Medições abrem.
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
    is: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), q),
    in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), q),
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
  vi.stubGlobal("confirm", () => true);
  // Os gráficos usam ResizeObserver (existe no celular, não no jsdom).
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

const click = async (el: HTMLElement) => {
  await act(async () => {
    fireEvent.click(el);
  });
};

/** Item no cartão de resumo da Evolução (não nas linhas de baixo). */
const inSummary = (name: string) => {
  const cards = screen.queryAllByRole("region", { name: /^(Como se sentiu|Medições)$/ });
  return cards.map((c) => within(c).queryByText(name)).find(Boolean) ?? null;
};

describe("Como estou — Se sentindo", () => {
  it("vários sintomas e lugares, Outro, intensidade por par e um registro só", async () => {
    await open("/como-estou");
    expect(
      await screen.findByRole(
        "link",
        { name: "Registrar sintomas", current: "page" },
        { timeout: 5000 },
      ),
    ).toBeTruthy();
    await click(screen.getByRole("button", { name: /Dor de cabeça/ }));
    await click(screen.getByRole("button", { name: /Tontura/ }));
    // Partes que abrem e fecham (tela mais curta)
    await click(screen.getByRole("button", { name: /Onde\?/ }));
    await click(screen.getByRole("button", { name: "Cabeça" }));
    await click(screen.getByRole("button", { name: "Costas" }));
    expect(screen.getByText("Dor de cabeça — Cabeça")).toBeTruthy();
    expect(screen.getByText("Tontura — Costas")).toBeTruthy();

    // "Outro" com descrição
    await click(screen.getAllByRole("button", { name: /Outro$/ })[0]!);
    fireEvent.change(screen.getByLabelText(/Outro sintoma/), { target: { value: "coceira" } });
    await click(screen.getByRole("button", { name: /Acrescentar/ }));
    expect(screen.getByText("Coceira — Cabeça")).toBeTruthy();

    // Escala 0 (nada) a 5 (muito forte), numa linha só
    const scale = screen.getByRole("group", { name: "Força: Tontura — Costas" });
    expect(
      within(scale)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["0", "1", "2", "3", "4", "5"]);
    await click(within(scale).getByRole("button", { name: "1 de 5: Tontura — Costas" }));
    await click(screen.getByRole("button", { name: "4 de 5: Dor de cabeça — Cabeça" }));
    await click(screen.getByRole("button", { name: /Aconteceu algo\?/ }));
    await click(screen.getByRole("button", { name: "Fiz esforço" }));
    await click(screen.getByRole("button", { name: /Quando\?/ }));
    await click(screen.getByRole("button", { name: "Há 30 min" }));

    await click(screen.getByRole("button", { name: /Salvar 3 sintomas/ }));
    await waitFor(() => expect(db["symptom_logs"]).toHaveLength(6));
    const rows = db["symptom_logs"]!;
    expect(new Set(rows.map((r) => r["entry_id"])).size).toBe(1);
    expect(rows.every((r) => (r["factors"] as string[])[0] === "Fiz esforço")).toBe(true);
    expect(
      rows.find((r) => r["symptom"] === "Tontura" && r["body_region"] === "Costas")!["intensity"],
    ).toBe(2); // tela 1 → banco 2
    expect(
      rows.find((r) => r["symptom"] === "Dor de cabeça" && r["body_region"] === "Cabeça")![
        "intensity"
      ],
    ).toBe(8); // tela 4 → banco 8
    expect(rows.find((r) => r["symptom"] === "Coceira")).toBeTruthy();
    const ago = Date.now() - new Date(String(rows[0]!["logged_at"])).getTime();
    expect(Math.round(ago / 60000)).toBe(30);
    await screen.findByText(/Anotado!/);
  }, 30000);
});

describe("Como estou — Histórico, Relatório e Medições", () => {
  it("cartões por dia, editar sem duplicar, relatório com filtros e medições iguais", async () => {
    const at = new Date(Date.now() - 60000).toISOString();
    db["symptom_logs"] = [
      {
        id: "a",
        owner_id: "u1",
        entry_id: "E",
        symptom: "Dor de cabeça",
        body_region: "Cabeça",
        intensity: 6,
        factors: ["Dormi mal"],
        note: "depois do almoço",
        logged_at: at,
      },
      {
        id: "b",
        owner_id: "u1",
        entry_id: "E",
        symptom: "Tontura",
        body_region: "Cabeça",
        intensity: 3,
        factors: ["Dormi mal"],
        note: "depois do almoço",
        logged_at: at,
      },
    ];
    await open("/como-estou?v=historico");
    await screen.findByLabelText("Registros do mais novo ao mais antigo", {}, { timeout: 5000 });
    // Sem calendário e sem o botão de registrar no fim (só a aba "Registrar sintomas" lá em cima).
    expect(screen.queryByRole("grid")).toBeNull();
    expect(screen.getAllByRole("link", { name: "Registrar sintomas" })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Evolução", current: "page" })).toBeTruthy();
    // Período no topo: 7, 15, 30, 60 e 90 dias.
    expect(
      within(screen.getByRole("group", { name: "Período" }))
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label")),
    ).toEqual(["7 dias", "15 dias", "30 dias", "60 dias", "90 dias"]);
    expect(inSummary("Tontura")).toBeTruthy();
    expect(screen.getByText("3/5, moderada")).toBeTruthy();
    // Filtro: grupo → itens (abre ao escolher o grupo).
    await click(
      within(screen.getByRole("group", { name: "O que mostrar" })).getByRole("button", {
        name: "Se sentindo",
      }),
    );
    await click(screen.getByRole("button", { name: /Quais sintomas\?/ }));
    await click(
      within(screen.getByRole("group", { name: "Quais sintomas" })).getByRole("button", {
        name: /Tontura/,
      }),
    );
    expect(inSummary("Dor de cabeça")).toBeNull();
    await click(screen.getByRole("button", { name: /Quais sintomas\?/ }));
    expect(screen.queryByRole("group", { name: "Quais sintomas" })).toBeNull();
    await click(
      within(screen.getByRole("group", { name: "O que mostrar" })).getByRole("button", {
        name: "Tudo",
      }),
    );
    // A linha abre e mostra o registro com Editar e Apagar.
    await click(screen.getByRole("button", { name: /Dor de cabeça, Tontura/ }));
    expect(screen.getByText("Observação: depois do almoço")).toBeTruthy();
    expect(screen.getByText("Junto com: Dormi mal")).toBeTruthy();

    await click(screen.getByRole("button", { name: /Editar/ }));
    await screen.findByText("Corrigir o registro");
    await click(screen.getByRole("button", { name: "2 de 5: Tontura — Cabeça" }));
    await click(screen.getByRole("button", { name: /Salvar correção/ }));
    await screen.findByText(/Registro corrigido/);
    expect(db["symptom_logs"]).toHaveLength(2);
    expect(db["symptom_logs"]!.find((r) => r["id"] === "b")!["intensity"]).toBe(4);

    // Registro antigo gravado com 0 aparece como 0 (sem dor).
    cleanup();
    db["symptom_logs"]!.push({
      id: "old",
      owner_id: "u1",
      symptom: "Cansaço",
      body_region: null,
      intensity: 0,
      factors: [],
      logged_at: new Date(Date.now() - 120000).toISOString(),
    });
    await open("/como-estou?v=historico");
    await screen.findByText("0/5, sem dor", {}, { timeout: 5000 });
    cleanup();

    // Link antigo do relatório leva à área Relatórios, seção Como estou.
    await open("/como-estou?v=relatorio");
    await screen.findByText("Mapa do corpo", {}, { timeout: 5000 });
    expect(screen.getByText("Frequência de cada sintoma")).toBeTruthy();
    expect(screen.getByText("Regiões mais afetadas")).toBeTruthy();
    // "Filtrar por": só Situação ligada → só a caixa e os gráficos de situação.
    expect(screen.queryByRole("button", { name: /^Intensidade(?! m)/ })).toBeNull();
    const by = screen.getByRole("group", { name: "Filtrar por" });
    await click(within(by).getByRole("button", { name: /Situação/ }));
    expect(screen.getByRole("button", { name: /^Situação/ })).toBeTruthy();
    expect(screen.queryByText("Mapa do corpo")).toBeNull();
    expect(screen.queryByText("Regiões mais afetadas")).toBeNull();
    expect(screen.queryByText("Frequência de cada sintoma")).toBeNull();
    expect(screen.getByText("Situações que apareceram junto (registros)")).toBeTruthy();
    // Tirar o filtro volta a mostrar tudo.
    await click(within(by).getByRole("button", { name: /Situação/ }));
    expect(screen.getByText("Mapa do corpo")).toBeTruthy();
    await click(within(by).getByRole("button", { name: /Intensidade/ }));
    await click(screen.getByRole("button", { name: /^Intensidade(?! m)/ }));
    expect(screen.getByRole("group", { name: "Intensidade" })).toBeTruthy();
    cleanup();

    await open("/como-estou?v=medir");
    await screen.findByText("O que você mediu?", {}, { timeout: 5000 });
  }, 40000);
});

describe("Perfil → Meus registros", () => {
  it("marca só os repetidos e apaga de uma vez, com confirmação", async () => {
    const at = new Date(Date.now() - 60000).toISOString();
    const r = (id: string, created: string) => ({
      id,
      owner_id: "u1",
      symptom: "Tontura",
      body_region: null,
      intensity: 6,
      factors: [],
      logged_at: at,
      created_at: created,
    });
    db["symptom_logs"] = [r("s1", "1"), r("s2", "2"), r("s3", "3")];
    await open("/configuracoes?aba=registros");
    await screen.findByText(/3 registro\(s\) · 0 marcado/, {}, { timeout: 5000 });
    await click(screen.getByRole("button", { name: /Só os repetidos \(2\)/ }));
    expect(screen.getByText(/3 registro\(s\) · 2 marcado/)).toBeTruthy();
    await click(screen.getByRole("button", { name: /Apagar 2 marcado/ }));
    expect(screen.getByText(/Não dá para desfazer/)).toBeTruthy();
    await click(screen.getByRole("button", { name: /Sim, apagar 2/ }));
    await screen.findByText(/2 registro\(s\) apagado/, {}, { timeout: 5000 });
    expect(db["symptom_logs"]!.map((x) => x["id"])).toEqual(["s1"]);

    // Vários tipos juntos: Como estou + Medições, marcar todos e apagar de uma vez.
    db["vital_signs"] = [
      {
        id: "v1",
        owner_id: "u1",
        tipo: "peso",
        valor: 70,
        unidade: "kg",
        medido_em: at,
        origem: "manual",
      },
    ];
    await click(screen.getByRole("button", { name: /^Medições/ }));
    await screen.findByText(/2 registro\(s\) · 0 marcado/, {}, { timeout: 5000 });
    expect(screen.getByText(/Peso 70 kg/)).toBeTruthy();
    await click(screen.getByRole("button", { name: /Marcar todos \(2\)/ }));
    await click(screen.getByRole("button", { name: /Apagar 2 marcado/ }));
    expect(screen.getByText(/de Como estou, Medições\?/)).toBeTruthy();
    await click(screen.getByRole("button", { name: /Sim, apagar 2/ }));
    await screen.findByText(/2 registro\(s\) apagado/, {}, { timeout: 5000 });
    expect(db["symptom_logs"]).toHaveLength(0);
    expect(db["vital_signs"]).toHaveLength(0);
  }, 30000);
});

describe("Perfil", () => {
  it("matriz: cada toque salva; cadastro único da titular", async () => {
    db["profiles"] = [{ id: "u1", full_name: "Maria Silva", consent_at: "2026-01-01T00:00:00Z" }];
    db["people"] = [{ id: "j1", owner_id: "u1", name: "João", position: 1 }];
    await open("/configuracoes");
    const abre = await screen.findByRole(
      "button",
      { name: /O que cada pessoa vê/ },
      { timeout: 5000 },
    );
    expect(screen.queryByRole("button", { name: "Vacinas: João" })).toBeNull();
    await click(abre);
    const cell = await screen.findByRole("button", { name: "Vacinas: João" }, { timeout: 5000 });
    expect(cell.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Vacinas: Maria Silva" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Exames/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Rede de Apoio" })).toBeTruthy();
    await click(screen.getByRole("button", { name: "Abrir o cadastro de Maria Silva" }));
    const nome = (await screen.findByLabelText("Nome")) as HTMLInputElement;
    expect(nome.value).toBe("Maria Silva");
    fireEvent.change(nome, { target: { value: "Maria Souza" } });
    fireEvent.change(screen.getByLabelText("Altura (m)"), { target: { value: "9" } });
    await click(screen.getByRole("button", { name: "Salvar" }));
    await screen.findByText(/Escreva a altura/);
    fireEvent.change(screen.getByLabelText("Altura (m)"), { target: { value: "1,60" } });
    await click(screen.getByRole("button", { name: "A+" }));
    await click(screen.getByRole("button", { name: "Salvar" }));
    await screen.findByText(/Pronto, salvo!/, {}, { timeout: 5000 });
    expect(db["health_profiles"]?.at(-1)).toMatchObject({
      blood_type: "A",
      rh: "+",
      height_cm: 160,
    });
  }, 30000);
});

describe("Várias pessoas na conta", () => {
  it("cadastra um filho e cada um vê só os seus registros", async () => {
    localStorage.clear();
    db["people"] = [];
    await open("/configuracoes?aba=pessoas");
    await click(await screen.findByRole("button", { name: /Cadastrar pessoa/ }, { timeout: 5000 }));
    fireEvent.change(await screen.findByLabelText("Nome"), { target: { value: "João" } });
    await click(screen.getByRole("button", { name: "Filho" }));
    await click(screen.getByRole("button", { name: /Salvar/ }));
    await screen.findByText(/Cadastro de João feito/, {}, { timeout: 5000 });
    const joao = db["people"]![0]!;
    expect(joao).toMatchObject({ name: "João", relation: "Filho", owner_id: "u1" });
    cleanup();

    const at = new Date(Date.now() - 60000).toISOString();
    db["symptom_logs"] = [
      { id: "m", owner_id: "u1", symptom: "Tontura", intensity: 4, factors: [], logged_at: at },
      {
        id: "j",
        owner_id: "u1",
        person_id: joao["id"],
        symptom: "Febre",
        intensity: 6,
        factors: [],
        logged_at: at,
      },
    ];
    localStorage.setItem("cuidar-pessoas-on", "1");
    localStorage.setItem("cuidar-pessoa", String(joao["id"]));
    await open("/como-estou?v=historico");
    await waitFor(() => expect(inSummary("Febre")).toBeTruthy(), { timeout: 5000 });
    expect(inSummary("Tontura")).toBeNull();
    expect(screen.getByText(/Cuidando de: João/)).toBeTruthy();
    cleanup();

    localStorage.removeItem("cuidar-pessoa");
    await open("/como-estou?v=historico");
    await waitFor(() => expect(inSummary("Tontura")).toBeTruthy(), { timeout: 5000 });
    expect(inSummary("Febre")).toBeNull();
    localStorage.clear();
  }, 40000);
});

describe("Perfil em duas abas", () => {
  const linhas = () =>
    [
      "Cuidar junto",
      "Saúde do celular",
      "Rede de Apoio",
      "Avisos no celular",
      "Letras",
      "Aplicativo e conta",
    ].filter((name) => screen.queryByRole("button", { name }));
  it("separa pessoas do celular; link antigo abre na aba certa e fechar não troca de aba", async () => {
    await open("/configuracoes");
    const cel = await screen.findByRole("button", { name: "Celular e conta" }, { timeout: 5000 });
    expect(linhas()).toEqual(["Cuidar junto", "Saúde do celular", "Rede de Apoio"]);
    fireEvent.click(cel);
    await screen.findByRole("button", { name: "Letras" });
    expect(linhas()).toEqual(["Avisos no celular", "Letras", "Aplicativo e conta"]);
    fireEvent.click(screen.getByRole("button", { name: "Letras" }));
    await screen.findByRole("group", { name: "Tamanho das letras e dos ícones" });
    fireEvent.click(screen.getByRole("button", { name: "Letras" }));
    await waitFor(() =>
      expect(screen.queryByRole("group", { name: "Tamanho das letras e dos ícones" })).toBeNull(),
    );
    expect(linhas()).toContain("Letras");
    fireEvent.click(screen.getByRole("button", { name: "Pessoas e cuidado" }));
    await screen.findByRole("button", { name: "Cuidar junto" });
    cleanup();
    await open("/configuracoes?aba=leitura");
    await screen.findByRole(
      "group",
      { name: "Tamanho das letras e dos ícones" },
      { timeout: 5000 },
    );
    expect(linhas()).toHaveLength(3);
  }, 30000);
});

describe("Como estou — histórico dia a dia", () => {
  it("dia no título, uma linha por anotação, a hora uma vez só e do mais recente ao mais antigo", async () => {
    const d = new Date();
    d.setHours(0, 10, 0, 0);
    const early = d.toISOString();
    d.setHours(0, 5, 0, 0);
    const before = d.toISOString();
    db["vital_signs"] = [
      {
        id: "v1",
        owner_id: "u1",
        tipo: "temperatura",
        valor: 37.3,
        valor2: null,
        unidade: "°C",
        medido_em: early,
        origem: "manual",
      },
    ];
    db["symptom_logs"] = [
      {
        id: "s1",
        owner_id: "u1",
        entry_id: null,
        symptom: "Dor de cabeça",
        body_region: null,
        intensity: 3,
        factors: [],
        note: null,
        logged_at: before,
      },
    ];
    await open("/como-estou?v=historico");
    fireEvent.click(
      await screen.findByRole("button", { name: /^Ver dia a dia/ }, { timeout: 5000 }),
    );
    const dia = screen.getByRole("region", { name: /^Hoje, / });
    const linhas = () => within(dia).getAllByRole("listitem");
    expect(linhas()).toHaveLength(2);
    expect(linhas()[0]!.textContent).toMatch(/^0h10Temperatura 37,3 °C/);
    expect(linhas()[1]!.textContent).toMatch(/^0h05Dor de cabeça2\/5, leve/);
    fireEvent.click(within(linhas()[0]!).getByRole("button"));
    fireEvent.click(within(linhas()[1]!).getByRole("button"));
    expect(within(dia).getAllByText("0h10")).toHaveLength(1);
    expect(dia.textContent).not.toMatch(/00:10|Anotado no app|Avaliação do app/);
    expect(within(dia).getAllByRole("button", { name: "Apagar" })).toHaveLength(2);
    await click(within(linhas()[1]!).getByRole("button", { name: "Apagar" }));
    await click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Apagar" }));
    await waitFor(() => expect(db["symptom_logs"]).toHaveLength(0));
  }, 30000);
});
