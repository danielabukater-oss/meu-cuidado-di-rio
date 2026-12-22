// supabase/functions/cuidar/index.ts
import { createClient } from "npm:@supabase/supabase-js@2";

// src/lib/phone-links.ts
var pad = (n) => String(n).padStart(2, "0");
function icsLocal(d) {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
}
function icsUtc(d) {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}
function esc(s) {
  return s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/([,;])/g, "\\$1");
}
function buildIcs(events, now = /* @__PURE__ */ new Date()) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Cuidar+//PT-BR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH"
  ];
  for (const e of events) {
    const end = new Date(e.start.getTime() + (e.durationMin ?? 15) * 6e4);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.uid}@cuidarmais`,
      `DTSTAMP:${icsUtc(now)}`,
      `DTSTART:${icsLocal(e.start)}`,
      `DTEND:${icsLocal(end)}`,
      `SUMMARY:${esc(e.title)}`
    );
    if (e.description) lines.push(`DESCRIPTION:${esc(e.description)}`);
    if (e.location) lines.push(`LOCATION:${esc(e.location)}`);
    if (e.rrule) lines.push(`RRULE:${e.rrule}`);
    for (const m of e.alarmsMin ?? [0]) {
      lines.push(
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `DESCRIPTION:${esc(e.title)}`,
        `TRIGGER:-PT${m}M`,
        "END:VALARM"
      );
    }
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

// src/lib/phone-alarm.ts
var unb64url = (s) => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};
function decodeAlarm(s) {
  if (!s || s.length > 4e3) return null;
  try {
    const a = JSON.parse(unb64url(s));
    const ok = typeof a.title === "string" && a.title.length <= 200 && typeof a.details === "string" && a.details.length <= 600 && typeof a.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(a.day) && Array.isArray(a.times) && a.times.length > 0 && a.times.length <= 24 && a.times.every((t) => typeof t === "string" && /^\d{2}:\d{2}$/.test(t)) && typeof a.rrule === "string" && /^FREQ=(DAILY|WEEKLY)[A-Z0-9=;,]*$/.test(a.rrule) && typeof a.uid === "string" && /^[\w-]{1,80}$/.test(a.uid);
    return ok ? a : null;
  } catch {
    return null;
  }
}
function alarmIcsEvents(a) {
  const [y, m, d] = a.day.split("-").map(Number);
  return a.times.map((t) => {
    const [h, mi] = t.split(":").map(Number);
    return {
      uid: `${a.uid}-${t.replace(":", "")}`,
      title: a.title,
      description: a.details,
      start: new Date(y ?? 2e3, (m ?? 1) - 1, d ?? 1, h ?? 8, mi ?? 0),
      durationMin: 10,
      rrule: a.rrule,
      alarmsMin: [0]
    };
  });
}
var alarmIcs = (a, now = /* @__PURE__ */ new Date()) => buildIcs(alarmIcsEvents(a), now);

// supabase/functions/cuidar/index.ts
var cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
};
var json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...cors, "Content-Type": "application/json" }
});
var Aviso = class extends Error {
};
function chaveSecreta() {
  try {
    const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    const nova = k["default"] ?? Object.values(k)[0];
    if (nova) return nova;
  } catch {
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}
var sb = createClient(Deno.env.get("SUPABASE_URL") ?? "", chaveSecreta(), {
  auth: { persistSession: false, autoRefreshToken: false }
});
var UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function userIdOf(data) {
  const id = data["userId"];
  if (typeof id !== "string" || !UUID.test(id)) throw new Aviso("Usuário inválido.");
  return id;
}
async function isAdmin(userId) {
  const { data } = await sb.from("user_roles").select("id").eq("user_id", userId).eq("role", "admin").maybeSingle();
  return !!data;
}
async function audit(actorId, message, extra = {}) {
  await sb.from("app_logs").insert({
    level: "info",
    message: `Admin: ${message}`,
    user_id: actorId,
    route: "/admin",
    extra
  });
}
var USAGE_TABLES = [
  "medications",
  "dose_logs",
  "symptom_logs",
  "vital_signs",
  "appointments",
  "activities",
  "emergency_contacts",
  "people"
];
async function column(table, col, max = 2e4) {
  const out = [];
  for (let i = 0; i < max; i += 1e3) {
    const { data, error } = await sb.from(table).select(col).range(i, i + 999);
    if (error || !data) break;
    out.push(...data);
    if (data.length < 1e3) break;
  }
  return out;
}
var ROW_BYTES = {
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
  health_profiles: 600
};
var dk = (iso) => {
  const d = new Date(iso);
  return new Date(d.getTime() - 3 * 36e5).toISOString().slice(0, 10);
};
var admin = {
  listUsers: async () => {
    const { data, error } = await sb.auth.admin.listUsers({ page: 1, perPage: 500 });
    if (error) throw new Aviso("Não consegui carregar os usuários.");
    const ids = data.users.map((u) => u.id);
    const [{ data: profiles }, { data: roles }, { data: health }, peopleRows, owners, acts] = await Promise.all([
      sb.from("profiles").select("id, full_name, emergency_name, emergency_phone").in("id", ids),
      sb.from("user_roles").select("user_id").eq("role", "admin"),
      sb.from("health_profiles").select("owner_id, phone").in("owner_id", ids),
      column("people", "owner_id, name, relation"),
      Promise.all(USAGE_TABLES.map((t) => column(t, "owner_id"))),
      sb.from("app_logs").select("user_id, created_at").eq("level", "info").order("created_at", { ascending: false }).limit(5e3)
    ]);
    const adminIds = new Set((roles ?? []).map((r) => r.user_id));
    const countOf = (t, id) => (owners[t] ?? []).filter((r) => r["owner_id"] === id).length;
    return data.users.map((u) => {
      const p = profiles?.find((x) => x.id === u.id);
      const h = health?.find((x) => x.owner_id === u.id);
      const bannedUntil = u.banned_until;
      return {
        id: u.id,
        email: u.email ?? null,
        name: p?.full_name ?? null,
        createdAt: u.created_at,
        lastSignIn: u.last_sign_in_at ?? null,
        blocked: !!bannedUntil && new Date(bannedUntil) > /* @__PURE__ */ new Date(),
        isAdmin: adminIds.has(u.id),
        emergencyContact: !!p?.emergency_phone,
        phone: h?.phone ?? (u.phone || null),
        emergencyName: p?.emergency_name ?? null,
        emergencyPhone: p?.emergency_phone ?? null,
        people: peopleRows.filter((r) => r["owner_id"] === u.id).map((r) => ({
          name: String(r["name"] ?? ""),
          relation: r["relation"] ?? null
        })),
        counts: Object.fromEntries(USAGE_TABLES.map((t, i) => [t, countOf(i, u.id)])),
        lastAction: acts.data?.find((a) => a.user_id === u.id)?.created_at ?? null
      };
    }).sort((a, b) => (b.lastSignIn ?? b.createdAt).localeCompare(a.lastSignIn ?? a.createdAt));
  },
  setUserBlocked: async (me, data) => {
    const userId = userIdOf(data);
    const blocked = data["blocked"] === true;
    if (userId === me) throw new Aviso("Você não pode bloquear a si mesmo.");
    const { error } = await sb.auth.admin.updateUserById(userId, {
      ban_duration: blocked ? "876000h" : "none"
    });
    if (error) throw new Aviso("Não consegui mudar o bloqueio.");
    await audit(me, blocked ? "usuário bloqueado" : "usuário desbloqueado", {
      alvo: userId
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
      options: { redirectTo }
    });
    if (error) throw new Aviso("Não consegui gerar o link.");
    await audit(me, "link de nova senha gerado", { alvo: userId });
    return { link: link.properties?.action_link ?? null, email };
  },
  adminOverview: async () => {
    const { data } = await sb.auth.admin.listUsers({ page: 1, perPage: 500 });
    const users = data?.users ?? [];
    const weekAgo = Date.now() - 7 * 864e5;
    const today = /* @__PURE__ */ new Date();
    today.setHours(0, 0, 0, 0);
    const head = { count: "exact", head: true };
    const [r1, r2, r3] = await Promise.all([
      sb.from("app_logs").select("id", head).eq("level", "user_report").eq("status", "novo"),
      sb.from("app_logs").select("id", head).eq("level", "error").eq("status", "novo"),
      sb.from("app_logs").select("id", head).eq("message", "Ação: SOS disparado").gte("created_at", today.toISOString())
    ]);
    const newReports = r1.count ?? 0;
    const newErrors = r2.count ?? 0;
    const sosToday = r3.count ?? 0;
    return {
      users: users.length,
      activeWeek: users.filter(
        (u) => u.last_sign_in_at && new Date(u.last_sign_in_at).getTime() > weekAgo
      ).length,
      blocked: users.filter((u) => {
        const b = u.banned_until;
        return !!b && new Date(b) > /* @__PURE__ */ new Date();
      }).length,
      newReports,
      newErrors,
      sosToday
    };
  },
  userHistory: async (_me, data) => {
    const { data: rows } = await sb.from("app_logs").select("created_at, level, message, route").eq("user_id", userIdOf(data)).order("created_at", { ascending: false }).limit(40);
    return rows ?? [];
  },
  adminUsage: async () => {
    const names = [...Object.keys(ROW_BYTES)];
    const counts = await Promise.all(
      names.map(async (t) => {
        const r = await sb.from(t).select("id", { count: "exact", head: true });
        return r.count ?? 0;
      })
    );
    const tables = names.map((t, i) => ({
      table: t,
      rows: counts[i] ?? 0,
      mb: Math.round((counts[i] ?? 0) * (ROW_BYTES[t] ?? 500) / 1048576 * 100) / 100
    })).sort((a, b) => b.mb - a.mb);
    const totalMb = Math.round((25 + tables.reduce((x, t) => x + t.mb, 0)) * 10) / 10;
    const { data: u } = await sb.auth.admin.listUsers({ page: 1, perPage: 1e3 });
    const users = u?.users ?? [];
    const monthAgo = Date.now() - 30 * 864e5;
    const since = new Date(monthAgo).toISOString();
    const { data: logs } = await sb.from("app_logs").select("created_at, level, message").gte("created_at", since).order("created_at", { ascending: false }).limit(2e4);
    const days = [];
    for (let i = 29; i >= 0; i--) {
      days.push({
        day: dk(new Date(Date.now() - i * 864e5).toISOString()),
        newUsers: 0,
        actions: 0,
        sos: 0,
        errors: 0
      });
    }
    const byDay = new Map(days.map((d) => [d.day, d]));
    for (const x of users) {
      const d = byDay.get(dk(x.created_at));
      if (d) d.newUsers++;
    }
    const top = /* @__PURE__ */ new Map();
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
        (x) => x.last_sign_in_at && new Date(x.last_sign_in_at).getTime() > monthAgo
      ).length,
      limitActive: 5e4,
      daily: days,
      topActions: [...top.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([message, n]) => ({ message: message.replace(/^Ação: /, ""), n }))
    };
  }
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
        "Cache-Control": "no-store"
      }
    });
  }
  try {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
    const { data: u } = token ? await sb.auth.getUser(token) : { data: { user: null } };
    if (!u.user) return json({ error: "Entre de novo no Cuidar+." }, 401);
    const me = u.user.id;
    const { action, data = {} } = await req.json();
    if (action === "ensureOwnerAdmin") return json({ result: { admin: await isAdmin(me) } });
    if (action === "deleteMyAccount") {
      const { error } = await sb.auth.admin.deleteUser(me);
      if (error) console.error(error);
      return json({ result: { ok: !error } });
    }
    const handler = action && Object.hasOwn(admin, action) ? admin[action] : void 0;
    if (!handler) return json({ error: "Pedido desconhecido." }, 400);
    if (!await isAdmin(me)) return json({ error: "Acesso só para administradores." }, 403);
    return json({ result: await handler(me, data) });
  } catch (e) {
    if (e instanceof Aviso) return json({ error: e.message });
    console.error(e);
    return json({ error: "Não deu certo. Tente de novo." });
  }
});
