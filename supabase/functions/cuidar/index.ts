// Funções de servidor do Cuidar+ (Supabase Edge Function "cuidar").
// GET ?d=...  -> alarme do remédio em .ics (iPhone). Não lê o banco nem pede login.
// POST        -> gerência e "apagar minha conta". Confere o login aqui dentro; por isso
//                "Verify JWT" fica desligado no painel do Supabase.
// Publicar: gerar o arquivo único e colar em Supabase > Edge Functions > cuidar:
// npx esbuild supabase/functions/cuidar/index.ts --bundle --format=esm --charset=utf8 '--external:npm:*' --outfile=supabase/functions/cuidar/para-colar.js
import { createClient } from "npm:@supabase/supabase-js@2";
import { alarmIcs, decodeAlarm } from "../../../src/lib/phone-alarm.ts";

declare const Deno: {
  env: { get(k: string): string | undefined };
  serve(h: (r: Request) => Promise<Response> | Response): void;
};

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

/** Erro com texto que pode aparecer para a pessoa. */
class Aviso extends Error {}

/** Chave secreta que o próprio Supabase entrega à função (nova; a antiga acaba em 2027). */
function chaveSecreta(): string {
  try {
    const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}") as Record<string, string>;
    const nova = k["default"] ?? Object.values(k)[0];
    if (nova) return nova;
  } catch {
    /* usa a antiga */
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}

const sb = createClient(Deno.env.get("SUPABASE_URL") ?? "", chaveSecreta(), {
  auth: { persistSession: false, autoRefreshToken: false },
});

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function userIdOf(data: Record<string, unknown>): string {
  const id = data["userId"];
  if (typeof id !== "string" || !UUID.test(id)) throw new Aviso("Usuário inválido.");
  return id;
}

async function isAdmin(userId: string): Promise<boolean> {
  const { data } = await sb
    .from("user_roles")
    .select("id")
    .eq("user_id", userId)
    .eq("role", "admin")
    .maybeSingle();
  return !!data;
}

async function audit(actorId: string, message: string, extra: Record<string, string> = {}) {
  await sb.from("app_logs").insert({
    level: "info",
    message: `Admin: ${message}`,
    user_id: actorId,
    route: "/admin",
    extra,
  });
}

/** Tabelas de registros contadas na gerência. */
const USAGE_TABLES = [
  "medications",
  "dose_logs",
  "symptom_logs",
  "vital_signs",
  "appointments",
  "activities",
  "emergency_contacts",
  "people",
] as const;

/** Lê uma coluna de uma tabela inteira (em páginas), sem quebrar se a tabela não existir. */
async function column(table: string, col: string, max = 20000): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  for (let i = 0; i < max; i += 1000) {
    const { data, error } = await sb
      .from(table)
      .select(col)
      .range(i, i + 999);
    if (error || !data) break;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

/** Tamanho médio aproximado de uma linha (dados + índices), em bytes. */
const ROW_BYTES: Record<string, number> = {
  medications: 700,
  dose_logs: 260,
  symptom_logs: 450,
  vital_signs: 320,
  appointments: 900,
  activities: 320,
  emergency_contacts: 300,
  people: 450,
  app_logs: 1400,
  profiles: 400,
  health_profiles: 600,
};

const dk = (iso: string) => {
  const d = new Date(iso);
  // Dia de Brasília (UTC-3), sem depender do fuso do servidor.
  return new Date(d.getTime() - 3 * 3600000).toISOString().slice(0, 10);
};

type Handler = (me: string, data: Record<string, unknown>) => Promise<unknown>;

/** Só para administradores (conferido antes de chamar). */
const admin: Record<string, Handler> = {
  listUsers: async () => {
    const { data, error } = await sb.auth.admin.listUsers({ page: 1, perPage: 500 });
    if (error) throw new Aviso("Não consegui carregar os usuários.");
    const ids = data.users.map((u) => u.id);
    const [{ data: profiles }, { data: roles }, { data: health }, peopleRows, owners, acts] =
      await Promise.all([
        sb.from("profiles").select("id, full_name, emergency_name, emergency_phone").in("id", ids),
        sb.from("user_roles").select("user_id").eq("role", "admin"),
        sb.from("health_profiles").select("owner_id, phone").in("owner_id", ids),
        column("people", "owner_id, name, relation"),
        Promise.all(USAGE_TABLES.map((t) => column(t, "owner_id"))),
        sb
          .from("app_logs")
          .select("user_id, created_at")
          .eq("level", "info")
          .order("created_at", { ascending: false })
          .limit(5000),
      ]);
    const adminIds = new Set((roles ?? []).map((r) => r.user_id));
    const countOf = (t: number, id: string) =>
      (owners[t] ?? []).filter((r) => r["owner_id"] === id).length;
    return data.users
      .map((u) => {
        const p = profiles?.find((x) => x.id === u.id);
        const h = health?.find((x) => x.owner_id === u.id);
        const bannedUntil = (u as { banned_until?: string | null }).banned_until;
        return {
          id: u.id,
          email: u.email ?? null,
          name: p?.full_name ?? null,
          createdAt: u.created_at,
          lastSignIn: u.last_sign_in_at ?? null,
          blocked: !!bannedUntil && new Date(bannedUntil) > new Date(),
          isAdmin: adminIds.has(u.id),
          emergencyContact: !!p?.emergency_phone,
          phone: h?.phone ?? (u.phone || null),
          emergencyName: p?.emergency_name ?? null,
          emergencyPhone: p?.emergency_phone ?? null,
          people: peopleRows
            .filter((r) => r["owner_id"] === u.id)
            .map((r) => ({
              name: String(r["name"] ?? ""),
              relation: (r["relation"] as string) ?? null,
            })),
          counts: Object.fromEntries(USAGE_TABLES.map((t, i) => [t, countOf(i, u.id)])) as Record<
            string,
            number
          >,
          lastAction: acts.data?.find((a) => a.user_id === u.id)?.created_at ?? null,
        };
      })
      .sort((a, b) => (b.lastSignIn ?? b.createdAt).localeCompare(a.lastSignIn ?? a.createdAt));
  },
  setUserBlocked: async (me, data) => {
    const userId = userIdOf(data);
    const blocked = data["blocked"] === true;
    if (userId === me) throw new Aviso("Você não pode bloquear a si mesmo.");
    const { error } = await sb.auth.admin.updateUserById(userId, {
      ban_duration: blocked ? "876000h" : "none",
    });
    if (error) throw new Aviso("Não consegui mudar o bloqueio.");
    await audit(me, blocked ? "usuário bloqueado" : "usuário desbloqueado", {
      alvo: userId,
    });
    return { ok: true };
  },
  resetUserPassword: async (me, data) => {
    const userId = userIdOf(data);
    const redirectTo = String(data["redirectTo"] ?? "");
    const { data: u } = await sb.auth.admin.getUserById(userId);
    const email = u.user?.email;
    if (!email) throw new Aviso("Este usuário não tem e-mail.");
    const { data: link, error } = await sb.auth.admin.generateLink({
      type: "recovery",
      email,
      options: { redirectTo },
    });
    if (error) throw new Aviso("Não consegui gerar o link.");
    await audit(me, "link de nova senha gerado", { alvo: userId });
    return { link: link.properties?.action_link ?? null, email };
  },
  adminOverview: async () => {
    const { data } = await sb.auth.admin.listUsers({ page: 1, perPage: 500 });
    const users = data?.users ?? [];
    const weekAgo = Date.now() - 7 * 86400000;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const head = { count: "exact" as const, head: true };
    const [r1, r2, r3] = await Promise.all([
      sb.from("app_logs").select("id", head).eq("level", "user_report").eq("status", "novo"),
      sb.from("app_logs").select("id", head).eq("level", "error").eq("status", "novo"),
      sb
        .from("app_logs")
        .select("id", head)
        .eq("message", "Ação: SOS disparado")
        .gte("created_at", today.toISOString()),
    ]);
    const newReports = r1.count ?? 0;
    const newErrors = r2.count ?? 0;
    const sosToday = r3.count ?? 0;
    return {
      users: users.length,
      activeWeek: users.filter(
        (u) => u.last_sign_in_at && new Date(u.last_sign_in_at).getTime() > weekAgo,
      ).length,
      blocked: users.filter((u) => {
        const b = (u as { banned_until?: string | null }).banned_until;
        return !!b && new Date(b) > new Date();
      }).length,
      newReports,
      newErrors,
      sosToday,
    };
  },
  userHistory: async (_me, data) => {
    const { data: rows } = await sb
      .from("app_logs")
      .select("created_at, level, message, route")
      .eq("user_id", userIdOf(data))
      .order("created_at", { ascending: false })
      .limit(40);
    return rows ?? [];
  },
  adminUsage: async () => {
    const names = [...Object.keys(ROW_BYTES)];
    const counts = await Promise.all(
      names.map(async (t) => {
        const r = await sb.from(t).select("id", { count: "exact", head: true });
        return r.count ?? 0;
      }),
    );
    const tables = names
      .map((t, i) => ({
        table: t,
        rows: counts[i] ?? 0,
        mb: Math.round((((counts[i] ?? 0) * (ROW_BYTES[t] ?? 500)) / 1048576) * 100) / 100,
      }))
      .sort((a, b) => b.mb - a.mb);
    // Base vazia do Supabase (sistema, auth, extensões) ocupa cerca de 25 MB.
    const totalMb = Math.round((25 + tables.reduce((x, t) => x + t.mb, 0)) * 10) / 10;
    const { data: u } = await sb.auth.admin.listUsers({ page: 1, perPage: 1000 });
    const users = u?.users ?? [];
    const monthAgo = Date.now() - 30 * 86400000;
    const since = new Date(monthAgo).toISOString();
    const { data: logs } = await sb
      .from("app_logs")
      .select("created_at, level, message")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(20000);
    const days: {
      day: string;
      newUsers: number;
      actions: number;
      sos: number;
      errors: number;
    }[] = [];
    for (let i = 29; i >= 0; i--) {
      days.push({
        day: dk(new Date(Date.now() - i * 86400000).toISOString()),
        newUsers: 0,
        actions: 0,
        sos: 0,
        errors: 0,
      });
    }
    const byDay = new Map(days.map((d) => [d.day, d]));
    for (const x of users) {
      const d = byDay.get(dk(x.created_at));
      if (d) d.newUsers++;
    }
    const top = new Map<string, number>();
    for (const l of logs ?? []) {
      const d = byDay.get(dk(String(l["created_at"])));
      const msg = String(l["message"] ?? "");
      if (!d) continue;
      if (l["level"] === "error") d.errors++;
      else if (l["level"] === "info" && msg.startsWith("Ação:")) {
        d.actions++;
        if (msg === "Ação: SOS disparado") d.sos++;
        top.set(msg, (top.get(msg) ?? 0) + 1);
      }
    }
    return {
      tables,
      totalMb,
      limitMb: 500,
      users: users.length,
      activeMonth: users.filter(
        (x) => x.last_sign_in_at && new Date(x.last_sign_in_at).getTime() > monthAgo,
      ).length,
      limitActive: 50000,
      daily: days,
      topActions: [...top.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([message, n]) => ({ message: message.replace(/^Ação: /, ""), n })),
    };
  },
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method === "GET") {
    const a = decodeAlarm(new URL(req.url).searchParams.get("d"));
    if (!a) return new Response("Alarme inválido.", { status: 400, headers: cors });
    return new Response(alarmIcs(a), {
      headers: {
        ...cors,
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'inline; filename="cuidar-alarme.ics"',
        "Cache-Control": "no-store",
      },
    });
  }
  try {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
    const { data: u } = token ? await sb.auth.getUser(token) : { data: { user: null } };
    if (!u.user) return json({ error: "Entre de novo no Cuidar+." }, 401);
    const me = u.user.id;
    const { action, data = {} } = (await req.json()) as {
      action?: string;
      data?: Record<string, unknown>;
    };
    if (action === "ensureOwnerAdmin") return json({ result: { admin: await isAdmin(me) } });
    if (action === "deleteMyAccount") {
      const { error } = await sb.auth.admin.deleteUser(me);
      if (error) console.error(error);
      return json({ result: { ok: !error } });
    }
    const handler = action && Object.hasOwn(admin, action) ? admin[action] : undefined;
    if (!handler) return json({ error: "Pedido desconhecido." }, 400);
    if (!(await isAdmin(me))) return json({ error: "Acesso só para administradores." }, 403);
    return json({ result: await handler(me, data) });
  } catch (e) {
    if (e instanceof Aviso) return json({ error: e.message });
    console.error(e);
    return json({ error: "Não deu certo. Tente de novo." });
  }
});
