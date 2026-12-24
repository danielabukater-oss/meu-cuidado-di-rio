// Uma "conversa" com o microfone. O reconhecimento do navegador para na primeira pausa; aqui o app
// junta os pedaços e só entrega quando a pessoa realmente terminou de falar.
// Sem React e sem DOM: testado em src/test/speech-session.test.ts com relógio falso.

import { classifyEmergency, normalize } from "@/lib/voice-parser";

export type SpeechResult = ArrayLike<{ transcript: string }> & { isFinal?: boolean };
export type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: { results: ArrayLike<SpeechResult> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  onspeechstart?: (() => void) | null;
};

/**
 * Quanto esperar, em ms. Terminou de falar = 4 segundos em silêncio (pedido do Daniel, 24/12/2026),
 * sem botão para avisar. Só um pedido de socorro não espera.
 */
export const WAIT = { silence: 4000, urgent: 900, start: 15000, max: 60000 };

/** Quanto esperar por mais fala, pelo que já foi ouvido. */
export function patience(text: string): number {
  const t = normalize(text);
  if (!t) return WAIT.start;
  return classifyEmergency(t) === "maxima" ? WAIT.urgent : WAIT.silence;
}

/**
 * Junta os resultados de uma mesma escuta. Alguns Androids repetem tudo a cada resultado
 * ("quero", "quero marcar", "quero marcar consulta"): fica só o mais completo.
 */
export function joinResults(parts: string[]): string {
  const out: string[] = [];
  for (const raw of parts) {
    const p = raw.trim();
    if (!p) continue;
    const last = out.at(-1);
    const n = normalize(p);
    if (last && n.length > normalize(last).length && n.startsWith(`${normalize(last)} `))
      out[out.length - 1] = p;
    else out.push(p);
  }
  return out.join(" ");
}

export type SessionEvents = {
  /** Fala completa. `alternatives`: outras formas que o celular entendeu a mesma fala. */
  onText: (text: string, alternatives: string[]) => void;
  onPartial?: (text: string) => void;
  /** Terminou sem ouvir nada. */
  onSilence: () => void;
  onError: (error: string) => void;
};

export class SpeechSession {
  private rec: Recognition | null = null;
  private heard: string[] = [];
  private current = "";
  private alts: string[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private limit: ReturnType<typeof setTimeout> | undefined;
  private again: ReturnType<typeof setTimeout> | undefined;
  private emptyRuns = 0;
  private over = false;

  constructor(
    private make: () => Recognition,
    private ev: SessionEvents,
    private continuous: boolean,
  ) {}

  start() {
    this.limit = setTimeout(() => this.finish(), WAIT.max);
    this.arm(WAIT.start);
    this.listen();
  }

  get text() {
    return [...this.heard, this.current].filter(Boolean).join(" ");
  }

  /** Terminou de falar: entrega o que já ouviu. */
  finish() {
    if (this.over) return;
    const text = this.text.trim();
    const alts = this.heard.length + (this.current ? 1 : 0) === 1 ? this.alts : [];
    this.close();
    if (text) this.ev.onText(text, alts);
    else this.ev.onSilence();
  }

  /** Sai sem entregar nada. */
  cancel() {
    if (!this.over) this.close();
  }

  private close() {
    this.over = true;
    clearTimeout(this.timer);
    clearTimeout(this.limit);
    clearTimeout(this.again);
    const r = this.rec;
    this.rec = null;
    if (r) {
      r.onresult = r.onerror = r.onend = null;
      try {
        r.abort();
      } catch {
        /* já parou */
      }
    }
  }

  private fail(error: string) {
    if (this.over) return;
    // Caiu no meio da fala: o que já foi ouvido não se perde.
    if (this.text.trim() && error !== "not-allowed") return this.finish();
    this.close();
    this.ev.onError(error);
  }

  private arm(ms: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.finish(), ms);
  }

  private listen() {
    if (this.over) return;
    const r = this.make();
    this.rec = r;
    r.lang = "pt-BR";
    r.interimResults = true;
    r.continuous = this.continuous;
    r.maxAlternatives = 4;
    let got = false;
    r.onresult = (e) => {
      if (this.over || this.rec !== r) return;
      const all = Array.from(e.results);
      this.current = joinResults(all.map((x) => x[0]?.transcript ?? ""));
      if (!this.current) return;
      got = true;
      this.emptyRuns = 0;
      const last = all.at(-1);
      if (last && last.isFinal !== false)
        this.alts =
          all.length === 1
            ? Array.from(last)
                .slice(1)
                .map((x) => x.transcript.trim())
                .filter(Boolean)
            : [];
      this.ev.onPartial?.(this.text);
      this.arm(patience(this.text));
    };
    // Voltou a falar antes de o celular escrever a primeira palavra: não corta.
    r.onspeechstart = () => {
      if (!this.over && this.text) this.arm(patience(this.text));
    };
    r.onerror = (e) => {
      if (this.over || this.rec !== r) return;
      if (e.error === "no-speech" || e.error === "aborted") return; // onend decide
      this.fail(e.error === "service-not-allowed" ? "not-allowed" : e.error);
    };
    r.onend = () => {
      if (this.over || this.rec !== r) return;
      if (this.current) this.heard.push(this.current);
      this.current = "";
      this.rec = null;
      // O celular parou de ouvir sozinho: volta a ouvir até a pessoa terminar.
      if (!got && ++this.emptyRuns > 12) return this.finish();
      this.again = setTimeout(() => this.listen(), 150);
    };
    try {
      r.start();
    } catch {
      this.fail("start");
    }
  }
}
