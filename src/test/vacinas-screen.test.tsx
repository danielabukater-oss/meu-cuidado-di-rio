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
const DTP = "DTP, 2º reforço";

describe("Vacinas — Registro 1 a 1", () => {
  it("a idade de agora vem aberta: já tomou, que dia foi, e tocar de novo desmarca", async () => {
    await open("/vacinas?v=um");
    await screen.findByText("Lia, 4 anos", {}, { timeout: 5000 });
    expect(botao(/^4 anos/).getAttribute("aria-expanded")).toBe("true");
    await tocar(`Já tomou: ${DTP}`);
    await waitFor(() => expect(db["vaccines"]).toHaveLength(1));
    expect(db["vaccines"]![0]).toMatchObject({ code: "dtp-r2", status: "tomou", taken_on: null });
    await screen.findByText("Que dia foi? (se souber)");
    await tocar("Hoje");
    await waitFor(() => expect(db["vaccines"]![0]!["taken_on"]).toBe(iso()));
    await waitFor(() =>
      expect(botao(`Já tomou: ${DTP}`).getAttribute("aria-pressed")).toBe("true"),
    );
    await tocar(`Já tomou: ${DTP}`);
    await waitFor(() => expect(db["vaccines"]).toHaveLength(0));
  }, 30000);

  it("marcar dia no próprio cartão; no dia, a vacina sobe perguntando se tomou", async () => {
    await open("/vacinas?v=um");
    await screen.findByText("Lia, 4 anos", {}, { timeout: 5000 });
    await tocar(`Marcar dia: ${DTP}`);
    await tocar("Marcar");
    expect(screen.getByText("Escolha o dia.")).toBeTruthy();
    await tocar("Amanhã");
    await tocar("Marcar");
    await waitFor(() => expect(db["vaccines"]).toHaveLength(1));
    expect(db["vaccines"]![0]).toMatchObject({
      code: "dtp-r2",
      status: "marcada",
      due_on: iso(1),
      taken_on: null,
    });
    await screen.findByText(`DTP marcada para ${br(iso(1))}.`);
    expect(botao(/^Marcadas/)).toBeTruthy();
    cleanup();

    db["vaccines"]![0]!["due_on"] = iso();
    await open("/vacinas?v=um");
    await screen.findByText("Tomou?", {}, { timeout: 5000 });
    await tocar(/^Já tomou$/);
    await tocar(/Salvar como tomada/);
    await waitFor(() =>
      expect(db["vaccines"]![0]).toMatchObject({ status: "tomou", taken_on: iso() }),
    );
    expect(db["vaccines"]).toHaveLength(1);
  }, 30000);

  it("não tomou fica marcado e desmarca; outra vacina com dia passado entra como tomada", async () => {
    await open("/vacinas?v=um");
    await screen.findByText("Lia, 4 anos", {}, { timeout: 5000 });
    await tocar(`Não tomou: ${DTP}`);
    await waitFor(() => expect(db["vaccines"]![0]).toMatchObject({ status: "nao" }));
    await tocar(`Não tomou: ${DTP}`);
    await waitFor(() => expect(db["vaccines"]).toHaveLength(0));

    await tocar(/^Outra vacina/);
    await tocar(/^Todas as outras/);
    fireEvent.change(screen.getByLabelText("Não achou? Escreva o nome"), {
      target: { value: "Raiva" },
    });
    await tocar("Ontem");
    await tocar(/Salvar como tomada/);
    await waitFor(() => expect(db["vaccines"]).toHaveLength(1));
    expect(db["vaccines"]![0]).toMatchObject({
      name: "Raiva",
      status: "tomou",
      taken_on: iso(-1),
    });
    await screen.findByText("Lia, 4 anos");
  }, 30000);

  it("gripe já tomada: valor e lugar entram pela Caderneta, e dá para apagar", async () => {
    db["vaccines"] = [
      {
        id: "g1",
        owner_id: "u1",
        code: `gripe@${iso(-30)}`,
        name: "Gripe",
        dose: null,
        status: "tomou",
        taken_on: iso(-30),
        due_on: null,
        due_time: null,
        place: null,
        paid: null,
        price: null,
      },
    ];
    await open("/vacinas?v=um");
    await screen.findByText("Lia, 4 anos", {}, { timeout: 5000 });
    await tocar(/^Próximas/);
    const linha = `Dia, valor e lugar de Gripe de ${br(iso(-30))}`;
    await tocar(linha);
    await tocar("Sim");
    fireEvent.change(screen.getByLabelText("Quanto pagou?"), { target: { value: "120,00" } });
    fireEvent.change(screen.getByLabelText("Onde tomou"), { target: { value: "Clínica Sol" } });
    await tocar("Salvar");
    await waitFor(() =>
      expect(db["vaccines"]![0]).toMatchObject({ paid: true, price: 120, place: "Clínica Sol" }),
    );
    await screen.findByText(/R\$\s?120,00 · Clínica Sol/);
    await tocar(linha);
    await tocar("Apagar");
    await tocar("Apagar");
    await waitFor(() => expect(db["vaccines"]).toHaveLength(0));
  }, 30000);
});

describe("Vacinas — Caderneta em matriz", () => {
  const cel = (name: string) => screen.getByRole("button", { name });
  const DTP2 = "DTP, 2º reforço: sugerida agora";
  const FA2 = "Febre amarela, Reforço: sugerida agora";
  const abrir = async () => {
    await open("/vacinas");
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
    // Já tomou: um toque abre o detalhe, com o que foi anotado, e dá para apagar.
    await tocar("DTP, 2º reforço: tomou");
    expect((screen.getByLabelText("Valor pago: DTP") as HTMLInputElement).value).toBe("180,00");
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
    await screen.findByText(`Marcado: DTP para ${br(iso(1))}.`);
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
});
