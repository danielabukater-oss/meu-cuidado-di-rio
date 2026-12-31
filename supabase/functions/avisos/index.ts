// Avisos no celular (Supabase Edge Function "avisos"). "Verify JWT" desligado: confere aqui dentro.
// GET                -> chave pública, para o navegador se inscrever.
// POST com login     -> ligar, desligar e testar o aviso neste celular.
// POST com a chave   -> "rodar", chamado pelo banco a cada 15 minutos (ver a migração dos avisos).
// Publicar: gerar o arquivo único e enviar como index.ts:
// npx esbuild supabase/functions/avisos/index.ts --bundle --format=esm --charset=utf8 '--external:npm:*' --outfile=supabase/functions/avisos/para-colar.js
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  PUSH_KINDS,
  cleanLevels,
  dueNow,
  localParts,
  lowStockKeys,
  sampleDue,
  type DueAppt,
  type DueMed,
  type DueVaccine,
} from "../../../src/lib/push-due.ts";
import type { Frequency } from "../../../src/lib/med-schedule.ts";
import {
  encryptPush,
  newVapid,
  targetOk,
  vapidHeader,
  type PushTarget,
  type Vapid,
} from "../../../src/lib/web-push.ts";

declare const Deno: {
  env: { get(k: string): string | undefined };
  serve(h: (r: Request) => Promise<Response> | Response): void;
};

const SITE = "https://danielabukater-oss.github.io/meu-cuidado-di-rio/";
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

type Config = { cron_key: string; public_key: string | null; private_jwk: JsonWebKey | null };
async function config(): Promise<Config> {
  const read = async () => {
    const { data, error } = await sb.from("push_config").select("*").eq("id", 1).single();
    if (error) throw error;
    return data as Config;
  };
  const c = await read();
  if (c.public_key) return c;
  const v = await newVapid();
  // Duas chamadas juntas: vale a primeira que gravar.
  await sb
    .from("push_config")
    .update({ public_key: v.publicKey, private_jwk: v.privateJwk })
    .eq("id", 1)
    .is("public_key", null);
  return read();
}
const vapidOf = (c: Config): Vapid => ({
  publicKey: c.public_key ?? "",
  privateJwk: c.private_jwk ?? {},
});

type Sub = PushTarget & {
  id: string;
  user_id: string;
  owner_id: string;
  kinds: string[];
  levels: unknown;
  skip: string[];
  tz: string;
};
type Msg = { t: string; b: string; u: string; k: string };

/** "sumiu": a pessoa tirou a permissão ou o app; o celular sai da lista. */
async function send(s: Sub, m: Msg, v: Vapid): Promise<"ok" | "sumiu" | "falhou"> {
  try {
    const r = await fetch(s.endpoint, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: await vapidHeader(s.endpoint, v, SITE),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: "7200",
        Urgency: "high",
      },
      body: await encryptPush(JSON.stringify(m), s),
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

/** O que a conta pode ver no cadastro (mesma regra de can_access). */
async function access(user: string, owner: string) {
  if (user === owner) return { any: true, meds: true, appts: true };
  const { data } = await sb
    .from("care_links")
    .select("role, can_meds, can_appointments")
    .eq("owner_id", owner)
    .eq("member_id", user);
  const l = (data ?? []) as { role: string; can_meds: boolean; can_appointments: boolean }[];
  const adm = l.some((x) => x.role === "administrador");
  return {
    any: l.length > 0,
    meds: adm || l.some((x) => x.can_meds),
    appts: adm || l.some((x) => x.can_appointments),
  };
}

/** Quem não tem person_id é a titular. */
type Owned = { person_id: string | null };
const personOf = (r: Owned) => r.person_id ?? "eu";
type MedRow = Owned & {
  id: string;
  name: string;
  dosage: string | null;
  times: string[] | null;
  frequency: Frequency | null;
  pills: number | string | null;
  start_date: string;
  end_date: string | null;
  stock: number | string | null;
  active: boolean;
};
const toMed = (r: MedRow): DueMed => ({
  id: r.id,
  name: r.name,
  dosage: r.dosage ?? "",
  pills: Number(r.pills) || 1,
  times: r.times ?? [],
  frequency: r.frequency ?? { type: "daily" },
  startDate: r.start_date,
  endDate: r.end_date,
  stock: r.stock == null ? null : Number(r.stock),
  active: r.active,
});

async function load(owner: string, now: Date) {
  const day = (n: number) => new Date(now.getTime() + n * 86400000).toISOString();
  const [a, v, m, p, t] = await Promise.all([
    sb
      .from("appointments")
      .select("id, person_id, starts_at, created_at, doctor, specialty, place")
      .eq("owner_id", owner)
      .gte("starts_at", now.toISOString())
      .lte("starts_at", day(2)),
    sb
      .from("vaccines")
      .select("id, person_id, due_on, due_time, name, dose, place")
      .eq("owner_id", owner)
      .eq("status", "marcada")
      .gte("due_on", day(-2).slice(0, 10))
      .lte("due_on", day(2).slice(0, 10)),
    sb
      .from("medications")
      .select(
        "id, person_id, name, dosage, times, frequency, pills, start_date, end_date, stock, active",
      )
      .eq("owner_id", owner)
      .not("stock", "is", null),
    sb.from("people").select("id, name").eq("owner_id", owner),
    sb.from("profiles").select("full_name").eq("id", owner).maybeSingle(),
  ]);
  const error = a.error ?? v.error ?? m.error ?? p.error ?? t.error;
  if (error) throw error;
  const names = new Map<string, string>([
    ["eu", String(t.data?.full_name ?? "")],
    ...(p.data ?? []).map((x): [string, string] => [String(x["id"]), String(x["name"])]),
  ]);
  const tag = <T>(x: T, r: Owned) => ({
    ...x,
    person: personOf(r),
    who: (names.get(personOf(r)) ?? "").trim().split(/\s+/)[0] ?? "",
  });
  return {
    appts: ((a.data ?? []) as (DueAppt & Owned)[]).map((r) => tag(r, r)),
    vaccines: ((v.data ?? []) as (DueVaccine & Owned)[]).map((r) => tag(r, r)),
    meds: ((m.data ?? []) as MedRow[]).map((r) => tag(toMed(r), r)),
  };
}

async function runOne(s: Sub, v: Vapid, now: Date, cache: Map<string, ReturnType<typeof load>>) {
  const can = await access(s.user_id, s.owner_id);
  if (!can.any) {
    // Saiu do cadastro compartilhado: este celular não recebe mais nada dele.
    await sb.from("push_subs").delete().eq("id", s.id);
    return 0;
  }
  const got = cache.get(s.owner_id) ?? load(s.owner_id, now);
  cache.set(s.owner_id, got);
  const d = await got;
  const mine = (x: { person: string }) => !s.skip.includes(x.person);
  const data = {
    appts: can.appts ? d.appts.filter(mine) : [],
    vaccines: d.vaccines.filter(mine),
    meds: can.meds ? d.meds.filter(mine) : [],
  };
  // Repôs o estoque: esquece o aviso, para o próximo fim avisar de novo.
  const low = new Set(lowStockKeys(data.meds, localParts(now, s.tz).day));
  const { data: old } = await sb
    .from("push_sent")
    .select("key")
    .eq("sub_id", s.id)
    .like("key", "e:%");
  const again = (old ?? []).map((x) => String(x["key"])).filter((k) => !low.has(k));
  if (again.length) await sb.from("push_sent").delete().eq("sub_id", s.id).in("key", again);

  let n = 0;
  for (const x of dueNow({
    now,
    tz: s.tz,
    kinds: s.kinds,
    levels: cleanLevels(s.levels),
    ...data,
  })) {
    // Anota antes de mandar: duas passadas juntas não avisam em dobro.
    const { data: fresh, error } = await sb
      .from("push_sent")
      .upsert(
        x.keys.map((key) => ({ sub_id: s.id, key })),
        { onConflict: "sub_id,key", ignoreDuplicates: true },
      )
      .select("key");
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
  const now = new Date();
  const v = vapidOf(await config());
  const { data, error } = await sb.from("push_subs").select("*").limit(1000);
  if (error) throw error;
  const subs = (data ?? []) as Sub[];
  const cache = new Map<string, ReturnType<typeof load>>();
  let sent = 0;
  for (let i = 0; i < subs.length; i += 10) {
    const r = await Promise.allSettled(subs.slice(i, i + 10).map((s) => runOne(s, v, now, cache)));
    for (const x of r)
      if (x.status === "fulfilled") sent += x.value;
      else console.error("celular pulado", x.reason);
  }
  // Consulta e vacina antigas não voltam a avisar: a anotação velha pode sair.
  await sb
    .from("push_sent")
    .delete()
    .not("key", "like", "e:%")
    .lt("sent_at", new Date(now.getTime() - 30 * 86400000).toISOString());
  return { celulares: subs.length, enviados: sent };
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const c = await config();
    if (req.method === "GET") return json({ key: c.public_key });
    const { action, data = {} } = (await req.json()) as {
      action?: string;
      data?: Record<string, unknown>;
    };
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
        tz: str(data["tz"]).slice(0, 60) || "America/Sao_Paulo",
      };
      // Outra conta neste mesmo celular: o aviso passa a ser só de quem está agora.
      await sb.from("push_subs").delete().eq("endpoint", endpoint).neq("user_id", me);
      const { error } = await sb.from("push_subs").upsert(row, { onConflict: "endpoint" });
      if (error) throw error;
      const { data: all } = await sb
        .from("push_subs")
        .select("id")
        .eq("user_id", me)
        .order("created_at", { ascending: false });
      const extra = (all ?? []).slice(10).map((x) => String(x["id"]));
      if (extra.length) await sb.from("push_subs").delete().in("id", extra);
      return json({ result: { ok: true } });
    }
    if (action === "desligar") {
      await sb.from("push_subs").delete().eq("endpoint", endpoint).eq("user_id", me);
      return json({ result: { ok: true } });
    }
    if (action === "testar") {
      const { data: s } = await sb
        .from("push_subs")
        .select("*")
        .eq("endpoint", endpoint)
        .eq("user_id", me)
        .maybeSingle();
      if (!s) return json({ error: "Os avisos não estão ligados neste celular." });
      // O teste sai com o texto do primeiro tipo ligado, no nível escolhido.
      const kind = PUSH_KINDS.find((k) => (s as Sub).kinds.includes(k)) ?? "consultas";
      const x = sampleDue(kind, cleanLevels((s as Sub).levels)[kind] ?? "discreto", "Ana");
      const r = await send(
        s as Sub,
        { t: `Teste. ${x.title}`, b: x.body, u: "app", k: "teste" },
        vapidOf(c),
      );
      return r === "ok"
        ? json({ result: { ok: true } })
        : json({ error: "O aviso não saiu. Desligue, ligue de novo e tente outra vez." });
    }
    return json({ error: "Pedido desconhecido." }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "Não deu certo. Tente de novo." });
  }
});
