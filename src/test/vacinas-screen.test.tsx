// Teste de tela das Vacinas com um banco de mentira em memória: na Caderneta dá para dizer
// "Já tomou", "Marcar dia" e "Não tomou" sem trocar de aba, e tocar de novo desmarca.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

const iso = (n = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  const p = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const br = (d: string) => d.split("-").reverse().join("/");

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
  window.scrollTo = () => {};
  // 4 anos e 2 meses.
  const b = new Date();
  b.setMonth(b.getMonth() - 50, 1);
  db["profiles"] = [
    {
      id: "u1",
      full_name: "Lia Silva",
      consent_at: "2026-01-01T00:00:00Z",
      birth_date: `${b.getFullYear()}-${String(b.getMonth() + 1).padStart(2, "0")}-01`,
    },
  ];
  db["vaccines"] = [];
});
afterEach(cleanup);

const botao = (name: string | RegExp) => screen.getByRole("button", { name });
const tocar = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(botao(name));
  });
};

describe("Vacinas — Caderneta em matriz", () => {
  const cel = (name: string) => screen.getByRole("button", { name });
  const DTP2 = "DTP, 2º reforço: sugerida agora";
  const FA2 = "Febre amarela, Reforço: sugerida agora";
  const abrir = async () => {
    await open("/vacinas?v=caderneta");
    await screen.findByText("Lia, 4 anos", {}, { timeout: 5000 });
  };
  /** Segura pelo tempo pedido (o relógio de verdade levaria 2 segundos). */
  const segurar = async (el: HTMLElement, ms: number) => {
    fireEvent.pointerDown(el, { clientX: 5, clientY: 5 });
    await act(() => new Promise<void>((r) => setTimeout(r, ms)));
    await act(async () => {
      fireEvent.pointerUp(el);
      fireEvent.click(el);
    });
  };

  it("escolhe duas e registra juntas, com dia, local e valor de cada uma", async () => {
    await abrir();
    await tocar(DTP2);
    await tocar(FA2);
    // Tocar de novo desmarca.
    await tocar(FA2);
    expect(screen.getByText("1 escolhida")).toBeTruthy();
    await tocar(FA2);
    await tocar("Já tomou");
    expect(screen.getByText("2 vacinas")).toBeTruthy();
    await tocar("Ontem");
    fireEvent.change(screen.getByLabelText("Local (se quiser)"), { target: { value: "Posto" } });
    await tocar(/^DTP · 2º reforço/);
    fireEvent.change(screen.getByLabelText("Valor pago: DTP"), { target: { value: "180,00" } });
    fireEvent.change(screen.getByLabelText("Local desta"), { target: { value: "Clínica Sol" } });
    await tocar("Salvar as 2");
    await waitFor(() => expect(db["vaccines"]).toHaveLength(2));
    const de = (c: string) => db["vaccines"]!.find((x) => x["code"] === c);
    expect(de("dtp-r2")).toMatchObject({
      status: "tomou",
      taken_on: iso(-1),
      place: "Clínica Sol",
      paid: true,
      price: 180,
    });
    expect(de("fa-2")).toMatchObject({
      taken_on: iso(-1),
      place: "Posto",
      paid: null,
      price: null,
    });
    await waitFor(() => expect(cel("DTP, 2º reforço: tomou")).toBeTruthy());
    // Já tomou: um toque desmarca; Desfazer traz de volta igual.
    await tocar("DTP, 2º reforço: tomou");
    expect(screen.queryByLabelText("Valor pago: DTP")).toBeNull();
    await waitFor(() => expect(db["vaccines"]).toHaveLength(1));
    await screen.findByText("Desmarcada: DTP, 2º reforço.");
    // Toque duplo sem querer não escolhe a vacina.
    await tocar(DTP2);
    expect(screen.queryByText("1 escolhida")).toBeNull();
    await tocar("Desfazer");
    await waitFor(() =>
      expect(de("dtp-r2")).toMatchObject({
        status: "tomou",
        taken_on: iso(-1),
        place: "Clínica Sol",
        price: 180,
      }),
    );
    // Segurar 2 segundos abre o detalhe, com o que foi anotado, sem desmarcar.
    await waitFor(() => expect(cel("DTP, 2º reforço: tomou")).toBeTruthy());
    await segurar(cel("DTP, 2º reforço: tomou"), 2100);
    expect((screen.getByLabelText("Valor pago: DTP") as HTMLInputElement).value).toBe("180,00");
    expect(db["vaccines"]).toHaveLength(2);
    await tocar("Apagar");
    await tocar("Apagar");
    await waitFor(() => expect(db["vaccines"]).toHaveLength(1));
  }, 30000);

  it("segurar 2 segundos abre o detalhe; soltar antes só escolhe", async () => {
    await abrir();
    await segurar(cel(DTP2), 300);
    expect(screen.getByText("1 escolhida")).toBeTruthy();
    await tocar(/Limpar/);
    await segurar(cel(DTP2), 2100);
    expect(screen.queryByText("1 escolhida")).toBeNull();
    expect(screen.getByRole("heading", { name: "DTP · 2º reforço" })).toBeTruthy();
    await tocar("Vai tomar");
    await tocar("Salvar");
    expect(screen.getByText("DTP: escolha o dia.")).toBeTruthy();
    await tocar("Amanhã");
    await tocar("Salvar");
    await waitFor(() =>
      expect(db["vaccines"]![0]).toMatchObject({
        code: "dtp-r2",
        status: "marcada",
        due_on: iso(1),
        taken_on: null,
      }),
    );
    await screen.findByText(`Marcado: DTP para ${br(iso(1))}. Está na Agenda vacina.`);
  }, 30000);

  it("não tomou pelo detalhe; a sugestão escolhe todas; gripe pede o dia", async () => {
    await abrir();
    await tocar("Febre amarela: para que serve");
    await tocar(/^Reforço ?Da idade/);
    await tocar("Não tomou");
    await waitFor(() => expect(db["vaccines"]![0]).toMatchObject({ code: "fa-2", status: "nao" }));
    await screen.findByText("Anotado: não tomou Febre amarela.");
    await tocar(/^Escolher estas/);
    await tocar("Já tomou");
    await tocar(/^Salvar as/);
    expect(screen.getByText(/^Gripe: diga o dia/)).toBeTruthy();
    expect(db["vaccines"]).toHaveLength(1);
    await tocar("Hoje");
    await tocar(/^Salvar as/);
    await waitFor(() => expect(db["vaccines"]!.length).toBeGreaterThan(3));
    expect(db["vaccines"]!.every((x) => x["status"] === "tomou")).toBe(true);
    expect(db["vaccines"]!.some((x) => x["code"] === `gripe@${iso()}`)).toBe(true);
  }, 30000);

  it("filtro por idade: várias de uma vez, e registra a página inteira", async () => {
    await abrir();
    // Outra vacina vem logo depois da sugestão.
    const sug = screen.getByRole("region", { name: "Sugestão" });
    const outra = botao(/^Outra vacina/);
    const filtro = botao(/^Filtrar por idade/);
    expect(sug.compareDocumentPosition(outra) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(outra.compareDocumentPosition(filtro) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(filtro);
    await tocar("4 meses");
    const linhas = () => screen.getAllByRole("button", { name: /: para que serve$/ }).length;
    expect(linhas()).toBe(4);
    await tocar("Ao nascer");
    expect(linhas()).toBe(6);
    await tocar("Ao nascer");
    await tocar("Escolher as 4 da tabela");
    await tocar("Já tomou");
    await tocar("Salvar as 4");
    await waitFor(() => expect(db["vaccines"]).toHaveLength(4));
    expect(db["vaccines"]!.map((x) => x["code"]).sort()).toEqual([
      "penta-2",
      "pneumo-2",
      "rota-2",
      "vip-2",
    ]);
    expect(await screen.findByRole("button", { name: /^Filtrar por idade/ })).toBeTruthy();
  }, 30000);
});

describe("Vacinas — pública ou privada", () => {
  it("troca a caderneta, guarda a escolha e registra a dose da clínica", async () => {
    localStorage.removeItem("cuidar:vac-cal");
    await open("/vacinas?v=caderneta");
    const priv = await screen.findByRole("button", { name: /^Privada/ }, { timeout: 5000 });
    expect(screen.getByRole("button", { name: /^Pública/ }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(screen.queryByRole("button", { name: /^Meningocócica B/ })).toBeNull();
    fireEvent.click(priv);
    fireEvent.click(
      (await screen.findAllByRole("button", { name: /^Meningocócica B/ }))[0] as HTMLElement,
    );
    expect(screen.getByRole("link", { name: "Calendário da SBIm" })).toBeTruthy();
    cleanup();
    await open("/vacinas?v=caderneta");
    await waitFor(
      () =>
        expect(screen.getByRole("button", { name: /^Privada/ }).getAttribute("aria-pressed")).toBe(
          "true",
        ),
      { timeout: 5000 },
    );
    localStorage.removeItem("cuidar:vac-cal");
  }, 30000);
});

describe("Vacinas — Agenda", () => {
  const marcada = (id: string, code: string, name: string, dias: number) => ({
    id,
    owner_id: "u1",
    code,
    name,
    dose: null,
    status: "marcada",
    taken_on: null,
    due_on: iso(dias),
    due_time: null,
    place: "Posto",
    paid: null,
    price: null,
  });

  it("agenda com dia e local; o dia que não passou fica na lista", async () => {
    await open("/vacinas");
    fireEvent.click(
      await screen.findByRole("button", { name: /Agendar vacina/ }, { timeout: 5000 }),
    );
    await tocar(/^Todas as outras/);
    fireEvent.change(screen.getByLabelText("Não achou? Escreva o nome"), {
      target: { value: "Raiva" },
    });
    await tocar("Amanhã");
    fireEvent.change(screen.getByLabelText("Local (se quiser)"), { target: { value: "Clínica" } });
    await tocar("Marcar");
    await waitFor(() =>
      expect(db["vaccines"]![0]).toMatchObject({
        name: "Raiva",
        status: "marcada",
        due_on: iso(1),
        place: "Clínica",
      }),
    );
    await screen.findByText("1 dia marcado");
    expect(screen.queryByText("Não respondidas")).toBeNull();
  }, 30000);

  it("passou o dia: Não respondidas; respondeu, sai da Agenda e vai para o Histórico", async () => {
    db["vaccines"] = [
      marcada("a", "dtp-r2", "DTP", -3),
      marcada("b", "gripe@marcada", "Gripe", -1),
      marcada("c", "hpv", "HPV", 5),
      { ...marcada("d", "gripe@nao", "Gripe", -200), status: "nao" },
    ];
    await open("/vacinas");
    await screen.findByText("Não respondidas", {}, { timeout: 5000 });
    expect(screen.getByText("1 dia marcado")).toBeTruthy();
    // A mais antiga já vem aberta.
    await tocar(/^Já tomou$/);
    await tocar(/Salvar como tomada/);
    await waitFor(() =>
      expect(db["vaccines"]!.find((x) => x["id"] === "a")).toMatchObject({
        status: "tomou",
        taken_on: iso(-3),
      }),
    );
    await waitFor(() => expect(screen.queryByText("DTP")).toBeNull());
    if (!screen.queryByRole("button", { name: /^Não tomou$/ })) await tocar(/Gripe/);
    await tocar(/^Não tomou$/);
    // "Não tomou" da gripe é um só: o velho sai.
    await waitFor(() => expect(db["vaccines"]).toHaveLength(3));
    expect(db["vaccines"]!.find((x) => x["id"] === "b")).toMatchObject({
      code: "gripe@nao",
      status: "nao",
      due_on: iso(-1),
    });
    await waitFor(() => expect(screen.queryByText("Não respondidas")).toBeNull());
    cleanup();

    await open("/vacinas?v=historico");
    await screen.findByText("1 dose tomada", {}, { timeout: 5000 });
    await tocar(/^Não tomou/);
    expect(screen.getByText(`Estava marcada para ${br(iso(-1))}`)).toBeTruthy();
  }, 30000);
});
