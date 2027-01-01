// Teste de tela dos Remédios com um banco de mentira em memória:
// Tomei / Não tomei grava uma linha só, corrige sem duplicar, mexe no estoque uma vez,
// e as quatro abas abrem sem erro.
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
  localStorage.clear();
  db["profiles"] = [{ id: "u1", full_name: "Maria Silva", consent_at: "2026-01-01T00:00:00Z" }];
  db["medications"] = [
    {
      id: "m1",
      owner_id: "u1",
      name: "Losartana",
      dosage: "50 mg",
      pills: 1,
      purpose: "pressão",
      photo_url: null,
      times: ["00:00", "23:59"],
      frequency: { type: "daily" },
      start_date: "2026-01-01",
      end_date: null,
      stock: 30,
      doctor: null,
      active: true,
      is_example: false,
    },
  ];
  db["dose_logs"] = [];
});
afterEach(cleanup);

describe("Remédios — Agenda", () => {
  it("Tomei grava uma linha, some do Registro, vai para o Histórico e dá para desfazer", async () => {
    await open("/remedios");
    await screen.findAllByRole("group", { name: "Responder Losartana" }, { timeout: 5000 });
    const hojeGroups = within(screen.getByRole("region", { name: "Hoje" })).getAllByRole("group", {
      name: "Responder Losartana",
    });
    const hojeAntes = hojeGroups.length;
    const first = hojeGroups[0]!;
    const tomei = within(first).getByRole("button", { name: /Tomei/ });
    await act(async () => {
      fireEvent.click(tomei);
      fireEvent.click(tomei); // toque duplo
    });
    await waitFor(() => expect(db["dose_logs"]).toHaveLength(1));
    expect(db["dose_logs"]![0]).toMatchObject({
      medication_id: "m1",
      scheduled_for: `${today}T00:00`,
      status: "taken",
      owner_id: "u1",
    });
    await waitFor(() => expect(db["medications"]![0]!["stock"]).toBe(29));
    await screen.findByText(/Anotado que você tomou/);

    // Respondida e já passou da hora: some do Registro (a das 23h59 continua).
    const hoje = () => within(screen.getByRole("region", { name: "Hoje" }));
    await waitFor(() => expect(hoje().queryByRole("region", { name: /00h00/ })).toBeNull());
    expect(hoje().getByRole("region", { name: /23h59/ })).toBeTruthy();
    expect(hoje().getByRole("link", { name: "Ver no Histórico" })).toBeTruthy();
    // Tocou errado: desfaz ali mesmo, e o comprimido volta.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    });
    await waitFor(() => expect(db["dose_logs"]).toHaveLength(0));
    await waitFor(() => expect(hoje().getByRole("region", { name: /00h00/ })).toBeTruthy());
    await waitFor(() => expect(db["medications"]![0]!["stock"]).toBe(30));
    // De novo, e no Histórico ela aparece e pode ser corrigida.
    await act(async () => {
      fireEvent.click(hoje().getAllByRole("button", { name: /^Tomei$/ })[0]!);
    });
    await waitFor(() => expect(db["dose_logs"]).toHaveLength(1));
    cleanup();
    await open("/remedios?v=historico");
    await screen.findByText(/Tomou 1 de \d+ \(/, {}, { timeout: 5000 });
    fireEvent.click(screen.getByRole("button", { name: /Ver dia a dia/ }));
    fireEvent.click(screen.getAllByRole("button", { name: /Losartana ?Tomou/ })[0]!);
    await act(async () => {
      fireEvent.click(
        within(screen.getByRole("group", { name: "Responder Losartana" })).getByRole("button", {
          name: /^Não tomei$/,
        }),
      );
    });
    await waitFor(() => expect(db["dose_logs"]![0]!["status"]).toBe("skipped"));
    expect(db["dose_logs"]).toHaveLength(1);
  }, 30000);

  it("mostra dose de ontem sem resposta e aceita resposta tardia", async () => {
    await open("/remedios?v=agenda");
    await screen.findByText("Ficaram sem resposta", {}, { timeout: 5000 });
    const area = () => within(screen.getByRole("region", { name: "Ficaram sem resposta" }));
    const linhas = () => area().getAllByRole("button", { name: /^Editar: Losartana/ });
    const antes = linhas().length;
    expect(antes).toBeGreaterThan(2);
    fireEvent.click(linhas()[0]!);
    await act(async () => {
      fireEvent.click(
        within(area().getByRole("group", { name: "Responder Losartana" })).getByRole("button", {
          name: /^Tomei/,
        }),
      );
    });
    await waitFor(() => expect(db["dose_logs"]).toHaveLength(1));
    expect(String(db["dose_logs"]![0]!["scheduled_for"]) < `${today}T00:00`).toBe(true);
    await screen.findByText(/Anotado que você tomou \(resposta tardia\)/);
    await waitFor(() => expect(linhas()).toHaveLength(antes - 1));
    // "Não lembro" tira da lista sem responder.
    fireEvent.click(linhas()[0]!);
    fireEvent.click(area().getAllByRole("button", { name: "Não lembro" }).at(-1)!);
    await waitFor(() => expect(linhas()).toHaveLength(antes - 2));
    expect(db["dose_logs"]).toHaveLength(1);
    // Excluir: some só aquela dose; o remédio e as outras continuam.
    fireEvent.click(linhas()[0]!);
    fireEvent.click(area().getByRole("button", { name: /^Excluir/ }));
    await act(async () => {
      fireEvent.click(area().getByRole("button", { name: /^Sim/ }));
    });
    await waitFor(() => expect(linhas()).toHaveLength(antes - 3));
    const f = db["medications"]![0]!["frequency"] as { type: string; fora: string[] };
    expect(f.type).toBe("daily");
    expect(f.fora).toHaveLength(1);
    expect(db["dose_logs"]).toHaveLength(1);
  }, 30000);
});

describe("Remédios — outras abas", () => {
  it("Remédios mostra o sino; Histórico abre com filtros; link antigo abre Compartilhar", async () => {
    db["dose_logs"] = [
      {
        id: "d1",
        owner_id: "u1",
        medication_id: "m1",
        scheduled_for: `${today}T00:00`,
        status: "taken",
        recorded_at: new Date().toISOString(),
      },
    ];
    await open("/remedios?v=lista");
    // Agrupado: a seção vem fechada; tocar nela mostra os remédios.
    const secao = await screen.findByRole(
      "button",
      { name: /^Uso contínuo.*Losartana/ },
      { timeout: 5000 },
    );
    expect(secao.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(secao);
    // Tocar no remédio abre os detalhes e os botões.
    fireEvent.click(
      await screen.findByRole("button", { name: /Losartana.*Ver detalhes/ }, { timeout: 5000 }),
    );
    await screen.findByRole("button", { name: /Alarme de Losartana: ligado/ });
    expect(screen.queryByRole("group", { name: "Responder Losartana" })).toBeNull();
    cleanup();

    await open("/remedios?v=historico");
    await screen.findByText(/Tomou 1 de \d+ \(/, {}, { timeout: 5000 });
    fireEvent.click(screen.getByRole("button", { name: /Ver dia a dia/ }));
    // Filtros à vista e independentes.
    for (const l of ["Período", "Quais remédios", "O que mostrar"])
      expect(screen.getByRole("group", { name: l })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Ao longo do tempo" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /Losartana ?Tomou/ }).length).toBeGreaterThan(0);
    cleanup();

    await open("/remedios?v=relatorio");
    await screen.findByRole("button", { name: /Gerar PDF/ }, { timeout: 5000 });
    expect(screen.getByRole("button", { name: /Compartilhar pelo WhatsApp/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Excel/ })).toBeNull();
  }, 30000);
});

describe("Remédios — Histórico: dia a dia", () => {
  it("o dia é título; cada dose mostra a hora e se tomou, e abre sem fechar as outras", async () => {
    db["dose_logs"] = [
      {
        id: "d1",
        owner_id: "u1",
        medication_id: "m1",
        scheduled_for: `${today}T00:00`,
        status: "taken",
        recorded_at: new Date(`${today}T00:07:00`).toISOString(),
      },
    ];
    await open("/remedios?v=historico");
    await screen.findByText(/Tomou 1 de \d+ \(/, {}, { timeout: 5000 });
    expect(screen.queryByRole("button", { name: "Abrir tudo" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Ver dia a dia/ }));
    const hoje = within(screen.getByRole("region", { name: /^Hoje, \d\d\/\d\d$/ }));
    const ontem = within(screen.getByRole("region", { name: /^Ontem, / }));
    const tomou = hoje.getByRole("button", { name: /^0h07 ?Losartana ?Tomou/ });
    const sem = ontem.getAllByRole("button", { name: /Losartana ?Sem resposta/ });
    expect(sem).toHaveLength(2);
    fireEvent.click(tomou);
    fireEvent.click(sem[0]!);
    expect(tomou.getAttribute("aria-expanded")).toBe("true");
    expect(sem[0]!.getAttribute("aria-expanded")).toBe("true");
    // Tocar de novo fecha só aquela.
    fireEvent.click(tomou);
    expect(tomou.getAttribute("aria-expanded")).toBe("false");
    expect(sem[0]!.getAttribute("aria-expanded")).toBe("true");
  }, 30000);
});

describe("Remédios — Histórico: apagar lançamento", () => {
  it("exclui a dose com confirmação e devolve o estoque", async () => {
    db["dose_logs"] = [
      {
        id: "d1",
        owner_id: "u1",
        medication_id: "m1",
        scheduled_for: `${today}T00:00`,
        status: "taken",
        recorded_at: new Date().toISOString(),
      },
    ];
    db["medications"]![0]!["stock"] = 29;
    await open("/remedios?v=historico");
    await screen.findByText(/Tomou 1 de \d+ \(/, {}, { timeout: 5000 });
    fireEvent.click(screen.getByRole("button", { name: /Ver dia a dia/ }));
    // Tudo fechado: "Excluir" só aparece ao tocar na dose que tem resposta gravada.
    expect(screen.queryByRole("button", { name: /^Excluir$/ })).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: /Losartana ?Tomou/ })[0]!);
    const apagar = screen.getAllByRole("button", { name: /^Excluir$/ });
    expect(apagar).toHaveLength(1);
    await act(async () => {
      fireEvent.click(apagar[0]!);
    });
    const dialog = screen.getByRole("alertdialog", { name: "Confirmar apagar" });
    expect(within(dialog).getByText(/comprimidos voltam para o estoque/)).toBeTruthy();
    // Cancelar não apaga nada.
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: /Não/ }));
    });
    expect(db["dose_logs"]).toHaveLength(1);
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: /^Excluir$/ })[0]!);
    });
    await act(async () => {
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", { name: /^Sim$/ }),
      );
    });
    await waitFor(() => expect(db["dose_logs"]).toHaveLength(0));
    await waitFor(() => expect(db["medications"]![0]!["stock"]).toBe(30));
    // Não volta como "sem resposta": a dose saiu mesmo.
    expect((db["medications"]![0]!["frequency"] as { fora: string[] }).fora).toEqual([
      `${today}T00:00`,
    ]);
  }, 30000);
});

describe("Remédios — só quando precisar", () => {
  it("vem primeiro na Agenda; anota com um toque e corrige a hora pelas listas", async () => {
    db["medications"]!.push({
      ...db["medications"]![0]!,
      id: "m2",
      name: "Dipirona",
      times: [],
      frequency: { type: "as_needed" },
      stock: 10,
    });
    await open("/remedios");
    const nome = await screen.findByRole(
      "button",
      { name: "Dipirona: mudar quando tomou" },
      { timeout: 5000 },
    );
    const hoje = screen.getByRole("region", { name: "Hoje" });
    expect(nome.compareDocumentPosition(hoje) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // O que ficou sem resposta em outros dias vem antes dele.
    const sem = screen.getByRole("region", { name: "Ficaram sem resposta" });
    expect(sem.compareDocumentPosition(nome) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(nome);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Há 1 hora" }));
    });
    await waitFor(() => expect(db["dose_logs"]).toHaveLength(1));
    fireEvent.click(await screen.findByRole("button", { name: /^Mudar: / }));
    const dias = screen.getByRole("combobox", { name: "Dia" }) as HTMLSelectElement;
    const ontem = dias.options[1]!.value;
    fireEvent.change(dias, { target: { value: ontem } });
    fireEvent.change(screen.getByRole("combobox", { name: "Hora" }), { target: { value: "09" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Minutos" }), {
      target: { value: "15" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    });
    await waitFor(() =>
      expect(db["dose_logs"]!.map((l) => l["scheduled_for"])).toEqual([`${ontem}T09:15`]),
    );
    expect(db["medications"]![1]!["stock"]).toBe(9);
  }, 30000);
});

describe("Remédios — tocar de novo desmarca", () => {
  const depois = () => act(() => new Promise<void>((r) => setTimeout(r, 900)));

  it("Tomei e Não tomei: o segundo toque apaga a resposta e acerta o estoque", async () => {
    await open("/remedios");
    await screen.findAllByRole("group", { name: "Responder Losartana" }, { timeout: 5000 });
    // Horário que ainda vai chegar: respondido, continua na lista.
    const cartao = () => within(screen.getByRole("region", { name: /23h59/ }));
    const botao = (name: RegExp) =>
      within(cartao().getByRole("group", { name: "Responder Losartana" })).getByRole("button", {
        name,
      });
    fireEvent.click(cartao().getAllByRole("button")[0]!);
    for (const [name, estoque] of [
      [/^Tomei/, 29],
      [/^Não tomei/, 30],
    ] as const) {
      await act(async () => {
        fireEvent.click(botao(name));
      });
      await waitFor(() => expect(db["dose_logs"]).toHaveLength(1));
      await waitFor(() => expect(db["medications"]![0]!["stock"]).toBe(estoque));
      // A caixa respondida abre e continua aberta depois.
      const caixa = cartao().getAllByRole("button")[0]!;
      if (caixa.getAttribute("aria-expanded") === "false") fireEvent.click(caixa);
      // Toque duplo sem querer: continua anotado.
      await act(async () => {
        fireEvent.click(botao(name));
      });
      expect(db["dose_logs"]).toHaveLength(1);
      await depois();
      expect(botao(name).getAttribute("aria-pressed")).toBe("true");
      await act(async () => {
        fireEvent.click(botao(name));
      });
      await waitFor(() => expect(db["dose_logs"]).toHaveLength(0));
      await waitFor(() => expect(db["medications"]![0]!["stock"]).toBe(30));
      await waitFor(() => expect(botao(name).getAttribute("aria-pressed")).toBe("false"));
    }
  }, 30000);

  it("Só quando precisar: TOMEI vira TOMOU e o segundo toque desmarca, sem dose repetida", async () => {
    db["medications"] = [
      {
        ...db["medications"]![0]!,
        id: "m2",
        name: "Dipirona",
        times: [],
        frequency: { type: "as_needed" },
        stock: 10,
      },
    ];
    await open("/remedios");
    fireEvent.click(
      await screen.findByRole("button", { name: "Tomei agora: Dipirona" }, { timeout: 5000 }),
    );
    const off = await screen.findByRole("button", { name: "Desmarcar: Dipirona" });
    await waitFor(() => expect(db["medications"]![0]!["stock"]).toBe(9));
    await depois();
    await act(async () => {
      fireEvent.click(off);
    });
    await waitFor(() => expect(db["dose_logs"]).toHaveLength(0));
    await waitFor(() => expect(db["medications"]![0]!["stock"]).toBe(10));
    await screen.findByRole("button", { name: "Tomei agora: Dipirona" });
  }, 30000);
});

describe("Remédios — editar a hora em que tomou", () => {
  it("na tela do alarme e no Histórico muda só a hora, sem mexer na dose nem no estoque", async () => {
    db["dose_logs"] = [
      {
        id: "d1",
        owner_id: "u1",
        medication_id: "m1",
        scheduled_for: `${today}T00:00`,
        status: "taken",
        recorded_at: new Date().toISOString(),
      },
    ];
    const conferir = async (key: string) => {
      await waitFor(() =>
        expect(db["dose_logs"]![0]!["recorded_at"]).toBe(new Date(`${key}:00`).toISOString()),
      );
      expect(db["dose_logs"]).toHaveLength(1);
      expect(db["dose_logs"]![0]!["scheduled_for"]).toBe(`${today}T00:00`);
      expect(db["medications"]![0]!["stock"]).toBe(30);
    };
    await open("/remedios?v=agenda&g=00%3A00");
    await screen.findByRole("button", { name: "Editar a hora: Losartana" }, { timeout: 5000 });
    fireEvent.click(screen.getByRole("button", { name: "Editar a hora: Losartana" }));
    const dia = screen.getByRole("combobox", { name: "Dia" }) as HTMLSelectElement;
    const ontem = dia.options[1]!.value;
    fireEvent.change(dia, { target: { value: ontem } });
    fireEvent.change(screen.getByRole("combobox", { name: "Hora" }), { target: { value: "22" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Minutos" }), {
      target: { value: "10" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    });
    await conferir(`${ontem}T22:10`);
    cleanup();

    await open("/remedios?v=historico");
    await screen.findByText(/Tomou 1 de \d+ \(/, {}, { timeout: 5000 });
    fireEvent.click(screen.getByRole("button", { name: /Ver dia a dia/ }));
    fireEvent.click(screen.getAllByRole("button", { name: /Losartana ?Tomou/ })[0]!);
    fireEvent.click(screen.getByRole("button", { name: "Editar a hora: Losartana" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Na hora certa/ }));
    });
    await conferir(`${today}T00:00`);
  }, 30000);
});

describe("Remédios — cadastro novo", () => {
  it("horário que já passou hoje não vira dose sem resposta", async () => {
    // Fora da faixa em que 08h ainda está na folga de 30 minutos ou não chegou.
    const passou = new Date().getHours() * 60 + new Date().getMinutes() > 8 * 60 + 31;
    db["medications"] = [];
    await open("/remedios?v=novo");
    fireEvent.change(await screen.findByLabelText("Nome", {}, { timeout: 5000 }), {
      target: { value: "Metformina" },
    });
    fireEvent.change(screen.getByLabelText("Dose"), { target: { value: "500 mg" } });
    expect(!!screen.queryByText(/08h00 já passou hoje/)).toBe(passou);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Salvar remédio" }));
    });
    await waitFor(() => expect(db["medications"]).toHaveLength(1));
    const f = db["medications"]![0]!["frequency"] as { desde?: Record<string, string> };
    expect(f.desde?.["08:00"]).toBeTruthy();
    cleanup();
    await open("/remedios");
    await screen.findByRole("region", { name: "Hoje" }, { timeout: 5000 });
    expect(!!screen.queryByRole("button", { name: /08h00/ })).toBe(!passou);
  }, 30000);
});

describe("Remédios — cartão amarelo de hoje", () => {
  it("tocar no horário abre: tomei em outra hora e excluir", async () => {
    await open("/remedios");
    const hoje = within(await screen.findByRole("region", { name: "Hoje" }, { timeout: 5000 }));
    const cartao = () => within(hoje.getByRole("region", { name: /00h00/ }));
    await act(async () => {
      fireEvent.click(cartao().getAllByRole("button")[0]!);
    });
    fireEvent.click(cartao().getByRole("button", { name: "Tomei em outra hora: Losartana" }));
    fireEvent.change(cartao().getByRole("combobox", { name: "Dia" }), {
      target: {
        value: (cartao().getByRole("combobox", { name: "Dia" }) as HTMLSelectElement).options[1]!
          .value,
      },
    });
    await act(async () => {
      fireEvent.click(cartao().getByRole("button", { name: "Salvar" }));
    });
    await waitFor(() => expect(db["dose_logs"]).toHaveLength(1));
    expect(db["dose_logs"]![0]).toMatchObject({
      scheduled_for: `${today}T00:00`,
      status: "taken",
    });
    await waitFor(() =>
      expect(Date.parse(String(db["dose_logs"]![0]!["recorded_at"]))).toBeLessThan(
        new Date(`${today}T00:00`).getTime(),
      ),
    );
    cleanup();

    // Excluir a de hoje.
    db["dose_logs"] = [];
    await open("/remedios");
    fireEvent.click(
      await screen.findByRole(
        "button",
        { name: "Editar ou excluir: Losartana" },
        { timeout: 5000 },
      ),
    );
    const h = within(screen.getByRole("region", { name: "Hoje" }));
    fireEvent.click(h.getByRole("button", { name: /^Excluir/ }));
    await act(async () => {
      fireEvent.click(h.getByRole("button", { name: /^Sim/ }));
    });
    await waitFor(() =>
      expect((db["medications"]![0]!["frequency"] as { fora: string[] }).fora).toEqual([
        `${today}T00:00`,
      ]),
    );
    await waitFor(() => expect(h.queryByRole("region", { name: /00h00/ })).toBeNull());
  }, 30000);
});

describe("Remédios — excluir dose já respondida no Registro", () => {
  it("some da lista, sem voltar como pendente", async () => {
    db["dose_logs"] = [
      {
        id: "d1",
        owner_id: "u1",
        medication_id: "m1",
        scheduled_for: `${today}T23:59`,
        status: "skipped",
        recorded_at: new Date().toISOString(),
      },
    ];
    await open("/remedios");
    const hoje = within(await screen.findByRole("region", { name: "Hoje" }, { timeout: 5000 }));
    const cartao = () => within(hoje.getByRole("region", { name: /23h59/ }));
    fireEvent.click(cartao().getByRole("button", { name: /Tudo respondido/ }));
    fireEvent.click(cartao().getByRole("button", { name: /^Excluir$/ }));
    await act(async () => {
      fireEvent.click(cartao().getByRole("button", { name: /^Sim$/ }));
    });
    await waitFor(() => expect(db["dose_logs"]).toHaveLength(0));
    await waitFor(() => expect(hoje.queryByRole("region", { name: /23h59/ })).toBeNull());
    expect(db["medications"]![0]!["stock"]).toBe(30);
  }, 30000);
});

describe("Remédios — Histórico: quais remédios", () => {
  it("só os tomados no período, e o mesmo remédio com a mesma dose uma vez só", async () => {
    const base = db["medications"]![0]!;
    db["medications"] = [
      base,
      { ...base, id: "m2", name: "Losartanna", times: [], frequency: { type: "as_needed" } },
      { ...base, id: "m3", name: "Losartana", dosage: "100 mg" },
      { ...base, id: "m4", name: "Metformina" },
    ];
    const old = new Date(Date.now() - 20 * 86400000).toLocaleDateString("sv");
    const log = (id: string, med: string, day: string) => ({
      id,
      owner_id: "u1",
      medication_id: med,
      scheduled_for: `${day}T00:00`,
      status: "taken",
      recorded_at: new Date(`${day}T00:05:00`).toISOString(),
    });
    db["dose_logs"] = [
      log("1", "m1", today),
      log("2", "m2", today),
      log("3", "m3", today),
      log("4", "m4", old),
    ];
    await open("/remedios?v=historico");
    const quais = () =>
      within(screen.getByRole("group", { name: "Quais remédios" }))
        .getAllByRole("button")
        .map((b) => b.textContent?.trim());
    await screen.findAllByText(/^Tomou \d+ de/, {}, { timeout: 5000 });
    expect(quais()).toEqual(["Todos", "Losartana 50 mg", "Losartana 100 mg"]);
    // Metformina só foi tomada há 20 dias: aparece em 30.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "30 dias" }));
    });
    await waitFor(() => expect(quais()).toContain("Metformina"));
  }, 30000);
});
