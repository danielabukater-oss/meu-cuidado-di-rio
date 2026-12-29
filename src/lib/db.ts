import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportBackendError } from "@/lib/logger";
import { personScope, usePersonKey } from "@/lib/person";
import { ownerFor } from "@/lib/shared-account";

// Acesso às tabelas das etapas 2–7 (supabase/migrations).
// Nem todas estão nos tipos gerados do Supabase; por isso o acesso aqui é sem tipos.

type Row = Record<string, unknown> & { id: string };
type Filter = { col: string; op: "eq" | "gte" | "lte"; val: unknown };
type Q = {
  select: (c?: string) => Q;
  insert: (v: unknown) => Q;
  upsert: (v: unknown, o?: { onConflict?: string; ignoreDuplicates?: boolean }) => Q;
  update: (v: unknown) => Q;
  delete: () => Q;
  eq: (c: string, v: unknown) => Q;
  gte: (c: string, v: unknown) => Q;
  lte: (c: string, v: unknown) => Q;
  in: (c: string, v: unknown[]) => Q;
  is: (c: string, v: null) => Q;
  order: (c: string, o?: { ascending?: boolean }) => Q;
  limit: (n: number) => Q;
  range: (a: number, b: number) => Q;
  then: Promise<{ data: unknown; error: { code?: string; message: string } | null }>["then"];
};
const from = (t: string) => (supabase as unknown as { from: (t: string) => Q }).from(t);

export class TableMissing extends Error {}

function check(error: { code?: string; message: string } | null, what: string) {
  if (!error) return;
  if (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    /does not exist|schema cache/i.test(error.message)
  ) {
    throw new TableMissing(what);
  }
  reportBackendError(what, error as never);
  throw new Error(error.message);
}

export async function myId(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new Error("sem sessão");
  return id;
}
/** Conta dona do cadastro aberto (a própria ou a de quem convidou). */
const ownerOf = async (table: string) => ownerFor(table, await myId());

export type ListOpts = {
  order?: string;
  ascending?: boolean;
  limit?: number;
  filters?: Filter[];
  /** Busca tudo em páginas de 1000 (o servidor devolve no máximo 1000 por vez). */
  all?: boolean;
  /** Da conta logada, mesmo com o cadastro de outra família aberto (SOS). */
  own?: boolean;
  /** De todas as pessoas da conta, não só da escolhida. */
  everyone?: boolean;
};

const PAGE = 1000;

/** Lista registros do idoso logado. */
export function useList<T extends Row>(table: string, opts: ListOpts = {}, enabled = true) {
  // Pessoa escolhida (mãe, filho...): a lista muda quando troca de pessoa.
  const person = usePersonKey();
  return useQuery({
    queryKey: [table, opts, person],
    enabled,
    retry: (n, e) => !(e instanceof TableMissing) && n < 2,
    queryFn: async () => {
      const owner = opts.own ? await myId() : await ownerOf(table);
      const scope = opts.everyone ? null : personScope(table);
      const base = () => {
        let q = from(table).select("*").eq("owner_id", owner);
        if (scope) q = scope.id ? q.eq("person_id", scope.id) : q.is("person_id", null);
        for (const f of opts.filters ?? []) q = q[f.op](f.col, f.val);
        if (opts.order) q = q.order(opts.order, { ascending: opts.ascending ?? false });
        return q;
      };
      if (opts.all) {
        const out: T[] = [];
        for (let page = 0; page < 50; page++) {
          const { data, error } = await base().range(page * PAGE, page * PAGE + PAGE - 1);
          check(error, `carregar ${table}`);
          const rows = (data ?? []) as T[];
          out.push(...rows);
          if (rows.length < PAGE) break;
        }
        return out;
      }
      let q = base();
      if (opts.limit) q = q.limit(opts.limit);
      const { data, error } = await q;
      check(error, `carregar ${table}`);
      return (data ?? []) as T[];
    },
  });
}

/** Salvar (inserir ou atualizar pelo id), apagar e "upsert" com chave de conflito. */
export function useSave(table: string) {
  const qc = useQueryClient();
  const done = () => void qc.invalidateQueries({ queryKey: [table] });
  const save = useMutation({
    mutationFn: async (v: Record<string, unknown>) => {
      const owner = await ownerOf(table);
      const scope = personScope(table);
      const row = {
        owner_id: owner,
        ...(scope?.id && !v["id"] ? { person_id: scope.id } : {}),
        ...v,
      };
      const { error } = v["id"]
        ? await from(table).update(row).eq("id", v["id"])
        : await from(table).insert(row);
      check(error, `salvar ${table}`);
    },
    onSuccess: done,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await from(table).delete().eq("id", id);
      check(error, `apagar ${table}`);
    },
    onSuccess: done,
  });
  /** Apaga vários de uma vez (em lotes de 100), só do próprio usuário. */
  const removeMany = useMutation({
    mutationFn: async (ids: string[]) => {
      const owner = await ownerOf(table);
      for (let i = 0; i < ids.length; i += 100) {
        const { error } = await from(table)
          .delete()
          .eq("owner_id", owner)
          .in("id", ids.slice(i, i + 100));
        check(error, `apagar ${table}`);
      }
    },
    onSuccess: done,
  });
  const upsert = useMutation({
    mutationFn: async ({
      rows,
      onConflict,
    }: {
      rows: Record<string, unknown>[];
      onConflict: string;
    }) => {
      const owner = await ownerOf(table);
      const scope = personScope(table);
      const { error } = await from(table).upsert(
        rows.map((r) => ({ owner_id: owner, ...(scope?.id ? { person_id: scope.id } : {}), ...r })),
        { onConflict, ignoreDuplicates: false },
      );
      check(error, `salvar ${table}`);
    },
    onSuccess: done,
  });
  return { save, remove, removeMany, upsert };
}

export const isMissing = (e: unknown) => e instanceof TableMissing;

/** Apaga as linhas do próprio usuário que batem com todos os campos (ex.: uma resposta de dose). */
export async function deleteWhere(table: string, match: Record<string, string>): Promise<void> {
  const owner = await ownerOf(table);
  let q = from(table).delete().eq("owner_id", owner);
  for (const [k, v] of Object.entries(match)) q = q.eq(k, v);
  const { error } = await q;
  check(error, `apagar ${table}`);
}

/** Muda as linhas do próprio usuário que batem com todos os campos. */
export async function updateWhere(
  table: string,
  match: Record<string, string>,
  values: Record<string, unknown>,
): Promise<void> {
  const owner = await ownerOf(table);
  let q = from(table).update(values).eq("owner_id", owner);
  for (const [k, v] of Object.entries(match)) q = q.eq(k, v);
  const { error } = await q;
  check(error, `mudar ${table}`);
}

/** Tira uma dose prevista do remédio, partindo do que está no banco (não do que está na tela). */
export async function removeDose(
  medicationId: string,
  change: (frequency: unknown) => unknown,
): Promise<void> {
  const { data, error } = await from("medications").select("frequency").eq("id", medicationId);
  check(error, "ler remédio");
  const row = (data as { frequency: unknown }[] | null)?.[0];
  if (!row) throw new Error("remédio não encontrado");
  await updateWhere("medications", { id: medicationId }, { frequency: change(row.frequency) });
}

/**
 * Soma `delta` ao estoque de um remédio lendo o valor atual do banco (não o da tela),
 * para dois toques seguidos não descontarem duas vezes do mesmo número.
 */
export async function adjustStock(medicationId: string, delta: number): Promise<void> {
  if (!delta) return;
  const { data, error } = await from("medications").select("stock").eq("id", medicationId);
  check(error, "ler estoque");
  const cur = (data as { stock: number | string | null }[] | null)?.[0]?.stock;
  if (cur == null) return;
  const { error: e2 } = await from("medications")
    .update({ stock: Math.max(0, Number(cur) + delta) })
    .eq("id", medicationId);
  check(e2, "salvar estoque");
}
