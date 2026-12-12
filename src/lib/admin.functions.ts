import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Gerência do Cuidar+ (somente o administrador).
// Todas as funções conferem no servidor se quem chama é admin — o botão escondido na tela não basta.

/** Único dono do sistema. Só esta conta, com e-mail confirmado, pode se tornar administradora. */
const OWNER_EMAIL = "daniel.abukater@gmail.com";

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function isAdmin(userId: string): Promise<boolean> {
  const sb = await admin();
  const { data } = await sb
    .from("user_roles")
    .select("id")
    .eq("user_id", userId)
    .eq("role", "admin")
    .maybeSingle();
  return !!data;
}

async function assertAdmin(userId: string) {
  if (!(await isAdmin(userId))) throw new Error("Acesso só para administradores.");
}

async function audit(actorId: string, message: string, extra: Record<string, string> = {}) {
  const sb = await admin();
  await sb.from("app_logs").insert({
    level: "info",
    message: `Admin: ${message}`,
    user_id: actorId,
    route: "/admin",
    extra,
  });
}

/** Garante o papel de admin para o dono (e só para ele). Retorna se quem chamou é admin. */
export const ensureOwnerAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (await isAdmin(context.userId)) return { admin: true };
    const sb = await admin();
    const { data } = await sb.auth.admin.getUserById(context.userId);
    const u = data.user;
    if (u?.email?.toLowerCase() === OWNER_EMAIL && u.email_confirmed_at) {
      await sb.from("user_roles").insert({ user_id: u.id, role: "admin" });
      await audit(u.id, "papel de administrador ativado para o dono");
      return { admin: true };
    }
    return { admin: false };
  });

export type AdminUser = {
  id: string;
  email: string | null;
  name: string | null;
  createdAt: string;
  lastSignIn: string | null;
  blocked: boolean;
  isAdmin: boolean;
  emergencyContact: boolean;
  /** Celular do próprio usuário (ficha do perfil). */
  phone: string | null;
  emergencyName: string | null;
  emergencyPhone: string | null;
  /** Pessoas extras da conta (filhos etc.). */
  people: { name: string; relation: string | null }[];
  /** Quantos registros a conta tem em cada parte. */
  counts: Record<UsageTable, number>;
  lastAction: string | null;
};

/** Tabelas de registros contadas na gerência. */
export const USAGE_TABLES = [
  "medications",
  "dose_logs",
  "symptom_logs",
  "vital_signs",
  "appointments",
  "activities",
  "emergency_contacts",
  "people",
] as const;
export type UsageTable = (typeof USAGE_TABLES)[number];

/** Lê uma coluna de uma tabela inteira (em páginas), sem quebrar se a tabela não existir. */
async function column(table: string, col: string, max = 20000): Promise<Record<string, unknown>[]> {
  const sb = (await admin()) as unknown as {
    from: (t: string) => {
      select: (c: string) => {
        range: (
          a: number,
          b: number,
        ) => Promise<{ data: Record<string, unknown>[] | null; error: unknown }>;
      };
    };
  };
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

export const listUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminUser[]> => {
    await assertAdmin(context.userId);
    const sb = await admin();
    const { data, error } = await sb.auth.admin.listUsers({ page: 1, perPage: 500 });
    if (error) throw new Error("Não consegui carregar os usuários.");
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
            UsageTable,
            number
          >,
          lastAction: acts.data?.find((a) => a.user_id === u.id)?.created_at ?? null,
        };
      })
      .sort((a, b) => (b.lastSignIn ?? b.createdAt).localeCompare(a.lastSignIn ?? a.createdAt));
  });

export const setUserBlocked = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ userId: z.string().uuid(), blocked: z.boolean() }))
  .handler(async ({ context, data }) => {
    await assertAdmin(context.userId);
    if (data.userId === context.userId) throw new Error("Você não pode bloquear a si mesmo.");
    const sb = await admin();
    const { error } = await sb.auth.admin.updateUserById(data.userId, {
      ban_duration: data.blocked ? "876000h" : "none",
    });
    if (error) throw new Error("Não consegui mudar o bloqueio.");
    await audit(context.userId, data.blocked ? "usuário bloqueado" : "usuário desbloqueado", {
      alvo: data.userId,
    });
    return { ok: true };
  });

/**
 * Gera um link para a pessoa criar uma senha nova.
 * O admin pode mandar o link pelo WhatsApp (o idoso nem precisa abrir e-mail),
 * e o Supabase também envia o e-mail de recuperação.
 */
export const resetUserPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ userId: z.string().uuid(), redirectTo: z.string().url() }))
  .handler(async ({ context, data }) => {
    await assertAdmin(context.userId);
    const sb = await admin();
    const { data: u } = await sb.auth.admin.getUserById(data.userId);
    const email = u.user?.email;
    if (!email) throw new Error("Este usuário não tem e-mail.");
    const { data: link, error } = await sb.auth.admin.generateLink({
      type: "recovery",
      email,
      options: { redirectTo: data.redirectTo },
    });
    if (error) throw new Error("Não consegui gerar o link.");
    await sb.auth.resetPasswordForEmail(email, { redirectTo: data.redirectTo });
    await audit(context.userId, "link de nova senha gerado", { alvo: data.userId });
    return { link: link.properties?.action_link ?? null, email };
  });

export type AdminOverview = {
  users: number;
  activeWeek: number;
  blocked: number;
  newReports: number;
  newErrors: number;
  sosToday: number;
};

export const adminOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminOverview> => {
    await assertAdmin(context.userId);
    const sb = await admin();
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
  });

/** Últimas ações de um usuário (para abrir na ficha dele). */
export const userHistory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ userId: z.string().uuid() }))
  .handler(async ({ context, data }) => {
    await assertAdmin(context.userId);
    const sb = await admin();
    const { data: rows } = await sb
      .from("app_logs")
      .select("created_at, level, message, route")
      .eq("user_id", data.userId)
      .order("created_at", { ascending: false })
      .limit(40);
    return rows ?? [];
  });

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

export type AdminUsage = {
  tables: { table: string; rows: number; mb: number }[];
  totalMb: number;
  /** Referências do plano gratuito (Supabase Free): banco 500 MB, 50.000 usuários ativos/mês. */
  limitMb: number;
  users: number;
  activeMonth: number;
  limitActive: number;
  daily: { day: string; newUsers: number; actions: number; sos: number; errors: number }[];
  topActions: { message: string; n: number }[];
};

const dk = (iso: string) => {
  const d = new Date(iso);
  // Dia de Brasília (UTC-3), sem depender do fuso do servidor.
  return new Date(d.getTime() - 3 * 3600000).toISOString().slice(0, 10);
};

/** Ocupação do app (registros e tamanho estimado) x limite, e histórico dos últimos 30 dias. */
export const adminUsage = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminUsage> => {
    await assertAdmin(context.userId);
    const sb = (await admin()) as unknown as {
      from: (t: string) => {
        select: (
          c: string,
          o?: { count: "exact"; head: boolean },
        ) => Promise<{ count: number | null }> & {
          gte: (
            c: string,
            v: string,
          ) => {
            order: (
              c: string,
              o: { ascending: boolean },
            ) => {
              limit: (n: number) => Promise<{ data: Record<string, unknown>[] | null }>;
            };
          };
        };
      };
      auth: {
        admin: {
          listUsers: (o: { page: number; perPage: number }) => Promise<{
            data: { users: { created_at: string; last_sign_in_at?: string | null }[] };
          }>;
        };
      };
    };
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
    const days: AdminUsage["daily"] = [];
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
  });
