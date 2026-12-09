import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { ErrorBox, Loading, Screen } from "@/components/big-ui";
import { supabase } from "@/integrations/supabase/client";

const search = z.object({
  level: z.string().optional(),
  version: z.string().optional(),
  from: z.string().optional(),
});

export const Route = createFileRoute("/_authenticated/admin")({
  validateSearch: search,
  head: () => ({ meta: [{ title: "Painel — Cuidar+" }, { name: "robots", content: "noindex" }] }),
  component: Admin,
});

const STATUSES = ["novo", "vendo", "resolvido"];

function Admin() {
  const s = Route.useSearch();
  const navigate = Route.useNavigate();
  const qc = useQueryClient();
  const isAdmin = useQuery({
    queryKey: ["is-admin"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return false;
      const { data } = await supabase.rpc("has_role", { _user_id: u.user.id, _role: "admin" });
      return data === true;
    },
  });
  const logs = useQuery({
    queryKey: ["logs", s],
    enabled: isAdmin.data === true,
    queryFn: async () => {
      let q = supabase
        .from("app_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      if (s.level) q = q.eq("level", s.level);
      if (s.version) q = q.eq("app_version", s.version);
      if (s.from) q = q.gte("created_at", s.from);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });
  if (isAdmin.isLoading) return <Loading />;
  if (!isAdmin.data)
    return (
      <Screen title="Painel" back>
        <ErrorBox>Acesso só para administradores.</ErrorBox>
      </Screen>
    );

  const set = (k: keyof z.infer<typeof search>, v: string) =>
    void navigate({ to: ".", search: (p) => ({ ...p, [k]: v || undefined }) });
  const setStatus = async (id: string, status: string) => {
    await supabase.from("app_logs").update({ status }).eq("id", id);
    void qc.invalidateQueries({ queryKey: ["logs"] });
  };
  const sel = "min-h-12 rounded-xl border-2 border-input bg-card px-3 text-base";

  return (
    <div className="mx-auto max-w-5xl space-y-4 px-4 py-6 text-base">
      <h1 className="text-3xl font-bold">Registros de erros</h1>
      <div className="flex flex-wrap gap-3">
        <select
          aria-label="Nível"
          className={sel}
          value={s.level ?? ""}
          onChange={(e) => set("level", e.target.value)}
        >
          <option value="">Todos os níveis</option>
          {["error", "warn", "info", "user_report"].map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
        <input
          aria-label="Versão"
          placeholder="Versão"
          className={sel}
          defaultValue={s.version ?? ""}
          onBlur={(e) => set("version", e.target.value.trim())}
        />
        <input
          aria-label="Desde"
          type="date"
          className={sel}
          value={s.from ?? ""}
          onChange={(e) => set("from", e.target.value)}
        />
      </div>
      {logs.isLoading ? (
        <Loading />
      ) : logs.error ? (
        <ErrorBox>Falha ao carregar.</ErrorBox>
      ) : (
        <ul className="space-y-3">
          {logs.data?.length === 0 ? <li>Nenhum registro.</li> : null}
          {logs.data?.map((l) => (
            <li key={l.id} className="space-y-1 rounded-xl border-2 bg-card p-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <b>{l.level}</b>
                <span>{new Date(l.created_at).toLocaleString("pt-BR")}</span>
                <span>v{l.app_version}</span>
                <span>{l.route}</span>
                <span>{l.screen_size}</span>
                <select
                  aria-label="Status"
                  className="ml-auto min-h-10 rounded-lg border-2 px-2"
                  value={l.status}
                  onChange={(e) => void setStatus(l.id, e.target.value)}
                >
                  {[...new Set([l.status, ...STATUSES])].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </div>
              <p className="break-words font-semibold">{l.message}</p>
              {l.extra ? (
                <pre className="overflow-x-auto text-xs">{JSON.stringify(l.extra)}</pre>
              ) : null}
              {l.stack ? (
                <details>
                  <summary className="cursor-pointer">Detalhes</summary>
                  <pre className="overflow-x-auto text-xs">{l.stack}</pre>
                </details>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
