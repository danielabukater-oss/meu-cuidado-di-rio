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
  await sb
    .from("app_logs")
    .insert({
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
};

export const listUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminUser[]> => {
    await assertAdmin(context.userId);
    const sb = await admin();
    const { data, error } = await sb.auth.admin.listUsers({ page: 1, perPage: 500 });
    if (error) throw new Error("Não consegui carregar os usuários.");
    const ids = data.users.map((u) => u.id);
    const [{ data: profiles }, { data: roles }] = await Promise.all([
      sb.from("profiles").select("id, full_name, emergency_phone").in("id", ids),
      sb.from("user_roles").select("user_id").eq("role", "admin"),
    ]);
    const adminIds = new Set((roles ?? []).map((r) => r.user_id));
    return data.users
      .map((u) => {
        const p = profiles?.find((x) => x.id === u.id);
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
