// supabase/functions/zap/index.ts
import { createClient } from "npm:@supabase/supabase-js@2";

// src/lib/med-schedule.ts
var pad = (n) => String(n).padStart(2, "0");
var dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function addDays(key, days) {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(y ?? 2e3, (m ?? 1) - 1, d ?? 1);
  dt.setDate(dt.getDate() + days);
  return dayKey(dt);
}
function sinceOf(f) {
  const d = f?.desde;
  return d && typeof d === "object" ? d : {};
}
function removedOf(f) {
  const x = f?.fora;
  return Array.isArray(x) ? x.filter((k) => typeof k === "string") : [];
}
function timesForDay(med, day) {
  const since = sinceOf(med.frequency);
  const key = dayKey(day);
  const removed = removedOf(med.frequency);
  return allTimes(med, day).filter((t) => {
    const k = `${key}T${t}`;
    return (!since[t] || k >= since[t]) && !removed.includes(k);
  });
}
function allTimes(med, day) {
  if (med.active === false) return [];
  const key = dayKey(day);
  if (key < med.startDate) return [];
  if (med.endDate && key > med.endDate) return [];
  const f = med.frequency;
  if (f.type === "as_needed") return [];
  if (f.type === "weekdays" && !f.days.includes(day.getDay())) return [];
  if (f.type === "interval") {
    const [h0, m0] = f.firstTime.split(":").map(Number);
    const out = [];
    const step = Math.max(1, Math.round(f.everyHours));
    for (let h = h0 ?? 0; h < 24; h += step) out.push(`${pad(h)}:${pad(m0 ?? 0)}`);
    return out;
  }
  return [...new Set(med.times)].sort();
}

// src/lib/push-due.ts
function localParts(at, tz) {
  let f;
  const o = {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  };
  try {
    f = new Intl.DateTimeFormat("en-CA", { ...o, timeZone: tz });
  } catch {
    f = new Intl.DateTimeFormat("en-CA", { ...o, timeZone: "America/Sao_Paulo" });
  }
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value]));
  return { day: `${p["year"]}-${p["month"]}-${p["day"]}`, time: `${p["hour"]}:${p["minute"]}` };
}

// src/lib/zap-late.ts
var ZAP_WAITS = [15, 30, 60, 120];
var ZAP_WAIT = 30;
var WINDOW_MIN = 120;
var SNOOZE_MIN = 15;
function cleanZapKey(v) {
  const near = /api\s*key\D{0,12}(\d{4,12})/i.exec(v)?.[1];
  const d = near ?? v.replace(/\s/g, "");
  return /^\d{4,12}$/.test(d) ? d : "";
}
var minutes = (k) => Date.parse(`${k}:00Z`) / 6e4;
function lateDoses(i) {
  const today = i.local.slice(0, 10);
  const logs = new Map(i.logs.map((l) => [`${l.medicationId}|${l.scheduledFor}`, l]));
  const out = [];
  for (const day of [addDays(today, -1), today])
    for (const m of i.meds)
      for (const t of timesForDay(m, /* @__PURE__ */ new Date(`${day}T12:00:00`))) {
        const at = `${day}T${t}`;
        const log = logs.get(`${m.id}|${at}`);
        if (log && log.status !== "snoozed" && log.status !== "missed") continue;
        let due = minutes(at);
        if (log?.status === "snoozed" && log.recordedAt)
          due = Math.max(due, minutes(i.toLocal(log.recordedAt)) + SNOOZE_MIN);
        const late = minutes(i.local) - due;
        if (late < i.wait || late > i.wait + WINDOW_MIN) continue;
        out.push({
          key: `${m.id}:${at}`,
          person: m.person,
          who: m.who,
          at,
          med: `${m.name}${m.dosage && !/não informada/.test(m.dosage) ? `, ${m.dosage}` : ""}`
        });
      }
  return out.sort((a, b) => a.at.localeCompare(b.at) || a.who.localeCompare(b.who, "pt-BR"));
}
var br = (t) => t.slice(11, 16).replace(/^0/, "").replace(":00", "h").replace(":", "h");
var clip = (t, n) => t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
function zapText(list2, site) {
  const people = /* @__PURE__ */ new Map();
  for (const x of list2.slice(0, 15)) people.set(x.person, [...people.get(x.person) ?? [], x]);
  const blocks = [...people.values()].map((l) => {
    const times = [...new Set(l.map((x) => x.at))].map(
      (at) => [`🕐 ${br(at)}`, ...l.filter((x) => x.at === at).map((x) => `💊 ${clip(x.med, 90)}`)].join(
        "\n"
      )
    );
    return `👤 *${l[0]?.who || "Sem nome"}*
${times.join("\n")}`;
  });
  const more = list2.length > 15 ? `

E mais ${list2.length - 15} no app.` : "";
  return `⏰ *Remédio atrasado*

${blocks.join("\n\n")}${more}

Ninguém marcou que tomou.
Já tomou? Marque no Cuidar+: ${site}remedios?v=agenda`;
}
var zapSample = (site) => `✅ *Teste do Cuidar+*
Este número vai receber avisos assim:

${zapText(
  [
    {
      key: "x",
      person: "x",
      who: "Ana",
      at: "2027-01-01T08:00",
      med: "Remédio de exemplo, 10 ml"
    }
  ],
  site
)}`;
function zapResult(status, body) {
  if (/api\s*key[^.<]{0,40}(invalid|incorrect|wrong)|(invalid|wrong) api\s*key/i.test(body))
    return "chave";
  const ok = status >= 200 && status < 300 && /queued|message sent/i.test(body);
  return ok && !/\berror\b|too many/i.test(body) ? "ok" : "falhou";
}

// supabase/functions/zap/index.ts
var SITE = "https://danielabukater-oss.github.io/meu-cuidado-di-rio/";
var MAX = 5;
var cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
var json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...cors, "Content-Type": "application/json" }
});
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
var FIRST = { wait_min: ZAP_WAIT, tz: "America/Sao_Paulo" };
async function send(c, text) {
  const q = new URLSearchParams({ phone: `55${c.phone}`, text, apikey: c.apikey ?? "" });
  for (let turn = 1; ; turn++) {
    let status = 0;
    try {
      const r = await fetch(`https://api.callmebot.com/whatsapp.php?${q.toString()}`, {
        signal: AbortSignal.timeout(2e4)
      });
      status = r.status;
      const out = zapResult(status, (await r.text()).replaceAll(text, ""));
      if (out === "ok") return out;
      console.error("zap recusado", status, out);
      if (out === "chave") return out;
    } catch (e) {
      console.error("zap falhou", e instanceof Error ? e.name : "erro");
    }
    if (turn > 1 || status !== 403 && status < 500) return "falhou";
    await new Promise((ok) => setTimeout(ok, 6e3));
  }
}
async function canMeds(user, owner) {
  if (user === owner) return true;
  const { data } = await sb.from("care_links").select("role, can_meds").eq("owner_id", owner).eq("member_id", user);
  return (data ?? []).some((l) => l["role"] === "administrador" || l["can_meds"] === true);
}
async function meds(owner) {
  const [m, p, t] = await Promise.all([
    sb.from("medications").select("id, person_id, name, dosage, times, frequency, pills, start_date, end_date").eq("owner_id", owner).eq("active", true),
    sb.from("people").select("id, name").eq("owner_id", owner),
    sb.from("profiles").select("full_name").eq("id", owner).maybeSingle()
  ]);
  const error = m.error ?? p.error ?? t.error;
  if (error) throw error;
  const names = new Map([
    ["eu", String(t.data?.full_name ?? "")],
    ...(p.data ?? []).map((x) => [String(x["id"]), String(x["name"])])
  ]);
  return (m.data ?? []).map((r) => {
    const person = r["person_id"] ?? "eu";
    return {
      id: String(r["id"]),
      name: String(r["name"]),
      dosage: String(r["dosage"] ?? ""),
      pills: Number(r["pills"]) || 1,
      times: r["times"] ?? [],
      frequency: r["frequency"] ?? { type: "daily" },
      startDate: String(r["start_date"]),
      endDate: r["end_date"],
      active: true,
      person,
      who: (names.get(person) ?? "").trim().split(/\s+/)[0] ?? ""
    };
  });
}
async function claim(contact, keys) {
  const { data: fresh, error } = await sb.from("zap_sent").upsert(
    keys.map((key) => ({ contact_id: contact, key })),
    { onConflict: "contact_id,key", ignoreDuplicates: true }
  ).select("key");
  if (error) throw error;
  const mine = (fresh ?? []).map((x) => String(x["key"]));
  const rest = keys.filter((k) => !mine.includes(k));
  if (!rest.length) return mine;
  const { data: old } = await sb.from("zap_sent").select("key, tries").eq("contact_id", contact).eq("ok", false).lt("tries", 3).in("key", rest);
  for (const x of old ?? []) {
    const tries = Number(x["tries"]);
    const { data: got } = await sb.from("zap_sent").update({ tries: tries + 1 }).eq("contact_id", contact).eq("key", String(x["key"])).eq("ok", false).eq("tries", tries).select("key");
    if (got?.length) mine.push(String(x["key"]));
  }
  return mine;
}
async function runOwner(owner, contacts, now) {
  const { data: cfg, error: e1 } = await sb.from("zap_config").select("*").eq("owner_id", owner).maybeSingle();
  if (e1) throw e1;
  const c = { ...FIRST, ...cfg ?? {} };
  const toLocal = (d) => {
    const p = localParts(d, c.tz);
    return `${p.day}T${p.time}`;
  };
  const local = toLocal(now);
  const { data: l, error: e2 } = await sb.from("dose_logs").select("medication_id, scheduled_for, status, recorded_at").eq("owner_id", owner).gte("scheduled_for", `${addDays(local.slice(0, 10), -1)}T00:00`).lte("scheduled_for", `${local.slice(0, 10)}T23:59`).limit(1e3);
  if (e2) throw e2;
  const late = lateDoses({
    local,
    wait: c.wait_min,
    meds: await meds(owner),
    logs: (l ?? []).map((x) => ({
      medicationId: String(x["medication_id"]),
      scheduledFor: String(x["scheduled_for"]),
      status: x["status"],
      recordedAt: x["recorded_at"]
    })),
    toLocal: (iso) => toLocal(new Date(iso))
  });
  let n = 0;
  for (const to of contacts) {
    const since = toLocal(new Date(to.created_at));
    const mine = late.filter((x) => to.people.includes(x.person) && x.at >= since);
    if (!mine.length) continue;
    const keys = await claim(
      to.id,
      mine.map((x) => x.key)
    );
    const list2 = mine.filter((x) => keys.includes(x.key));
    if (!list2.length) continue;
    const r = await send(to, zapText(list2, SITE));
    if (r === "ok") {
      n++;
      await sb.from("zap_sent").update({ ok: true }).eq("contact_id", to.id).in("key", keys);
    } else if (r === "chave")
      await sb.from("zap_contacts").update({ bad_key: true }).eq("id", to.id);
  }
  return n;
}
async function run() {
  const now = /* @__PURE__ */ new Date();
  const { data, error } = await sb.from("zap_contacts").select("*").not("apikey", "is", null).eq("bad_key", false).limit(1e3);
  if (error) throw error;
  const by = /* @__PURE__ */ new Map();
  for (const c of data ?? []) by.set(c.owner_id, [...by.get(c.owner_id) ?? [], c]);
  const all = [...by.entries()];
  let sent = 0;
  for (let i = 0; i < all.length; i += 10) {
    const r = await Promise.allSettled(all.slice(i, i + 10).map(([o, l]) => runOwner(o, l, now)));
    for (const x of r)
      if (x.status === "fulfilled") sent += x.value;
      else console.error("conta pulada", x.reason);
  }
  await sb.from("zap_sent").delete().lt("sent_at", new Date(now.getTime() - 7 * 864e5).toISOString());
  return { contas: all.length, enviados: sent };
}
var str = (v) => typeof v === "string" ? v.trim() : "";
async function list(owner) {
  const [a, b] = await Promise.all([
    sb.from("zap_contacts").select("*").eq("owner_id", owner).order("created_at"),
    sb.from("zap_config").select("*").eq("owner_id", owner).maybeSingle()
  ]);
  if (a.error ?? b.error) throw a.error ?? b.error;
  const c = { ...FIRST, ...b.data ?? {} };
  return {
    wait: c.wait_min,
    contacts: (a.data ?? []).map((x) => ({
      id: x.id,
      name: x.name,
      phone: x.phone,
      people: x.people,
      state: !x.apikey ? "falta" : x.bad_key ? "recusada" : "ok"
    }))
  };
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Não." }, 405);
  try {
    const { action, data = {} } = await req.json();
    if (action === "rodar") {
      const { data: k } = await sb.from("push_config").select("cron_key").eq("id", 1).single();
      if (!k?.cron_key || req.headers.get("x-avisos-chave") !== k.cron_key)
        return json({ error: "Não." }, 403);
      return json({ result: await run() });
    }
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
    const { data: u } = token ? await sb.auth.getUser(token) : { data: { user: null } };
    if (!u.user) return json({ error: "Entre de novo no Cuidar+." }, 401);
    const owner = str(data["owner"]) || u.user.id;
    if (!await canMeds(u.user.id, owner))
      return json({ error: "Este cadastro não está mais compartilhado com você." });
    const id = str(data["id"]);
    if (action === "salvar") {
      const phone = str(data["phone"]).replace(/\D/g, "");
      const name = str(data["name"]).slice(0, 40);
      if (name.length < 2 || !/^[1-9]\d{9,10}$/.test(phone))
        return json({ error: "Confira o nome e o celular com DDD." });
      const row = { name, phone };
      if (Array.isArray(data["people"]))
        row["people"] = data["people"].filter((x) => typeof x === "string" && x.length <= 40).slice(0, 10);
      const { data: all } = await sb.from("zap_contacts").select("*").eq("owner_id", owner);
      const old = (all ?? []).find((x) => x.id === id);
      if ((all ?? []).some((x) => x.phone === phone && x.id !== id))
        return json({ error: "Este celular já está na lista." });
      if (id && !old) return json({ error: "Este número não está mais na lista." });
      if (!old && (all ?? []).length >= MAX)
        return json({ error: `São até ${MAX} números. Tire um para pôr outro.` });
      const key = cleanZapKey(str(data["key"]));
      if (str(data["key"]) && !key) return json({ error: "A chave tem só números. Confira." });
      if (key || old && old.phone !== phone)
        Object.assign(row, { apikey: key || null, bad_key: false });
      const { error } = old ? await sb.from("zap_contacts").update(row).eq("id", id).eq("owner_id", owner) : await sb.from("zap_contacts").insert({ ...row, owner_id: owner });
      if (error) throw error;
    } else if (action === "ajustar") {
      const wait = Number(data["wait"]);
      const { error } = await sb.from("zap_config").upsert({
        owner_id: owner,
        wait_min: ZAP_WAITS.find((w) => w === wait) ?? ZAP_WAIT,
        tz: str(data["tz"]).slice(0, 60) || FIRST.tz
      });
      if (error) throw error;
    } else if (action === "apagar") {
      const { error } = await sb.from("zap_contacts").delete().eq("id", id).eq("owner_id", owner);
      if (error) throw error;
    } else if (action === "testar") {
      const { data: c } = await sb.from("zap_contacts").select("*").eq("id", id).eq("owner_id", owner).maybeSingle();
      const to = c;
      if (!to?.apikey) return json({ error: "Falta a chave deste número." });
      if (to.tested_at && Date.now() - Date.parse(to.tested_at) < 6e4)
        return json({ error: "Espere 1 minuto para testar de novo." });
      await sb.from("zap_contacts").update({ tested_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", id);
      const r = await send(to, zapSample(SITE));
      if (r !== "falhou")
        await sb.from("zap_contacts").update({ bad_key: r === "chave" }).eq("id", id);
      if (r === "falhou")
        return json({ error: "O CallMeBot não respondeu agora. Tente de novo daqui a pouco." });
    } else if (action !== "listar") return json({ error: "Pedido desconhecido." }, 400);
    return json({ result: await list(owner) });
  } catch (e) {
    console.error(e);
    return json({ error: "Não deu certo. Tente de novo." });
  }
});
