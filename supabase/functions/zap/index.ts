// Aviso de remédio atrasado por WhatsApp, pelo CallMeBot (Supabase Edge Function "zap").
// "Verify JWT" desligado: confere aqui dentro.
// POST com login   -> cadastrar, mudar, apagar e testar quem recebe. A chave nunca volta ao app.
// POST com a chave -> "rodar", chamado pelo banco a cada 5 minutos (ver a migração do zap).
// Publicar: gerar o arquivo único e enviar como index.ts:
// npx esbuild supabase/functions/zap/index.ts --bundle --format=esm --charset=utf8 '--external:npm:*' --outfile=supabase/functions/zap/para-colar.js
import { createClient } from "npm:@supabase/supabase-js@2";
import { localParts } from "../../../src/lib/push-due.ts";
import { addDays, type DoseLog, type Frequency } from "../../../src/lib/med-schedule.ts";
import {
  ZAP_WAIT,
  ZAP_WAITS,
  cleanZapKey,
  lateDoses,
  zapResult,
  zapText,
  type ZapMed,
} from "../../../src/lib/zap-late.ts";

declare const Deno: {
  env: { get(k: string): string | undefined };
  serve(h: (r: Request) => Promise<Response> | Response): void;
};

const SITE = "https://danielabukater-oss.github.io/meu-cuidado-di-rio/";
const MAX = 5;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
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

type Contact = {
  id: string;
  owner_id: string;
  name: string;
  phone: string;
  apikey: string | null;
  people: string[];
  bad_key: boolean;
  tested_at: string | null;
  created_at: string;
};
type Config = { owner_id: string; wait_min: number; show_med: boolean; tz: string };
const FIRST = { wait_min: ZAP_WAIT, show_med: false, tz: "America/Sao_Paulo" };

async function send(c: Contact, text: string): Promise<"ok" | "chave" | "falhou"> {
  const q = new URLSearchParams({ phone: `55${c.phone}`, text, apikey: c.apikey ?? "" });
  for (let turn = 1; ; turn++) {
    let status = 0;
    try {
      const r = await fetch(`https://api.callmebot.com/whatsapp.php?${q.toString()}`, {
        signal: AbortSignal.timeout(20000),
      });
      status = r.status;
      const out = zapResult(status, (await r.text()).replaceAll(text, ""));
      if (out === "ok") return out;
      // Só a situação: a resposta do serviço repete o telefone e a mensagem.
      console.error("zap recusado", status, out);
      if (out === "chave") return out;
    } catch (e) {
      console.error("zap falhou", e instanceof Error ? e.name : "erro");
    }
    // Falha passageira do servidor deles: mais uma vez, na hora.
    if (turn > 1 || (status !== 403 && status < 500)) return "falhou";
    await new Promise((ok) => setTimeout(ok, 6000));
  }
}

/** Pode mexer em quem recebe: a titular e quem cuida junto dos remédios (regra de can_access). */
async function canMeds(user: string, owner: string): Promise<boolean> {
  if (user === owner) return true;
  const { data } = await sb
    .from("care_links")
    .select("role, can_meds")
    .eq("owner_id", owner)
    .eq("member_id", user);
  return (data ?? []).some((l) => l["role"] === "administrador" || l["can_meds"] === true);
}

async function meds(owner: string): Promise<ZapMed[]> {
  const [m, p, t] = await Promise.all([
    sb
      .from("medications")
      .select("id, person_id, name, dosage, times, frequency, pills, start_date, end_date")
      .eq("owner_id", owner)
      .eq("active", true),
    sb.from("people").select("id, name").eq("owner_id", owner),
    sb.from("profiles").select("full_name").eq("id", owner).maybeSingle(),
  ]);
  const error = m.error ?? p.error ?? t.error;
  if (error) throw error;
  const names = new Map<string, string>([
    ["eu", String(t.data?.full_name ?? "")],
    ...(p.data ?? []).map((x): [string, string] => [String(x["id"]), String(x["name"])]),
  ]);
  return (m.data ?? []).map((r) => {
    const person = (r["person_id"] as string | null) ?? "eu";
    return {
      id: String(r["id"]),
      name: String(r["name"]),
      dosage: String(r["dosage"] ?? ""),
      pills: Number(r["pills"]) || 1,
      times: (r["times"] as string[] | null) ?? [],
      frequency: (r["frequency"] as Frequency | null) ?? { type: "daily" },
      startDate: String(r["start_date"]),
      endDate: r["end_date"] as string | null,
      active: true,
      person,
      who: (names.get(person) ?? "").trim().split(/\s+/)[0] ?? "",
    };
  });
}

/** Anota antes de mandar: duas passadas juntas não avisam em dobro. Até 3 tentativas. */
async function claim(contact: string, keys: string[]): Promise<string[]> {
  const { data: fresh, error } = await sb
    .from("zap_sent")
    .upsert(
      keys.map((key) => ({ contact_id: contact, key })),
      { onConflict: "contact_id,key", ignoreDuplicates: true },
    )
    .select("key");
  if (error) throw error;
  const mine = (fresh ?? []).map((x) => String(x["key"]));
  const rest = keys.filter((k) => !mine.includes(k));
  if (!rest.length) return mine;
  const { data: old } = await sb
    .from("zap_sent")
    .select("key, tries")
    .eq("contact_id", contact)
    .eq("ok", false)
    .lt("tries", 3)
    .in("key", rest);
  for (const x of old ?? []) {
    const tries = Number(x["tries"]);
    const { data: got } = await sb
      .from("zap_sent")
      .update({ tries: tries + 1 })
      .eq("contact_id", contact)
      .eq("key", String(x["key"]))
      .eq("ok", false)
      .eq("tries", tries)
      .select("key");
    if (got?.length) mine.push(String(x["key"]));
  }
  return mine;
}

async function runOwner(owner: string, contacts: Contact[], now: Date): Promise<number> {
  const { data: cfg, error: e1 } = await sb
    .from("zap_config")
    .select("*")
    .eq("owner_id", owner)
    .maybeSingle();
  if (e1) throw e1;
  const c = { ...FIRST, ...((cfg ?? {}) as Partial<Config>) };
  const toLocal = (d: Date) => {
    const p = localParts(d, c.tz);
    return `${p.day}T${p.time}`;
  };
  const local = toLocal(now);
  const { data: l, error: e2 } = await sb
    .from("dose_logs")
    .select("medication_id, scheduled_for, status, recorded_at")
    .eq("owner_id", owner)
    .gte("scheduled_for", `${addDays(local.slice(0, 10), -1)}T00:00`)
    .lte("scheduled_for", `${local.slice(0, 10)}T23:59`)
    .limit(1000);
  if (e2) throw e2;
  const late = lateDoses({
    local,
    wait: c.wait_min,
    meds: await meds(owner),
    logs: (l ?? []).map((x) => ({
      medicationId: String(x["medication_id"]),
      scheduledFor: String(x["scheduled_for"]),
      status: x["status"] as DoseLog["status"],
      recordedAt: x["recorded_at"] as string | null,
    })),
    toLocal: (iso) => toLocal(new Date(iso)),
  });
  let n = 0;
  for (const to of contacts) {
    const since = toLocal(new Date(to.created_at));
    // Número novo não recebe o que já tinha passado antes do cadastro.
    const mine = late.filter((x) => to.people.includes(x.person) && x.at >= since);
    if (!mine.length) continue;
    const keys = await claim(
      to.id,
      mine.map((x) => x.key),
    );
    const list = mine.filter((x) => keys.includes(x.key));
    if (!list.length) continue;
    const r = await send(to, zapText(list, c.show_med, SITE));
    if (r === "ok") {
      n++;
      await sb.from("zap_sent").update({ ok: true }).eq("contact_id", to.id).in("key", keys);
    } else if (r === "chave")
      await sb.from("zap_contacts").update({ bad_key: true }).eq("id", to.id);
  }
  return n;
}

async function run() {
  const now = new Date();
  const { data, error } = await sb
    .from("zap_contacts")
    .select("*")
    .not("apikey", "is", null)
    .eq("bad_key", false)
    .limit(1000);
  if (error) throw error;
  const by = new Map<string, Contact[]>();
  for (const c of (data ?? []) as Contact[]) by.set(c.owner_id, [...(by.get(c.owner_id) ?? []), c]);
  const all = [...by.entries()];
  let sent = 0;
  for (let i = 0; i < all.length; i += 10) {
    const r = await Promise.allSettled(all.slice(i, i + 10).map(([o, l]) => runOwner(o, l, now)));
    for (const x of r)
      if (x.status === "fulfilled") sent += x.value;
      else console.error("conta pulada", x.reason);
  }
  await sb
    .from("zap_sent")
    .delete()
    .lt("sent_at", new Date(now.getTime() - 7 * 86400000).toISOString());
  return { contas: all.length, enviados: sent };
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

async function list(owner: string) {
  const [a, b] = await Promise.all([
    sb.from("zap_contacts").select("*").eq("owner_id", owner).order("created_at"),
    sb.from("zap_config").select("*").eq("owner_id", owner).maybeSingle(),
  ]);
  if (a.error ?? b.error) throw a.error ?? b.error;
  const c = { ...FIRST, ...((b.data ?? {}) as Partial<Config>) };
  return {
    wait: c.wait_min,
    showMed: c.show_med,
    contacts: ((a.data ?? []) as Contact[]).map((x) => ({
      id: x.id,
      name: x.name,
      phone: x.phone,
      people: x.people,
      state: !x.apikey ? "falta" : x.bad_key ? "recusada" : "ok",
    })),
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Não." }, 405);
  try {
    const { action, data = {} } = (await req.json()) as {
      action?: string;
      data?: Record<string, unknown>;
    };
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
    if (!(await canMeds(u.user.id, owner)))
      return json({ error: "Este cadastro não está mais compartilhado com você." });
    const id = str(data["id"]);

    if (action === "salvar") {
      const phone = str(data["phone"]).replace(/\D/g, "");
      const name = str(data["name"]).slice(0, 40);
      if (name.length < 2 || !/^[1-9]\d{9,10}$/.test(phone))
        return json({ error: "Confira o nome e o celular com DDD." });
      const row: Record<string, unknown> = { name, phone };
      if (Array.isArray(data["people"]))
        row["people"] = data["people"]
          .filter((x) => typeof x === "string" && x.length <= 40)
          .slice(0, 10);
      const { data: all } = await sb.from("zap_contacts").select("*").eq("owner_id", owner);
      const old = ((all ?? []) as Contact[]).find((x) => x.id === id);
      if (((all ?? []) as Contact[]).some((x) => x.phone === phone && x.id !== id))
        return json({ error: "Este celular já está na lista." });
      if (id && !old) return json({ error: "Este número não está mais na lista." });
      if (!old && (all ?? []).length >= MAX)
        return json({ error: `São até ${MAX} números. Tire um para pôr outro.` });
      const key = cleanZapKey(str(data["key"]));
      if (str(data["key"]) && !key) return json({ error: "A chave tem só números. Confira." });
      // A chave é daquele número: trocou o celular, precisa de outra.
      if (key || (old && old.phone !== phone))
        Object.assign(row, { apikey: key || null, bad_key: false });
      const { error } = old
        ? await sb.from("zap_contacts").update(row).eq("id", id).eq("owner_id", owner)
        : await sb.from("zap_contacts").insert({ ...row, owner_id: owner });
      if (error) throw error;
    } else if (action === "ajustar") {
      const wait = Number(data["wait"]);
      const { error } = await sb.from("zap_config").upsert({
        owner_id: owner,
        wait_min: ZAP_WAITS.find((w) => w === wait) ?? ZAP_WAIT,
        show_med: data["showMed"] === true,
        tz: str(data["tz"]).slice(0, 60) || FIRST.tz,
      });
      if (error) throw error;
    } else if (action === "apagar") {
      const { error } = await sb.from("zap_contacts").delete().eq("id", id).eq("owner_id", owner);
      if (error) throw error;
    } else if (action === "testar") {
      const { data: c } = await sb
        .from("zap_contacts")
        .select("*")
        .eq("id", id)
        .eq("owner_id", owner)
        .maybeSingle();
      const to = c as Contact | null;
      if (!to?.apikey) return json({ error: "Falta a chave deste número." });
      if (to.tested_at && Date.now() - Date.parse(to.tested_at) < 60000)
        return json({ error: "Espere 1 minuto para testar de novo." });
      await sb.from("zap_contacts").update({ tested_at: new Date().toISOString() }).eq("id", id);
      const r = await send(
        to,
        "*Cuidar+* ✅\nTeste: este número vai receber aviso quando um remédio atrasar.",
      );
      if (r !== "falhou")
        await sb
          .from("zap_contacts")
          .update({ bad_key: r === "chave" })
          .eq("id", id);
      if (r === "falhou")
        return json({ error: "O CallMeBot não respondeu agora. Tente de novo daqui a pouco." });
    } else if (action !== "listar") return json({ error: "Pedido desconhecido." }, 400);
    return json({ result: await list(owner) });
  } catch (e) {
    console.error(e);
    return json({ error: "Não deu certo. Tente de novo." });
  }
});
