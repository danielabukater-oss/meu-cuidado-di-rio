import { describe, expect, it } from "vitest";
import { LAST_BOTS, botLink, readBots } from "@/lib/zap-bots";
import type { DoseLog } from "@/lib/med-schedule";
import { cleanZapKey, lateDoses, zapResult, zapSample, zapText, type ZapMed } from "@/lib/zap-late";

const med = (id: string, who: string, times: string[], extra: Partial<ZapMed> = {}): ZapMed => ({
  id,
  name: "Amoxicilina",
  dosage: "8 ml",
  pills: 1,
  times,
  frequency: { type: "daily" },
  startDate: "2026-12-01",
  person: who,
  who,
  ...extra,
});
const log = (id: string, at: string, status: DoseLog["status"], recordedAt?: string): DoseLog => ({
  medicationId: id,
  scheduledFor: at,
  status,
  recordedAt: recordedAt ?? null,
});
const late = (local: string, meds: ZapMed[], logs: DoseLog[] = [], wait = 30) =>
  lateDoses({ local, wait, meds, logs, toLocal: (x) => x }).map((x) => x.key);

describe("WhatsApp de remédio atrasado", () => {
  it("avisa só depois da espera e não manda notícia velha", () => {
    const m = [med("m1", "Isabela", ["12:00"])];
    expect(late("2027-01-01T12:29", m)).toEqual([]);
    expect(late("2027-01-01T12:30", m)).toEqual(["m1:2027-01-01T12:00"]);
    expect(late("2027-01-01T14:30", m)).toEqual(["m1:2027-01-01T12:00"]);
    expect(late("2027-01-01T14:31", m)).toEqual([]);
  });
  it("respondida não avisa; adiada espera mais 15 minutos", () => {
    const m = [med("m1", "Isabela", ["12:00"])];
    const at = "2027-01-01T12:00";
    expect(late("2027-01-01T13:00", m, [log("m1", at, "taken")])).toEqual([]);
    expect(late("2027-01-01T13:00", m, [log("m1", at, "skipped")])).toEqual([]);
    const s = [log("m1", at, "snoozed", "2027-01-01T12:20")];
    expect(late("2027-01-01T13:00", m, s)).toEqual([]);
    expect(late("2027-01-01T13:05", m, s)).toEqual([`m1:${at}`]);
  });
  it("vale depois da meia-noite, mesmo já marcado como não respondido", () => {
    const m = [med("m1", "Isabela", ["23:30"])];
    const at = "2026-12-31T23:30";
    expect(late("2027-01-01T00:10", m, [log("m1", at, "missed")])).toEqual([`m1:${at}`]);
  });
  it("dose excluída, só quando precisar, antes do cadastro ou fora do período não avisa", () => {
    const now = "2027-01-01T12:40";
    const f = (x: object) => ({ type: "daily", ...x }) as ZapMed["frequency"];
    expect(
      late(now, [
        med("a", "I", ["12:00"], { frequency: f({ fora: ["2027-01-01T12:00"] }) }),
        med("b", "I", [], { frequency: { type: "as_needed" } }),
        med("c", "I", ["12:00"], { frequency: f({ desde: { "12:00": "2027-01-01T12:10" } }) }),
        med("d", "I", ["12:00"], { endDate: "2026-12-31" }),
      ]),
    ).toEqual([]);
  });
  it("uma mensagem só, sempre com pessoa, hora, remédio e dose", () => {
    const l = lateDoses({
      local: "2027-01-01T12:40",
      wait: 30,
      meds: [
        med("a", "Isabela", ["12:00"]),
        med("b", "Guilherme", ["12:00"]),
        med("c", "Guilherme", ["12:00"], { name: "Ibuprofeno", dosage: "20 gotas" }),
        med("d", "Guilherme", ["11:30"], { dosage: "dose não informada" }),
      ],
      logs: [],
      toLocal: (x) => x,
    });
    expect(zapText(l, "https://x/")).toBe(
      [
        "⏰ *Remédio atrasado*",
        "",
        "👤 *Guilherme*",
        "🕐 11h30",
        "💊 Amoxicilina",
        "🕐 12h",
        "💊 Amoxicilina, 8 ml",
        "💊 Ibuprofeno, 20 gotas",
        "",
        "👤 *Isabela*",
        "🕐 12h",
        "💊 Amoxicilina, 8 ml",
        "",
        "Ninguém marcou que tomou.",
        "Já tomou? Marque no Cuidar+: https://x/remedios?v=agenda",
      ].join("\n"),
    );
    expect(zapSample("https://x/")).toMatch(/Teste do Cuidar\+[^]*Remédio de exemplo, 10 ml/);
  });
  it("chave: aceita o número ou a resposta inteira do robô", () => {
    expect(cleanZapKey(" 123 4567 ")).toBe("1234567");
    expect(cleanZapKey("CallMeBot API Activated for 5511999999999 Your APIKEY is: 1234567")).toBe(
      "1234567",
    );
    expect(cleanZapKey("abc")).toBe("");
  });
  it("entende a resposta do serviço", () => {
    expect(zapResult(200, "<p>Message queued. You will receive it in a few seconds.")).toBe("ok");
    expect(zapResult(203, "APIKey is invalid. You need to get the APIKey first")).toBe("chave");
    expect(zapResult(500, "")).toBe("falhou");
    // 403 é falha passageira deles: não pode desligar a chave boa.
    expect(zapResult(403, "Forbidden")).toBe("falhou");
    expect(zapResult(200, "Too many messages, wait")).toBe("falhou");
    expect(zapResult(200, "")).toBe("falhou");
  });
  it("números do robô: sem cheios, repetidos nem inválidos; avisa quando lotou", () => {
    const n = (numero: string, situacao = "disponivel") => ({ numero, situacao });
    const v = {
      numeros: [n("+34 610 06 85 06"), n("+34610068506"), n("+34 610 08 06 60", "cheio"), n("abc")],
      paginas: { a: { cheia: true }, b: { cheia: false } },
    };
    expect(readBots(v)).toEqual({ numbers: ["+34 610 06 85 06"], full: false });
    expect(readBots({ ...v, paginas: { a: { cheia: true } } }).full).toBe(true);
    expect(readBots(null)).toEqual({ ...LAST_BOTS, full: true });
    expect(botLink("+34 610 06 85 06")).toBe(
      "https://wa.me/34610068506?text=I%20allow%20callmebot%20to%20send%20me%20messages",
    );
  });
});
