import {
  PUSH_KINDS,
  cleanLevels,
  dueNow,
  lowStockKeys,
  sampleDue,
  type DueVaccine,
} from "@/lib/push-due";
import type { Medication } from "@/lib/med-schedule";
import { b64u, b64uDecode, encryptPush, newVapid, pushHostOk, vapidHeader } from "@/lib/web-push";
import { supportOf } from "@/lib/push-client";

const TZ = "America/Sao_Paulo";
const at = (s: string) => new Date(`${s}-03:00`);
const base = {
  tz: TZ,
  kinds: ["consultas", "vacinas", "estoque"],
  appts: [],
  vaccines: [],
  meds: [],
};
const appt = (s: string, created = "2026-12-01T10:00:00") => ({
  id: "a",
  starts_at: at(s).toISOString(),
  created_at: at(created).toISOString(),
});
const vac = (due_on: string, due_time: string | null = null, id = "v"): DueVaccine => ({
  id,
  due_on,
  due_time,
});
const med = (p: Partial<Medication>): Medication => ({
  id: "m",
  name: "Losartana",
  dosage: "50 mg",
  pills: 1,
  times: ["08:00", "20:00"],
  frequency: { type: "daily" },
  startDate: "2026-01-01",
  stock: 10,
  active: true,
  ...p,
});
const titles = (now: string, x: Partial<Parameters<typeof dueNow>[0]>) =>
  dueNow({ ...base, ...x, now: at(now) }).map((d) => d.title);

describe("o que avisar", () => {
  it("consulta: na véspera à noite e 2 horas antes, nunca fora disso", () => {
    const appts = [appt("2026-12-31T14:00:00")];
    expect(titles("2026-12-30T18:00:00", { appts })).toEqual(["Consulta amanhã às 14h00"]);
    expect(titles("2026-12-30T15:00:00", { appts })).toEqual([]);
    expect(titles("2026-12-31T11:45:00", { appts })).toEqual([]);
    expect(titles("2026-12-31T12:00:00", { appts })).toEqual(["Consulta hoje às 14h00"]);
    expect(titles("2026-12-31T13:50:00", { appts })).toEqual([]);
  });
  it("consulta marcada em cima da hora não avisa quem acabou de marcar", () => {
    const appts = [appt("2026-12-31T14:00:00", "2026-12-31T12:20:00")];
    expect(titles("2026-12-31T12:30:00", { appts })).toEqual([]);
  });
  it("mudou o dia da consulta: a chave muda e avisa de novo", () => {
    const key = (s: string, now: string) =>
      dueNow({ ...base, appts: [appt(s)], now: at(now) })[0]?.keys[0];
    expect(key("2026-12-31T14:00:00", "2026-12-30T18:00:00")).not.toBe(
      key("2027-01-05T14:00:00", "2027-01-04T18:00:00"),
    );
  });
  it("vacina: véspera, manhã do dia (ou 2 h antes) e sem resposta", () => {
    const vaccines = [vac("2026-12-31"), vac("2026-12-31", null, "w")];
    expect(titles("2026-12-30T18:30:00", { vaccines })).toEqual(["Vacina marcada para amanhã"]);
    expect(titles("2026-12-31T08:00:00", { vaccines })).toEqual(["Vacina marcada para hoje"]);
    expect(titles("2027-01-01T09:00:00", { vaccines })).toEqual([
      "Vacina de ontem ficou sem resposta",
    ]);
    expect(titles("2027-01-02T09:00:00", { vaccines })).toEqual([]);
    const timed = [vac("2026-12-31", "15:30")];
    expect(titles("2026-12-31T08:00:00", { vaccines: timed })).toEqual([]);
    expect(titles("2026-12-31T13:45:00", { vaccines: timed })).toEqual(["Vacina hoje às 15h30"]);
  });
  it("estoque: 5 dias e último dia; tratamento que acaba antes não avisa", () => {
    const T = "2026-12-31";
    expect(lowStockKeys([med({ stock: 12 })], T)).toEqual([]);
    expect(lowStockKeys([med({ stock: 11 })], T)).toEqual(["e:m:5"]);
    expect(lowStockKeys([med({ stock: 2 })], T)).toEqual(["e:m:5", "e:m:1"]);
    expect(lowStockKeys([med({ endDate: "2027-01-02" })], T)).toEqual([]);
    expect(lowStockKeys([med({ active: false })], T)).toEqual([]);
    expect(lowStockKeys([med({ stock: null })], T)).toEqual([]);
  });
  it("a tela bloqueada não mostra o nome do remédio, e cada tipo desliga sozinho", () => {
    const meds = [med({})];
    const all = dueNow({ ...base, meds, now: at("2026-12-31T09:15:00") });
    expect(all).toHaveLength(1);
    expect(JSON.stringify(all)).not.toContain("Losartana");
    expect(titles("2026-12-31T09:15:00", { meds, kinds: ["consultas"] })).toEqual([]);
    expect(titles("2026-12-31T22:00:00", { meds })).toEqual([]);
  });
  it("vale o fuso do celular", () => {
    const appts = [appt("2026-12-31T14:00:00")];
    expect(titles("2026-12-31T12:00:00", { appts, tz: "America/Manaus" })).toEqual([
      "Consulta hoje às 13h00",
    ]);
    expect(titles("2026-12-31T12:00:00", { appts, tz: "Lugar/Nenhum" })).toEqual([
      "Consulta hoje às 14h00",
    ]);
  });
});

describe("quanto o aviso mostra", () => {
  const text = (k: (typeof PUSH_KINDS)[number], l: "discreto" | "pessoa" | "completo") => {
    const d = sampleDue(k, l, "Ana");
    return [d.title, d.body];
  };
  it("três níveis para cada tipo", () => {
    expect(text("consultas", "discreto")).toEqual([
      "Consulta amanhã às 14h00",
      "Toque para ver no Cuidar+.",
    ]);
    expect(text("consultas", "pessoa")[0]).toBe("Ana: consulta amanhã às 14h00");
    expect(text("consultas", "completo")).toEqual([
      "Ana: consulta amanhã às 14h00",
      "Dr. Carlos Souza, pediatra. Clínica Sol.",
    ]);
    expect(text("vacinas", "completo")).toEqual([
      "Ana: vacina marcada para amanhã às 09h00",
      "Febre amarela, reforço. Posto Central.",
    ]);
    expect(text("estoque", "completo")).toEqual([
      "Ana: remédio acabando",
      "Losartana 50 mg: dá para 5 dias.",
    ]);
    for (const k of PUSH_KINDS) {
      expect(text(k, "discreto").join(" ")).not.toMatch(/Ana|Carlos|Sol|Febre|Losartana|Posto/);
      expect(text(k, "pessoa").join(" ")).not.toMatch(/Carlos|Sol|Febre|Losartana|Posto/);
    }
  });
  it("com o nome, um aviso por pessoa; no discreto, um só", () => {
    const meds = [
      { ...med({ id: "a", stock: 2 }), who: "Ana" },
      { ...med({ id: "b", name: "AAS", dosage: "100 mg" }), who: "Pedro" },
      { ...med({ id: "c", name: "Ibuprofeno", stock: 1 }), who: "Ana" },
    ];
    const go = (l?: "completo") =>
      dueNow({ ...base, meds, now: at("2026-12-31T09:15:00"), levels: l ? { estoque: l } : {} });
    expect(go()).toHaveLength(1);
    expect(go("completo").map((d) => [d.title, d.body])).toEqual([
      [
        "Ana: remédios acabando",
        "Losartana 50 mg: dá para 1 dia; Ibuprofeno 50 mg: não dá para um dia inteiro.",
      ],
      ["Pedro: remédio acabando", "AAS 100 mg: dá para 5 dias."],
    ]);
  });
  it("sem médico nem local, o completo não fica vazio; escolha estranha vira discreto", () => {
    const appts = [{ ...appt("2026-12-31T14:00:00"), who: "Ana", doctor: " ", place: null }];
    const [d] = dueNow({
      ...base,
      appts,
      now: at("2026-12-30T18:00:00"),
      levels: { consultas: "completo" },
    });
    expect(d?.body).toBe("Toque para ver no Cuidar+.");
    expect(cleanLevels({ consultas: "tudo", vacinas: "pessoa", x: "completo" })).toEqual({
      vacinas: "pessoa",
    });
    expect(cleanLevels(null)).toEqual({});
  });
});

describe("envio cifrado", () => {
  it("bate com o exemplo oficial (RFC 8291, apêndice A)", async () => {
    const pub =
      "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
    const raw = b64uDecode(pub);
    const jwk = {
      kty: "EC",
      crv: "P-256",
      x: b64u(raw.slice(1, 33)),
      y: b64u(raw.slice(33)),
    };
    const ec = { name: "ECDH", namedCurve: "P-256" };
    const keys = {
      publicKey: await crypto.subtle.importKey("jwk", jwk, ec, true, []),
      privateKey: await crypto.subtle.importKey(
        "jwk",
        { ...jwk, d: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw" },
        ec,
        true,
        ["deriveBits"],
      ),
    };
    const got = await encryptPush(
      "When I grow up, I want to be a watermelon",
      {
        p256dh:
          "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
        auth: "BTBZMqHH6r4Tts7J_aSIgg",
      },
      { salt: b64uDecode("DGv6ra1nlYgDCS1FRnbzlw"), keys },
    );
    expect(b64u(got)).toBe(
      "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
    );
  });
  it("a assinatura confere com a chave pública", async () => {
    const v = await newVapid();
    const h = await vapidHeader("https://web.push.apple.com/abc", v, "https://x.y/", 0);
    const [a, b, sig] = /t=([^,]+),/.exec(h)![1]!.split(".") as [string, string, string];
    expect(JSON.parse(atob(b))).toMatchObject({ aud: "https://web.push.apple.com", exp: 43200 });
    const alg = { name: "ECDSA", namedCurve: "P-256" };
    const pub = await crypto.subtle.importKey("raw", b64uDecode(v.publicKey), alg, false, [
      "verify",
    ]);
    const text = new TextEncoder().encode(`${a}.${b}`);
    expect(
      await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, b64uDecode(sig), text),
    ).toBe(true);
  });
  it("só abre os serviços de aviso dos navegadores", () => {
    expect(pushHostOk("https://fcm.googleapis.com/fcm/send/x")).toBe(true);
    expect(pushHostOk("https://web.push.apple.com/x")).toBe(true);
    expect(pushHostOk("http://fcm.googleapis.com/x")).toBe(false);
    expect(pushHostOk("https://fcm.googleapis.com.mau.com/x")).toBe(false);
    expect(pushHostOk("https://169.254.169.254/")).toBe(false);
  });
});

it("iPhone fora do ícone explica o caminho; permissão negada também", () => {
  const i = { ios: true, standalone: false, push: false, permission: null };
  expect(supportOf(i)).toBe("icone");
  expect(supportOf({ ...i, standalone: true })).toBe("nao");
  expect(supportOf({ ios: false, standalone: false, push: true, permission: "denied" })).toBe(
    "bloqueado",
  );
  expect(supportOf({ ios: false, standalone: false, push: true, permission: "default" })).toBe(
    "ok",
  );
});
