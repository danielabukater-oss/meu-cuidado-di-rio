import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SpeechSession, joinResults, patience, WAIT, type Recognition } from "@/lib/speech-session";

let recs: Rec[] = [];
class Rec implements Recognition {
  lang = "";
  interimResults = false;
  continuous = false;
  maxAlternatives = 1;
  onresult: Recognition["onresult"] = null;
  onerror: Recognition["onerror"] = null;
  onend: Recognition["onend"] = null;
  onspeechstart: (() => void) | null = null;
  start() {
    recs.push(this);
  }
  stop() {}
  abort() {}
  hear(...parts: (string | [string, boolean])[]) {
    this.onresult?.({
      results: parts.map((p) => {
        const [t, fin] = typeof p === "string" ? [p, true] : p;
        return Object.assign([{ transcript: t }], { isFinal: fin });
      }),
    });
  }
}
const open = (continuous = false) => {
  const got: string[] = [];
  const ev = { onText: (t: string) => got.push(t), onSilence: vi.fn(), onError: vi.fn() };
  const s = new SpeechSession(() => new Rec(), ev, continuous);
  s.start();
  return { s, got, ev, rec: () => recs.at(-1)! };
};
beforeEach(() => {
  recs = [];
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe("ouvir quem fala devagar", () => {
  it("fala pela metade, pausa e continua: chega uma frase só", () => {
    const { got, rec } = open();
    rec().hear("quero marcar uma consulta com");
    rec().onend?.(); // o Android para na primeira pausa
    vi.advanceTimersByTime(3900);
    expect(got).toEqual([]);
    rec().hear("o doutor Carlos");
    rec().onend?.();
    vi.advanceTimersByTime(1500);
    rec().hear("amanhã às nove");
    vi.advanceTimersByTime(WAIT.silence);
    expect(got).toEqual(["quero marcar uma consulta com o doutor Carlos amanhã às nove"]);
  });
  it("demora a começar", () => {
    const { got, rec } = open();
    for (let i = 0; i < 3; i++) {
      vi.advanceTimersByTime(4000);
      rec().onerror?.({ error: "no-speech" });
      rec().onend?.();
    }
    vi.advanceTimersByTime(1000);
    rec().hear("losartana cinquenta miligramas");
    vi.advanceTimersByTime(WAIT.silence);
    expect(got).toEqual(["losartana cinquenta miligramas"]);
  });
  it("termina sozinho com 4 segundos de silêncio, contados da última palavra", () => {
    const { got, rec } = open(true);
    rec().hear(["estou com dor", false]);
    vi.advanceTimersByTime(3900);
    rec().hear(["estou com dor nas costas", false]);
    vi.advanceTimersByTime(3900);
    expect(got).toEqual([]);
    vi.advanceTimersByTime(100);
    expect(got).toEqual(["estou com dor nas costas"]);
  });
  it("resposta curta também espera 4 segundos: dá tempo de completar", () => {
    const { got, rec } = open();
    rec().hear("não");
    rec().onend?.();
    vi.advanceTimersByTime(3000);
    rec().hear("a dose é cem");
    vi.advanceTimersByTime(4000);
    expect(got).toEqual(["não a dose é cem"]);
  });
  it("voltou a falar antes de a palavra aparecer: recomeça a contar", () => {
    const { got, rec } = open();
    rec().hear("losartana");
    vi.advanceTimersByTime(3500);
    rec().onspeechstart?.();
    vi.advanceTimersByTime(3500);
    expect(got).toEqual([]);
  });
  it("sair não entrega", () => {
    const a = open();
    a.rec().hear("estou com");
    a.s.finish();
    expect(a.got).toEqual(["estou com"]);
    const b = open();
    b.rec().hear("estou com");
    b.s.cancel();
    vi.advanceTimersByTime(60000);
    expect(b.got).toEqual([]);
  });
  it("silêncio total e falta de permissão", () => {
    const a = open();
    vi.advanceTimersByTime(WAIT.start);
    expect(a.ev.onSilence).toHaveBeenCalledOnce();
    const b = open();
    b.rec().onerror?.({ error: "not-allowed" });
    expect(b.ev.onError).toHaveBeenCalledWith("not-allowed");
  });
  it("internet caiu no meio: não perde o que ouviu", () => {
    const { got, rec } = open();
    rec().hear("dor de cabeça forte");
    rec().onerror?.({ error: "network" });
    expect(got).toEqual(["dor de cabeça forte"]);
  });
  it("Android que repete tudo a cada resultado", () => {
    expect(joinResults(["quero", "quero marcar", "quero marcar consulta"])).toBe(
      "quero marcar consulta",
    );
    expect(joinResults(["nove", "nove", "oito"])).toBe("nove nove oito");
  });
  it("só pedido de socorro não espera", () => {
    expect(patience("quero marcar")).toBe(4000);
    expect(patience("sim")).toBe(4000);
    expect(patience("estou com muita dor no peito")).toBe(WAIT.urgent);
  });
});
