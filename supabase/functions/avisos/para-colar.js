// supabase/functions/avisos/index.ts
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
function stockDaysLeft(med, day = /* @__PURE__ */ new Date()) {
  if (med.stock == null || med.frequency.type === "as_needed") return void 0;
  const perDay = Math.max(1, allTimes({ ...med, startDate: "0000-01-01", endDate: null }, day).length) * med.pills;
  return Math.floor(med.stock / perDay);
}
var LOW_STOCK_DAYS = 5;

// src/lib/push-due.ts
var PUSH_KINDS = ["consultas", "vacinas", "estoque"];
var PUSH_LEVELS = ["discreto", "pessoa", "completo"];
function cleanLevels(v) {
  const o = v && typeof v === "object" ? v : {};
  return Object.fromEntries(
    PUSH_KINDS.flatMap((k) => {
      const l = PUSH_LEVELS.find((x) => x === o[k]);
      return l ? [[k, l]] : [];
    })
  );
}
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
var br = (t) => t.slice(0, 5).replace(":", "h");
var mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
var near = (min) => min >= 15 && min <= 120;
var short = (t) => t.length > 160 ? `${t.slice(0, 157).trimEnd()}…` : t;
var withWho = (who, t) => who ? `${who}: ${t.charAt(0).toLowerCase()}${t.slice(1)}` : t;
var sentence = (...parts) => parts.map((x) => x?.trim().replace(/\.$/, "")).filter(Boolean).map((x) => `${x}.`).join(" ");
var joined = (...parts) => parts.map((x) => x?.trim()).filter(Boolean).join(", ");
function byWho(list, level) {
  if (level === "discreto") return list.length ? [list] : [];
  const m = /* @__PURE__ */ new Map();
  for (const x of list) m.set(x.who ?? "", [...m.get(x.who ?? "") ?? [], x]);
  return [...m.values()];
}
function lowStock(meds, today) {
  const noon = /* @__PURE__ */ new Date(`${today}T12:00:00`);
  return meds.flatMap((m) => {
    if (m.active === false || today < m.startDate || m.endDate && today > m.endDate) return [];
    const left = stockDaysLeft(m, noon);
    if (left === void 0 || left > LOW_STOCK_DAYS) return [];
    if (m.endDate && addDays(today, left) > m.endDate) return [];
    return [
      { m, who: m.who, left, keys: left <= 1 ? [`e:${m.id}:5`, `e:${m.id}:1`] : [`e:${m.id}:5`] }
    ];
  });
}
var lowStockKeys = (meds, today) => lowStock(meds, today).flatMap((x) => x.keys);
var SEE = "Toque para ver no Cuidar+.";
var lasts = (n) => n <= 0 ? "não dá para um dia inteiro" : `dá para ${n} ${n === 1 ? "dia" : "dias"}`;
function dueNow(i) {
  const { day, time } = localParts(i.now, i.tz);
  const tomorrow = addDays(day, 1);
  const eve = time >= "18:00" && time < "21:00";
  const morning = time >= "09:00" && time < "12:00";
  const level = (k) => i.levels?.[k] ?? "discreto";
  const out = [];
  if (i.kinds.includes("consultas")) {
    const l = level("consultas");
    for (const a of i.appts) {
      const at = new Date(a.starts_at);
      const w = localParts(at, i.tz);
      const wait = (at.getTime() - i.now.getTime()) / 6e4;
      const add = (tag, when) => out.push({
        keys: [`c:${a.id}:${at.toISOString()}:${tag}`],
        title: withWho(l === "discreto" ? "" : a.who, `Consulta ${when} às ${br(w.time)}`),
        body: l === "completo" && short(sentence(joined(a.doctor, a.specialty), a.place)) || SEE,
        url: "consultas"
      });
      if (near(wait) && at.getTime() - new Date(a.created_at).getTime() > 2 * 36e5)
        add("2h", "hoje");
      else if (eve && w.day === tomorrow) add("v", "amanhã");
    }
  }
  if (i.kinds.includes("vacinas")) {
    const l = level("vacinas");
    const add = (all, tag, title, body = SEE) => {
      for (const list of byWho(all, l)) {
        const time1 = list.length === 1 && l === "completo" ? list[0]?.due_time : null;
        const what = list.map((v) => joined(v.name, v.dose?.toLowerCase())).join("; ");
        const places = [...new Set(list.map((v) => v.place?.trim()).filter(Boolean))].join("; ");
        out.push({
          keys: list.map((v) => `v:${v.id}:${v.due_on}:${v.due_time ?? ""}:${tag}`),
          title: withWho(
            l === "discreto" ? "" : list[0]?.who,
            tag === "v" && time1 ? `${title} às ${br(time1)}` : title
          ),
          body: l === "completo" && what ? short(sentence(what, tag === "r" ? "Tomou? Toque para responder" : places)) : body,
          url: "vacinas"
        });
      }
    };
    const on = (d) => i.vaccines.filter((v) => v.due_on === d);
    if (eve) add(on(tomorrow), "v", "Vacina marcada para amanhã");
    const today = on(day);
    for (const v of today)
      if (v.due_time && near(mins(v.due_time) - mins(time)))
        add([v], "2h", `Vacina hoje às ${br(v.due_time)}`);
    if (time >= "08:00" && time < "11:00")
      add(
        today.filter((v) => !v.due_time),
        "d",
        "Vacina marcada para hoje"
      );
    if (morning)
      add(
        on(addDays(day, -1)),
        "r",
        "Vacina de ontem ficou sem resposta",
        "Tomou? Toque para responder."
      );
  }
  if (i.kinds.includes("estoque") && morning) {
    const l = level("estoque");
    for (const list of byWho(lowStock(i.meds, day), l))
      out.push({
        keys: list.flatMap((x) => x.keys),
        title: withWho(
          l === "discreto" ? "" : list[0]?.who,
          list.length > 1 && l !== "discreto" ? "Remédios acabando" : "Remédio acabando"
        ),
        body: l === "completo" ? short(
          sentence(
            list.map((x) => `${`${x.m.name} ${x.m.dosage}`.trim()}: ${lasts(x.left)}`).join("; ")
          )
        ) : "Toque para ver qual é e quanto falta.",
        url: "remedios?v=lista"
      });
  }
  return out;
}
function sampleDue(kind, level, who) {
  const now = /* @__PURE__ */ new Date(kind === "estoque" ? "2027-01-04T13:00:00Z" : "2027-01-04T21:00:00Z");
  const [due] = dueNow({
    now,
    tz: "America/Sao_Paulo",
    kinds: [kind],
    levels: { [kind]: level },
    appts: [
      {
        id: "x",
        starts_at: "2027-01-05T17:00:00Z",
        created_at: "2026-12-01T12:00:00Z",
        who,
        doctor: "Dr. Carlos Souza",
        specialty: "pediatra",
        place: "Clínica Sol"
      }
    ],
    vaccines: [
      {
        id: "x",
        due_on: "2027-01-05",
        due_time: "09:00",
        who,
        name: "Febre amarela",
        dose: "Reforço",
        place: "Posto Central"
      }
    ],
    meds: [
      {
        id: "x",
        who,
        name: "Losartana",
        dosage: "50 mg",
        pills: 1,
        times: ["08:00"],
        frequency: { type: "daily" },
        startDate: "2026-01-01",
        stock: 5
      }
    ]
  });
  if (!due) throw new Error("exemplo sem aviso");
  return due;
}

// src/lib/web-push.ts
var enc = (s) => new TextEncoder().encode(s);
function b64uDecode(s) {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
function b64u(b) {
  let s = "";
  for (const x of b instanceof Uint8Array ? b : new Uint8Array(b)) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function join(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
async function hkdf(salt, ikm, info, len) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, len * 8)
  );
}
var EC = { name: "ECDH", namedCurve: "P-256" };
async function encryptPush(text, to, fixed) {
  const theirs = b64uDecode(to.p256dh);
  const pub = await crypto.subtle.importKey("raw", theirs, EC, false, []);
  const keys = fixed?.keys ?? await crypto.subtle.generateKey(EC, true, ["deriveBits"]);
  const ours = new Uint8Array(await crypto.subtle.exportKey("raw", keys.publicKey));
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const secret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "ECDH", public: pub }, keys.privateKey, 256)
  );
  const ikm = await hkdf(
    b64uDecode(to.auth),
    secret,
    join(enc("WebPush: info\0"), theirs, ours),
    32
  );
  const cek = await hkdf(salt, ikm, enc("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc("Content-Encoding: nonce\0"), 12);
  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const body = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce },
    aes,
    join(enc(text), new Uint8Array([2]))
  );
  return join(salt, new Uint8Array([0, 0, 16, 0, ours.length]), ours, new Uint8Array(body));
}
async function newVapid() {
  const k = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify"
  ]);
  return {
    publicKey: b64u(await crypto.subtle.exportKey("raw", k.publicKey)),
    privateJwk: await crypto.subtle.exportKey("jwk", k.privateKey)
  };
}
async function vapidHeader(endpoint, v, sub, nowMs = Date.now()) {
  const part = (o) => b64u(enc(JSON.stringify(o)));
  const head = `${part({ typ: "JWT", alg: "ES256" })}.${part({
    aud: new URL(endpoint).origin,
    exp: Math.floor(nowMs / 1e3) + 12 * 3600,
    sub
  })}`;
  const key = await crypto.subtle.importKey(
    "jwk",
    v.privateJwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc(head));
  return `vapid t=${head}.${b64u(sig)}, k=${v.publicKey}`;
}
function pushHostOk(endpoint) {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && !u.port && !u.username && (u.hostname === "fcm.googleapis.com" || /\.(push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/.test(u.hostname));
  } catch {
    return false;
  }
}
function targetOk(t) {
  try {
    return t.endpoint.length < 2e3 && pushHostOk(t.endpoint) && b64uDecode(t.p256dh).length === 65 && b64uDecode(t.auth).length === 16;
  } catch {
    return false;
  }
}

// supabase/functions/avisos/index.ts
var SITE = "https://danielabukater-oss.github.io/meu-cuidado-di-rio/";
var cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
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
async function config() {
  const read = async () => {
    const { data, error } = await sb.from("push_config").select("*").eq("id", 1).single();
    if (error) throw error;
    return data;
  };
  const c = await read();
  if (c.public_key) return c;
  const v = await newVapid();
  await sb.from("push_config").update({ public_key: v.publicKey, private_jwk: v.privateJwk }).eq("id", 1).is("public_key", null);
  return read();
}
var vapidOf = (c) => ({
  publicKey: c.public_key ?? "",
  privateJwk: c.private_jwk ?? {}
});
async function send(s, m, v) {
  try {
    const r = await fetch(s.endpoint, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(1e4),
      headers: {
        Authorization: await vapidHeader(s.endpoint, v, SITE),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: "7200",
        Urgency: "high"
      },
      body: await encryptPush(JSON.stringify(m), s)
    });
    if (r.ok) return "ok";
    if (r.status === 404 || r.status === 410) {
      await sb.from("push_subs").delete().eq("id", s.id);
      return "sumiu";
    }
    console.error("aviso recusado", r.status, new URL(s.endpoint).hostname);
  } catch (e) {
    console.error("aviso falhou", e instanceof Error ? e.name : "erro");
  }
  return "falhou";
}
async function access(user, owner) {
  if (user === owner) return { any: true, meds: true, appts: true };
  const { data } = await sb.from("care_links").select("role, can_meds, can_appointments").eq("owner_id", owner).eq("member_id", user);
  const l = data ?? [];
  const adm = l.some((x) => x.role === "administrador");
  return {
    any: l.length > 0,
    meds: adm || l.some((x) => x.can_meds),
    appts: adm || l.some((x) => x.can_appointments)
  };
}
var personOf = (r) => r.person_id ?? "eu";
var toMed = (r) => ({
  id: r.id,
  name: r.name,
  dosage: r.dosage ?? "",
  pills: Number(r.pills) || 1,
  times: r.times ?? [],
  frequency: r.frequency ?? { type: "daily" },
  startDate: r.start_date,
  endDate: r.end_date,
  stock: r.stock == null ? null : Number(r.stock),
  active: r.active
});
async function load(owner, now) {
  const day = (n) => new Date(now.getTime() + n * 864e5).toISOString();
  const [a, v, m, p, t] = await Promise.all([
    sb.from("appointments").select("id, person_id, starts_at, created_at, doctor, specialty, place").eq("owner_id", owner).gte("starts_at", now.toISOString()).lte("starts_at", day(2)),
    sb.from("vaccines").select("id, person_id, due_on, due_time, name, dose, place").eq("owner_id", owner).eq("status", "marcada").gte("due_on", day(-2).slice(0, 10)).lte("due_on", day(2).slice(0, 10)),
    sb.from("medications").select(
      "id, person_id, name, dosage, times, frequency, pills, start_date, end_date, stock, active"
    ).eq("owner_id", owner).not("stock", "is", null),
    sb.from("people").select("id, name").eq("owner_id", owner),
    sb.from("profiles").select("full_name").eq("id", owner).maybeSingle()
  ]);
  const error = a.error ?? v.error ?? m.error ?? p.error ?? t.error;
  if (error) throw error;
  const names = new Map([
    ["eu", String(t.data?.full_name ?? "")],
    ...(p.data ?? []).map((x) => [String(x["id"]), String(x["name"])])
  ]);
  const tag = (x, r) => ({
    ...x,
    person: personOf(r),
    who: (names.get(personOf(r)) ?? "").trim().split(/\s+/)[0] ?? ""
  });
  return {
    appts: (a.data ?? []).map((r) => tag(r, r)),
    vaccines: (v.data ?? []).map((r) => tag(r, r)),
    meds: (m.data ?? []).map((r) => tag(toMed(r), r))
  };
}
async function runOne(s, v, now, cache) {
  const can = await access(s.user_id, s.owner_id);
  if (!can.any) {
    await sb.from("push_subs").delete().eq("id", s.id);
    return 0;
  }
  const got = cache.get(s.owner_id) ?? load(s.owner_id, now);
  cache.set(s.owner_id, got);
  const d = await got;
  const mine = (x) => !s.skip.includes(x.person);
  const data = {
    appts: can.appts ? d.appts.filter(mine) : [],
    vaccines: d.vaccines.filter(mine),
    meds: can.meds ? d.meds.filter(mine) : []
  };
  const low = new Set(lowStockKeys(data.meds, localParts(now, s.tz).day));
  const { data: old } = await sb.from("push_sent").select("key").eq("sub_id", s.id).like("key", "e:%");
  const again = (old ?? []).map((x) => String(x["key"])).filter((k) => !low.has(k));
  if (again.length) await sb.from("push_sent").delete().eq("sub_id", s.id).in("key", again);
  let n = 0;
  for (const x of dueNow({
    now,
    tz: s.tz,
    kinds: s.kinds,
    levels: cleanLevels(s.levels),
    ...data
  })) {
    const { data: fresh, error } = await sb.from("push_sent").upsert(
      x.keys.map((key) => ({ sub_id: s.id, key })),
      { onConflict: "sub_id,key", ignoreDuplicates: true }
    ).select("key");
    if (error) throw error;
    const keys = (fresh ?? []).map((k) => String(k["key"]));
    if (!keys.length) continue;
    const r = await send(s, { t: x.title, b: x.body, u: x.url, k: x.keys[0] ?? "aviso" }, v);
    if (r === "ok") n++;
    else if (r === "falhou") await sb.from("push_sent").delete().eq("sub_id", s.id).in("key", keys);
    else break;
  }
  return n;
}
async function run() {
  const now = /* @__PURE__ */ new Date();
  const v = vapidOf(await config());
  const { data, error } = await sb.from("push_subs").select("*").limit(1e3);
  if (error) throw error;
  const subs = data ?? [];
  const cache = /* @__PURE__ */ new Map();
  let sent = 0;
  for (let i = 0; i < subs.length; i += 10) {
    const r = await Promise.allSettled(subs.slice(i, i + 10).map((s) => runOne(s, v, now, cache)));
    for (const x of r)
      if (x.status === "fulfilled") sent += x.value;
      else console.error("celular pulado", x.reason);
  }
  await sb.from("push_sent").delete().not("key", "like", "e:%").lt("sent_at", new Date(now.getTime() - 30 * 864e5).toISOString());
  return { celulares: subs.length, enviados: sent };
}
var str = (v) => typeof v === "string" ? v : "";
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const c = await config();
    if (req.method === "GET") return json({ key: c.public_key });
    const { action, data = {} } = await req.json();
    if (action === "rodar") {
      if (req.headers.get("x-avisos-chave") !== c.cron_key) return json({ error: "Não." }, 403);
      return json({ result: await run() });
    }
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
    const { data: u } = token ? await sb.auth.getUser(token) : { data: { user: null } };
    if (!u.user) return json({ error: "Entre de novo no Cuidar+." }, 401);
    const me = u.user.id;
    const endpoint = str(data["endpoint"]);
    if (action === "ligar") {
      const t = { endpoint, p256dh: str(data["p256dh"]), auth: str(data["auth"]) };
      if (!targetOk(t)) return json({ error: "Este navegador não recebe avisos." });
      const owner = str(data["owner"]) || me;
      if (owner !== me && !(await access(me, owner)).any)
        return json({ error: "Este cadastro não está mais compartilhado com você." });
      const list = Array.isArray(data["kinds"]) ? data["kinds"] : [];
      const skip = Array.isArray(data["skip"]) ? data["skip"] : [];
      const row = {
        ...t,
        user_id: me,
        owner_id: owner,
        kinds: PUSH_KINDS.filter((k) => list.includes(k)),
        levels: cleanLevels(data["levels"]),
        skip: skip.filter((x) => typeof x === "string" && x.length <= 40).slice(0, 10),
        tz: str(data["tz"]).slice(0, 60) || "America/Sao_Paulo"
      };
      await sb.from("push_subs").delete().eq("endpoint", endpoint).neq("user_id", me);
      const { error } = await sb.from("push_subs").upsert(row, { onConflict: "endpoint" });
      if (error) throw error;
      const { data: all } = await sb.from("push_subs").select("id").eq("user_id", me).order("created_at", { ascending: false });
      const extra = (all ?? []).slice(10).map((x) => String(x["id"]));
      if (extra.length) await sb.from("push_subs").delete().in("id", extra);
      return json({ result: { ok: true } });
    }
    if (action === "desligar") {
      await sb.from("push_subs").delete().eq("endpoint", endpoint).eq("user_id", me);
      return json({ result: { ok: true } });
    }
    if (action === "testar") {
      const { data: s } = await sb.from("push_subs").select("*").eq("endpoint", endpoint).eq("user_id", me).maybeSingle();
      if (!s) return json({ error: "Os avisos não estão ligados neste celular." });
      const kind = PUSH_KINDS.find((k) => s.kinds.includes(k)) ?? "consultas";
      const x = sampleDue(kind, cleanLevels(s.levels)[kind] ?? "discreto", "Ana");
      const r = await send(
        s,
        { t: `Teste. ${x.title}`, b: x.body, u: "app", k: "teste" },
        vapidOf(c)
      );
      return r === "ok" ? json({ result: { ok: true } }) : json({ error: "O aviso não saiu. Desligue, ligue de novo e tente outra vez." });
    }
    return json({ error: "Pedido desconhecido." }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "Não deu certo. Tente de novo." });
  }
});
