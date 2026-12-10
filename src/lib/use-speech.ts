import { useCallback, useEffect, useRef, useState } from "react";

// Reconhecimento de voz grátis do navegador (Web Speech API, pt-BR).
// Em navegadores sem suporte (alguns iPhones com o app instalado), `supported` é false
// e a tela deve esconder o botão de voz e usar só botões de escolha.

type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

function getCtor(): (new () => Recognition) | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as {
    SpeechRecognition?: new () => Recognition;
    webkitSpeechRecognition?: new () => Recognition;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export function isSpeechSupported(): boolean {
  return getCtor() !== undefined;
}

export type SpeechState = "idle" | "listening" | "error";

export function useSpeech(onText: (text: string) => void) {
  const [supported, setSupported] = useState(false);
  const [state, setState] = useState<SpeechState>("idle");
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const cb = useRef(onText);
  cb.current = onText;

  useEffect(() => setSupported(isSpeechSupported()), []);
  useEffect(() => () => rec.current?.abort(), []);

  const start = useCallback(() => {
    const Ctor = getCtor();
    if (!Ctor) return;
    rec.current?.abort();
    const r = new Ctor();
    r.lang = "pt-BR";
    r.interimResults = false;
    r.continuous = false;
    r.maxAlternatives = 1;
    r.onresult = (e) => {
      const text = e.results[0]?.[0]?.transcript ?? "";
      if (text) cb.current(text);
    };
    r.onerror = (e) => {
      setState("error");
      setError(
        e.error === "not-allowed" || e.error === "service-not-allowed"
          ? "Precisamos da permissão do microfone. Peça ajuda a um familiar."
          : e.error === "no-speech"
            ? "Não ouvi nada. Toque e fale de novo."
            : "Não consegui ouvir. Tente de novo.",
      );
    };
    r.onend = () => setState((s) => (s === "listening" ? "idle" : s));
    rec.current = r;
    setError(null);
    setState("listening");
    try {
      r.start();
    } catch {
      setState("error");
      setError("Não consegui ouvir. Tente de novo.");
    }
  }, []);

  const stop = useCallback(() => {
    rec.current?.stop();
    setState("idle");
  }, []);

  return { supported, state, error, start, stop };
}

/**
 * Lê um texto em voz alta (grátis, voz do próprio celular).
 * `onEnd` é chamado quando termina de falar (ou logo, se o aparelho não tem voz),
 * para o assistente guiado começar a ouvir só depois da pergunta.
 */
export function speak(text: string, onEnd?: () => void) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    onEnd?.();
    return;
  }
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "pt-BR";
  u.rate = 0.9;
  if (onEnd) {
    let called = false;
    const done = () => {
      if (called) return;
      called = true;
      onEnd();
    };
    u.onend = done;
    u.onerror = done;
    // Alguns celulares não disparam onend: garantia pelo tamanho do texto.
    setTimeout(done, 1500 + text.length * 90);
  }
  window.speechSynthesis.speak(u);
}

/** Para a fala em andamento (ao sair do assistente). */
export function stopSpeaking() {
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
}
