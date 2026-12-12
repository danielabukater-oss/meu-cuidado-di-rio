import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type ReactNode } from "react";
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
  ChevronDown,
  ChevronUp,
  Phone,
  Gauge,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, XAxis, YAxis } from "recharts";
import { ErrorBox, Loading, Screen, Success } from "@/components/big-ui";
import { supabase } from "@/integrations/supabase/client";
import {
  adminOverview,
  adminUsage,
  ensureOwnerAdmin,
  listUsers,
  resetUserPassword,
  setUserBlocked,
  userHistory,
  type AdminUser,
  type UsageTable,
} from "@/lib/admin.functions";
import { telLink, whatsappLink } from "@/lib/phone-links";
import { groupUsers, type UserGroupBy } from "@/lib/admin-groups";

const TABS = ["resumo", "usuarios", "uso", "avisos", "acoes"] as const;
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
  uso: { label: "Uso e limites", icon: Gauge },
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
      <nav aria-label="Seções da gerência" className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-5">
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
      {tab === "resumo" ? (
        <Resumo />
      ) : tab === "usuarios" ? (
        <Usuarios />
      ) : tab === "uso" ? (
        <Uso />
      ) : (
        <Registros kind={tab} />
      )}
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

const COUNT_LABEL: Record<UsageTable, string> = {
  medications: "remédios",
  dose_logs: "respostas de remédio",
  symptom_logs: "sintomas",
  vital_signs: "medições",
  appointments: "consultas",
  activities: "exercícios",
  emergency_contacts: "contatos",
  people: "pessoas",
};
const fmtPhone = (d?: string | null) =>
  d && d.replace(/\D/g, "").length >= 10
    ? `(${d.replace(/\D/g, "").slice(0, 2)}) ${d.replace(/\D/g, "").slice(2, -4)}-${d.replace(/\D/g, "").slice(-4)}`
    : (d ?? null);

/** Caixa que abre e fecha (grupos e usuários). */
function Fold({
  title,
  sub,
  open,
  onToggle,
  children,
  danger,
}: {
  title: ReactNode;
  sub?: ReactNode;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
  danger?: boolean;
}) {
  return (
    <section className={`rounded-xl border-2 bg-card ${danger ? "border-destructive" : ""}`}>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="press flex min-h-12 w-full items-center gap-2 px-3 py-2 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-bold">{title}</span>
          {sub ? <span className="block text-sm text-muted-foreground">{sub}</span> : null}
        </span>
        {open ? (
          <ChevronUp className="size-6 shrink-0" aria-hidden />
        ) : (
          <ChevronDown className="size-6 shrink-0" aria-hidden />
        )}
      </button>
      {open ? <div className="space-y-2 border-t-2 p-3">{children}</div> : null}
    </section>
  );
}

function UserHistory({ userId }: { userId: string }) {
  const fn = useServerFn(userHistory);
  const q = useQuery({
    queryKey: ["admin-user-history", userId],
    queryFn: () => fn({ data: { userId } }),
  });
  if (q.isLoading) return <p>Carregando…</p>;
  if (!q.data?.length) return <p className="text-muted-foreground">Nenhuma ação registrada.</p>;
  return (
    <ul className="max-h-72 space-y-1 overflow-y-auto text-sm">
      {q.data.map((l, i) => (
        <li key={i} className="flex gap-2 border-b py-1">
          <span className="shrink-0 tabular-nums text-muted-foreground">{fmt(l.created_at)}</span>
          <span className={l.level === "error" ? "text-destructive" : ""}>
            {l.message.replace(/^Ação: /, "")}
          </span>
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
  const [by, setBy] = useState<UserGroupBy>("situacao");
  const [openG, setOpenG] = useState<Record<string, boolean>>({});
  const [openU, setOpenU] = useState<Record<string, boolean>>({});
  const [hist, setHist] = useState<Record<string, boolean>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [link, setLink] = useState<{ user: AdminUser; url: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorBox>Não consegui carregar os usuários.</ErrorBox>;

  const f = filter.trim().toLowerCase();
  const digits = f.replace(/\D/g, "");
  const users = q.data.filter(
    (u) =>
      !f ||
      (u.email ?? "").toLowerCase().includes(f) ||
      (u.name ?? "").toLowerCase().includes(f) ||
      (digits.length >= 4 && (u.phone ?? "").replace(/\D/g, "").includes(digits)) ||
      u.people.some((p) => p.name.toLowerCase().includes(f)),
  );
  const groups = groupUsers(users, by);
  const gOpen = (k: string, i: number) => openG[k] ?? (i === 0 || !!f);
  const setAll = (v: boolean) => {
    setOpenG(Object.fromEntries(groups.map((g) => [g.key, v])));
    if (!v) setOpenU({});
  };

  const toggle = async (u: AdminUser) => {
    if (
      !confirm(
        u.blocked
          ? `Desbloquear ${u.email}?`
          : `Bloquear ${u.email}? A pessoa não vai mais conseguir entrar no app.`,
      )
    )
      return;
    setBusy(u.id);
    try {
      await block({ data: { userId: u.id, blocked: !u.blocked } });
      setMsg({ ok: true, text: u.blocked ? "Usuário desbloqueado." : "Usuário bloqueado." });
      await qc.invalidateQueries({ queryKey: ["admin-users"] });
      void qc.invalidateQueries({ queryKey: ["admin-overview"] });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Não deu certo." });
    } finally {
      setBusy(null);
    }
  };
  const newPassword = async (u: AdminUser) => {
    if (!confirm(`Enviar link de nova senha para ${u.email}?`)) return;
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
  const btn = "press inline-flex min-h-12 items-center gap-1 rounded-xl border-2 px-3 font-bold";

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
            <button className={btn} onClick={() => void navigator.clipboard.writeText(link.url)}>
              <Copy className="size-5" aria-hidden /> Copiar
            </button>
            <a
              className={btn}
              href={whatsappLink(
                link.user.phone,
                `Cuidar+: toque neste link para criar sua senha nova: ${link.url}`,
              )}
              target="_blank"
              rel="noreferrer"
            >
              <MessageCircle className="size-5" aria-hidden /> Mandar no WhatsApp
              {link.user.phone ? ` (${fmtPhone(link.user.phone)})` : ""}
            </a>
            <button className={btn} onClick={() => setLink(null)}>
              Fechar
            </button>
          </div>
        </div>
      ) : null}

      <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
        <input
          aria-label="Buscar por nome, e-mail, celular ou pessoa"
          placeholder="Buscar por nome, e-mail, celular ou pessoa"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="min-h-12 w-full rounded-xl border-2 border-input bg-card px-3"
        />
        <select
          aria-label="Agrupar por"
          value={by}
          onChange={(e) => {
            setBy(e.target.value as UserGroupBy);
            setOpenG({});
          }}
          className="min-h-12 rounded-xl border-2 border-input bg-card px-3 font-bold"
        >
          <option value="situacao">Agrupar por situação</option>
          <option value="mes">Agrupar por mês de cadastro</option>
          <option value="nenhum">Sem grupos</option>
        </select>
        <div className="flex gap-2">
          <button className={btn} onClick={() => setAll(true)}>
            Abrir tudo
          </button>
          <button className={btn} onClick={() => setAll(false)}>
            Fechar tudo
          </button>
        </div>
      </div>
      <p className="text-muted-foreground">{users.length} usuário(s)</p>

      {groups.map((g, gi) => (
        <Fold
          key={g.key}
          title={`${g.title} (${g.items.length})`}
          open={gOpen(g.key, gi)}
          onToggle={() => setOpenG({ ...openG, [g.key]: !gOpen(g.key, gi) })}
        >
          {g.items.map((u) => {
            const open = !!openU[u.id];
            const total = Object.values(u.counts).reduce((a, b) => a + b, 0);
            return (
              <Fold
                key={u.id}
                danger={u.blocked}
                open={open}
                onToggle={() => setOpenU({ ...openU, [u.id]: !open })}
                title={
                  <span className="flex flex-wrap items-center gap-2">
                    {u.name ?? "Sem nome"}
                    {u.isAdmin ? (
                      <span className="rounded bg-primary px-2 text-sm text-primary-foreground">
                        admin
                      </span>
                    ) : null}
                    {u.blocked ? (
                      <span className="rounded bg-destructive px-2 text-sm text-destructive-foreground">
                        bloqueado
                      </span>
                    ) : null}
                    {u.people.length ? (
                      <span className="rounded bg-muted px-2 text-sm">
                        +{u.people.length} pessoa(s)
                      </span>
                    ) : null}
                  </span>
                }
                sub={`${u.email ?? "sem e-mail"} · último acesso ${fmt(u.lastSignIn)} · ${total} registro(s)`}
              >
                <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
                  <div>
                    <dt className="text-sm text-muted-foreground">E-mail</dt>
                    <dd className="break-all font-semibold">{u.email ?? "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-sm text-muted-foreground">Celular</dt>
                    <dd className="font-semibold">{fmtPhone(u.phone) ?? "não informado"}</dd>
                  </div>
                  <div>
                    <dt className="text-sm text-muted-foreground">Contato do SOS</dt>
                    <dd className="font-semibold">
                      {u.emergencyName || u.emergencyPhone
                        ? `${u.emergencyName ?? ""} ${fmtPhone(u.emergencyPhone) ?? ""}`
                        : "não cadastrado"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-muted-foreground">Pessoas na conta</dt>
                    <dd className="font-semibold">
                      {u.people.length
                        ? u.people
                            .map((p) => `${p.name}${p.relation ? ` (${p.relation})` : ""}`)
                            .join(", ")
                        : "só a titular"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-muted-foreground">Datas</dt>
                    <dd>
                      Criado {fmt(u.createdAt)} · acesso {fmt(u.lastSignIn)} · última ação{" "}
                      {fmt(u.lastAction)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-muted-foreground">Registros</dt>
                    <dd>
                      {(Object.keys(u.counts) as UsageTable[])
                        .filter((k) => u.counts[k])
                        .map((k) => `${u.counts[k]} ${COUNT_LABEL[k]}`)
                        .join(" · ") || "nenhum"}
                    </dd>
                  </div>
                </dl>
                <div className="flex flex-wrap gap-2">
                  {!u.isAdmin ? (
                    <button disabled={busy === u.id} onClick={() => void toggle(u)} className={btn}>
                      {u.blocked ? (
                        <Unlock className="size-5" aria-hidden />
                      ) : (
                        <Lock className="size-5" aria-hidden />
                      )}
                      {u.blocked ? "Desbloquear" : "Bloquear"}
                    </button>
                  ) : null}
                  <button
                    disabled={busy === u.id}
                    onClick={() => void newPassword(u)}
                    className={btn}
                  >
                    <KeyRound className="size-5" aria-hidden /> Resetar senha
                  </button>
                  {u.phone ? (
                    <>
                      <a className={btn} href={telLink(u.phone)}>
                        <Phone className="size-5" aria-hidden /> Ligar
                      </a>
                      <a
                        className={btn}
                        href={whatsappLink(u.phone, "Olá! Aqui é do Cuidar+.")}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <MessageCircle className="size-5" aria-hidden /> WhatsApp
                      </a>
                    </>
                  ) : null}
                  <button className={btn} onClick={() => setHist({ ...hist, [u.id]: !hist[u.id] })}>
                    <History className="size-5" aria-hidden />
                    {hist[u.id] ? "Esconder histórico" : "Ver histórico"}
                  </button>
                </div>
                {hist[u.id] ? <UserHistory userId={u.id} /> : null}
              </Fold>
            );
          })}
        </Fold>
      ))}
    </div>
  );
}

function Meter({
  label,
  value,
  max,
  unit,
}: {
  label: string;
  value: number;
  max: number;
  unit: string;
}) {
  const pct = Math.min(100, (value / max) * 100);
  const tone = pct >= 80 ? "bg-destructive" : pct >= 50 ? "bg-yellow-500" : "bg-green-600";
  return (
    <div className="space-y-1 rounded-xl border-2 bg-card p-4">
      <p className="flex flex-wrap items-baseline justify-between gap-2">
        <b className="text-lg">{label}</b>
        <span className="tabular-nums">
          {value.toLocaleString("pt-BR")} de {max.toLocaleString("pt-BR")} {unit} (
          {pct < 1 ? pct.toFixed(2) : pct.toFixed(0)}%)
        </span>
      </p>
      <div
        className="h-4 overflow-hidden rounded-full bg-muted"
        role="img"
        aria-label={`${pct.toFixed(1)}% usado`}
      >
        <div className={`h-full ${tone}`} style={{ width: `${Math.max(pct, 1)}%` }} />
      </div>
    </div>
  );
}

const TABLE_LABEL: Record<string, string> = {
  medications: "Remédios cadastrados",
  dose_logs: "Respostas de remédio",
  symptom_logs: "Sintomas (Como estou)",
  vital_signs: "Medições",
  appointments: "Consultas",
  activities: "Exercícios e encontros",
  emergency_contacts: "Contatos da família",
  people: "Pessoas extras",
  app_logs: "Registro de ações e erros",
  profiles: "Perfis",
  health_profiles: "Fichas de saúde",
};

function Uso() {
  const fn = useServerFn(adminUsage);
  const q = useQuery({ queryKey: ["admin-usage"], queryFn: () => fn(), refetchInterval: 300000 });
  const [open, setOpen] = useState<Record<string, boolean>>({ hist: true });
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorBox>Não consegui carregar o uso.</ErrorBox>;
  const d = q.data;
  const t = (k: string) => open[k] ?? false;
  const flip = (k: string) => setOpen({ ...open, [k]: !t(k) });
  const chart = (key: "newUsers" | "actions" | "errors", color: string) => (
    <div className="h-44">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={d.daily.map((x) => ({ ...x, label: x.day.slice(8, 10) + "/" + x.day.slice(5, 7) }))}
        >
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={4} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={30} />
          <Bar dataKey={key} fill={color} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
  const sum = (k: "newUsers" | "actions" | "errors" | "sos") =>
    d.daily.reduce((a, x) => a + x[k], 0);
  return (
    <div className="space-y-4">
      <Meter label="Banco de dados (estimado)" value={d.totalMb} max={d.limitMb} unit="MB" />
      <Meter
        label="Usuários ativos nos últimos 30 dias"
        value={d.activeMonth}
        max={d.limitActive}
        unit=""
      />
      <div className="rounded-xl border-2 bg-card p-4 text-base">
        <p>
          <b>{d.users}</b> conta(s) no total. Limites de referência do plano gratuito do banco
          (Supabase Free): 500 MB e 50.000 usuários ativos por mês.
        </p>
        <p className="mt-1 text-muted-foreground">
          No Lovable Free, o app usa uma cota mensal de 20 créditos de Cloud. O consumo exato só
          aparece no editor do Lovable, em Cloud → Usage. Se a cota acabar, o backend pode pausar
          até o dia 1º. O tamanho do banco aqui é uma estimativa pelo número de registros.
        </p>
      </div>

      <Fold
        title="Últimos 30 dias"
        sub={`${sum("newUsers")} cadastro(s) · ${sum("actions")} ação(ões) · ${sum("sos")} SOS · ${sum("errors")} erro(s)`}
        open={t("hist")}
        onToggle={() => flip("hist")}
      >
        <p className="font-bold">Novos cadastros por dia</p>
        {chart("newUsers", "#1b62d6")}
        <p className="font-bold">Ações dos usuários por dia</p>
        {chart("actions", "#1a8d3e")}
        <p className="font-bold">Erros por dia</p>
        {chart("errors", "#dc2626")}
      </Fold>

      <Fold
        title="O que mais fazem no app (30 dias)"
        sub={d.topActions[0] ? `Mais comum: ${d.topActions[0].message}` : "Nada ainda"}
        open={t("top")}
        onToggle={() => flip("top")}
      >
        <ul className="space-y-1">
          {d.topActions.map((a) => (
            <li key={a.message} className="flex justify-between gap-2 border-b py-1">
              <span>{a.message}</span>
              <b className="tabular-nums">{a.n}</b>
            </li>
          ))}
        </ul>
      </Fold>

      <Fold
        title="Ocupação por parte do app"
        sub={`${d.tables.reduce((a, x) => a + x.rows, 0).toLocaleString("pt-BR")} registro(s) no total`}
        open={t("tab")}
        onToggle={() => flip("tab")}
      >
        <table className="w-full text-left">
          <thead>
            <tr className="border-b">
              <th className="py-1">Parte</th>
              <th className="py-1 text-right">Registros</th>
              <th className="py-1 text-right">≈ MB</th>
            </tr>
          </thead>
          <tbody>
            {d.tables.map((x) => (
              <tr key={x.table} className="border-b">
                <td className="py-1">{TABLE_LABEL[x.table] ?? x.table}</td>
                <td className="py-1 text-right tabular-nums">{x.rows.toLocaleString("pt-BR")}</td>
                <td className="py-1 text-right tabular-nums">{x.mb.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Fold>
    </div>
  );
}

const STATUSES = ["novo", "vendo", "resolvido"];

function Registros({ kind }: { kind: "avisos" | "acoes" }) {
  const s = Route.useSearch();
  const navigate = Route.useNavigate();
  const qc = useQueryClient();
  const [openDays, setOpenDays] = useState<Record<string, boolean>>({});
  const levels = kind === "avisos" ? ["user_report", "error", "warn"] : ["info"];
  const logs = useQuery({
    queryKey: ["logs", kind, s.level, s.from],
    queryFn: async () => {
      let q = supabase
        .from("app_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500);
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
  const days: { day: string; items: NonNullable<typeof logs.data> }[] = [];
  for (const l of logs.data ?? []) {
    const day = new Date(new Date(l.created_at).getTime() - 3 * 3600000).toISOString().slice(0, 10);
    const g = days.find((d) => d.day === day);
    if (g) g.items.push(l);
    else days.push({ day, items: [l] });
  }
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
        <div className="space-y-3">
          {logs.data?.length === 0 ? <p>Nada por aqui.</p> : null}
          <div className="flex gap-2">
            <button
              className="press min-h-12 rounded-xl border-2 px-3 font-bold"
              onClick={() => setOpenDays(Object.fromEntries(days.map((d) => [d.day, true])))}
            >
              Abrir tudo
            </button>
            <button
              className="press min-h-12 rounded-xl border-2 px-3 font-bold"
              onClick={() => setOpenDays(Object.fromEntries(days.map((d) => [d.day, false])))}
            >
              Fechar tudo
            </button>
          </div>
          {days.map((g, gi) => (
            <Fold
              key={g.day}
              title={`${g.day.split("-").reverse().join("/")} — ${g.items.length} registro(s)`}
              sub={
                kind === "avisos"
                  ? `${g.items.filter((x) => x.status === "novo").length} novo(s)`
                  : undefined
              }
              open={openDays[g.day] ?? gi === 0}
              onToggle={() => setOpenDays({ ...openDays, [g.day]: !(openDays[g.day] ?? gi === 0) })}
            >
              <ul className="space-y-3">
                {g.items.map((l) => (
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
            </Fold>
          ))}
        </div>
      )}
    </div>
  );
}
