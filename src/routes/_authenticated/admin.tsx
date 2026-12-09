import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { z } from "zod";
import {
  ShieldCheck,
  Users,
  Bug,
  History,
  LayoutDashboard,
  Lock,
  Unlock,
  KeyRound,
  Copy,
  MessageCircle,
} from "lucide-react";
import { ErrorBox, Loading, Screen, Success } from "@/components/big-ui";
import { supabase } from "@/integrations/supabase/client";
import {
  adminOverview,
  ensureOwnerAdmin,
  listUsers,
  resetUserPassword,
  setUserBlocked,
  type AdminUser,
} from "@/lib/admin.functions";
import { whatsappLink } from "@/lib/phone-links";

const TABS = ["resumo", "usuarios", "avisos", "acoes"] as const;
type Tab = (typeof TABS)[number];

export const Route = createFileRoute("/_authenticated/admin")({
  validateSearch: z.object({
    tab: z.enum(TABS).optional(),
    level: z.string().optional(),
    from: z.string().optional(),
  }),
  head: () => ({ meta: [{ title: "Gerência — Cuidar+" }, { name: "robots", content: "noindex" }] }),
  component: Admin,
});

const tabInfo: Record<Tab, { label: string; icon: typeof Users }> = {
  resumo: { label: "Resumo", icon: LayoutDashboard },
  usuarios: { label: "Usuários", icon: Users },
  avisos: { label: "Bugs e avisos", icon: Bug },
  acoes: { label: "Ações", icon: History },
};

const fmt = (d: string | null) =>
  d
    ? new Date(d).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "nunca";

function Admin() {
  const s = Route.useSearch();
  const navigate = Route.useNavigate();
  const ensure = useServerFn(ensureOwnerAdmin);
  const isAdmin = useQuery({ queryKey: ["is-admin"], queryFn: async () => (await ensure()).admin });
  const tab: Tab = s.tab ?? "resumo";

  if (isAdmin.isLoading) return <Loading />;
  if (!isAdmin.data)
    return (
      <Screen title="Gerência" back mod="neutro" icon={ShieldCheck}>
        <ErrorBox>Acesso só para o administrador do Cuidar+.</ErrorBox>
      </Screen>
    );

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-5 text-base">
      <div className="mb-4 flex items-center gap-3">
        <span className="mod-neutro mod-solid flex size-12 items-center justify-center rounded-xl">
          <ShieldCheck className="size-7" aria-hidden />
        </span>
        <h1 className="text-3xl font-bold">Gerência do Cuidar+</h1>
      </div>
      <nav aria-label="Seções da gerência" className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {TABS.map((t) => {
          const I = tabInfo[t].icon;
          const on = t === tab;
          return (
            <button
              key={t}
              aria-current={on ? "page" : undefined}
              onClick={() => void navigate({ search: (p) => ({ ...p, tab: t }) })}
              className={`press flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 font-bold ${on ? "bg-primary text-primary-foreground" : "bg-card"}`}
            >
              <I className="size-6" aria-hidden /> {tabInfo[t].label}
            </button>
          );
        })}
      </nav>
      {tab === "resumo" ? <Resumo /> : tab === "usuarios" ? <Usuarios /> : <Registros kind={tab} />}
    </div>
  );
}

function Resumo() {
  const fn = useServerFn(adminOverview);
  const q = useQuery({ queryKey: ["admin-overview"], queryFn: () => fn(), refetchInterval: 60000 });
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorBox>Não consegui carregar o resumo.</ErrorBox>;
  const d = q.data;
  const items: [string, number, string][] = [
    ["Usuários", d.users, ""],
    ["Entraram nos últimos 7 dias", d.activeWeek, ""],
    ["Bloqueados", d.blocked, ""],
    ["Bugs relatados (novos)", d.newReports, d.newReports ? "border-destructive" : ""],
    ["Erros automáticos (novos)", d.newErrors, d.newErrors ? "border-destructive" : ""],
    ["SOS disparados hoje", d.sosToday, d.sosToday ? "border-destructive" : ""],
  ];
  return (
    <ul className="grid gap-3 sm:grid-cols-3">
      {items.map(([label, n, cls]) => (
        <li key={label} className={`rounded-xl border-2 bg-card p-4 ${cls}`}>
          <p className="text-4xl font-bold tabular-nums">{n}</p>
          <p className="text-lg">{label}</p>
        </li>
      ))}
    </ul>
  );
}

function Usuarios() {
  const list = useServerFn(listUsers);
  const block = useServerFn(setUserBlocked);
  const reset = useServerFn(resetUserPassword);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin-users"], queryFn: () => list() });
  const [filter, setFilter] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [link, setLink] = useState<{ user: AdminUser; url: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorBox>Não consegui carregar os usuários.</ErrorBox>;

  const f = filter.trim().toLowerCase();
  const users = q.data.filter(
    (u) =>
      !f || (u.email ?? "").toLowerCase().includes(f) || (u.name ?? "").toLowerCase().includes(f),
  );

  const toggle = async (u: AdminUser) => {
    if (
      !confirm(
        u.blocked
          ? `Desbloquear ${u.email}?`
          : `Bloquear ${u.email}? A pessoa não vai mais conseguir usar o app.`,
      )
    )
      return;
    setBusy(u.id);
    try {
      await block({ data: { userId: u.id, blocked: !u.blocked } });
      setMsg({ ok: true, text: u.blocked ? "Usuário desbloqueado." : "Usuário bloqueado." });
      await qc.invalidateQueries({ queryKey: ["admin-users"] });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Não deu certo." });
    } finally {
      setBusy(null);
    }
  };
  const newPassword = async (u: AdminUser) => {
    setBusy(u.id);
    try {
      const r = await reset({
        data: { userId: u.id, redirectTo: `${window.location.origin}/reset-password` },
      });
      setMsg({ ok: true, text: `E-mail de nova senha enviado para ${r.email}.` });
      if (r.link) setLink({ user: u, url: r.link });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Não deu certo." });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      {msg ? msg.ok ? <Success>{msg.text}</Success> : <ErrorBox>{msg.text}</ErrorBox> : null}
      {link ? (
        <div className="space-y-2 rounded-xl border-2 border-primary bg-card p-4">
          <p className="font-bold">
            Link de nova senha para {link.user.name ?? link.user.email} (vale por pouco tempo):
          </p>
          <p className="break-all text-sm">{link.url}</p>
          <div className="flex flex-wrap gap-2">
            <button
              className="press min-h-12 rounded-xl border-2 px-3 font-bold"
              onClick={() => void navigator.clipboard.writeText(link.url)}
            >
              <Copy className="mr-1 inline size-5" aria-hidden /> Copiar
            </button>
            <a
              className="press inline-flex min-h-12 items-center rounded-xl border-2 px-3 font-bold"
              href={whatsappLink(
                null,
                `Cuidar+: toque neste link para criar sua senha nova: ${link.url}`,
              )}
              target="_blank"
              rel="noreferrer"
            >
              <MessageCircle className="mr-1 size-5" aria-hidden /> Mandar no WhatsApp
            </a>
          </div>
        </div>
      ) : null}
      <input
        aria-label="Buscar por nome ou e-mail"
        placeholder="Buscar por nome ou e-mail"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        className="min-h-12 w-full rounded-xl border-2 border-input bg-card px-3"
      />
      <p className="text-muted-foreground">{users.length} usuário(s)</p>
      <ul className="space-y-3">
        {users.map((u) => (
          <li
            key={u.id}
            className={`space-y-2 rounded-xl border-2 bg-card p-3 ${u.blocked ? "border-destructive" : ""}`}
          >
            <div className="flex flex-wrap items-baseline gap-x-3">
              <p className="text-lg font-bold">{u.name ?? "Sem nome"}</p>
              <p className="break-all">{u.email}</p>
              {u.isAdmin ? (
                <span className="rounded bg-primary px-2 text-sm font-bold text-primary-foreground">
                  admin
                </span>
              ) : null}
              {u.blocked ? (
                <span className="rounded bg-destructive px-2 text-sm font-bold text-destructive-foreground">
                  bloqueado
                </span>
              ) : null}
            </div>
            <p className="text-sm text-muted-foreground">
              Criado em {fmt(u.createdAt)} · Último acesso: {fmt(u.lastSignIn)} · Contato SOS:{" "}
              {u.emergencyContact ? "sim" : "não"}
            </p>
            <div className="flex flex-wrap gap-2">
              {!u.isAdmin ? (
                <button
                  disabled={busy === u.id}
                  onClick={() => void toggle(u)}
                  className="press min-h-12 rounded-xl border-2 px-3 font-bold"
                >
                  {u.blocked ? (
                    <Unlock className="mr-1 inline size-5" aria-hidden />
                  ) : (
                    <Lock className="mr-1 inline size-5" aria-hidden />
                  )}
                  {u.blocked ? "Desbloquear" : "Bloquear"}
                </button>
              ) : null}
              <button
                disabled={busy === u.id}
                onClick={() => void newPassword(u)}
                className="press min-h-12 rounded-xl border-2 px-3 font-bold"
              >
                <KeyRound className="mr-1 inline size-5" aria-hidden /> Redefinir senha
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

const STATUSES = ["novo", "vendo", "resolvido"];

function Registros({ kind }: { kind: "avisos" | "acoes" }) {
  const s = Route.useSearch();
  const navigate = Route.useNavigate();
  const qc = useQueryClient();
  const levels = kind === "avisos" ? ["user_report", "error", "warn"] : ["info"];
  const logs = useQuery({
    queryKey: ["logs", kind, s.level, s.from],
    queryFn: async () => {
      let q = supabase
        .from("app_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      q = s.level && levels.includes(s.level) ? q.eq("level", s.level) : q.in("level", levels);
      if (s.from) q = q.gte("created_at", s.from);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
    refetchInterval: 60000,
  });
  const setStatus = async (id: string, status: string) => {
    await supabase.from("app_logs").update({ status }).eq("id", id);
    void qc.invalidateQueries({ queryKey: ["logs"] });
    void qc.invalidateQueries({ queryKey: ["admin-overview"] });
  };
  const sel = "min-h-12 rounded-xl border-2 border-input bg-card px-3";
  const label: Record<string, string> = {
    user_report: "Bug relatado",
    error: "Erro",
    warn: "Alerta",
    info: "Ação",
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        {kind === "avisos" ? (
          <select
            aria-label="Tipo"
            className={sel}
            value={s.level ?? ""}
            onChange={(e) =>
              void navigate({ search: (p) => ({ ...p, level: e.target.value || undefined }) })
            }
          >
            <option value="">Todos</option>
            <option value="user_report">Bugs relatados</option>
            <option value="error">Erros automáticos</option>
            <option value="warn">Alertas</option>
          </select>
        ) : null}
        <input
          aria-label="Desde"
          type="date"
          className={sel}
          value={s.from ?? ""}
          onChange={(e) =>
            void navigate({ search: (p) => ({ ...p, from: e.target.value || undefined }) })
          }
        />
      </div>
      {logs.isLoading ? (
        <Loading />
      ) : logs.error ? (
        <ErrorBox>Falha ao carregar.</ErrorBox>
      ) : (
        <ul className="space-y-3">
          {logs.data?.length === 0 ? <li>Nada por aqui.</li> : null}
          {logs.data?.map((l) => (
            <li
              key={l.id}
              className={`space-y-1 rounded-xl border-2 bg-card p-3 ${l.status === "novo" && kind === "avisos" ? "border-destructive" : ""}`}
            >
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <b>{label[l.level] ?? l.level}</b>
                <span>{fmt(l.created_at)}</span>
                <span>v{l.app_version}</span>
                <span>{l.route}</span>
                <span>{l.screen_size}</span>
                {kind === "avisos" ? (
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
                ) : null}
              </div>
              <p className="break-words font-semibold">{l.message}</p>
              {l.extra ? (
                <pre className="overflow-x-auto whitespace-pre-wrap text-xs">
                  {JSON.stringify(l.extra, null, 1)}
                </pre>
              ) : null}
              {l.stack ? (
                <details>
                  <summary className="cursor-pointer">Detalhes técnicos</summary>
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
