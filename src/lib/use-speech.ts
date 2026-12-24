import { useCallback, useEffect, useRef, useState } from "react";
import { hasNative, NativeRecognition, speakNative, stopSpeakNative } from "@/lib/native-app";
import { SpeechSession, type Recognition } from "@/lib/speech-session";

// Reconhecimento de voz grátis do navegador (Web Speech API, pt-BR).
// Em navegadores sem suporte (alguns iPhones com o app instalado), `supported` é false
// e a tela deve esconder o botão de voz e usar só botões de escolha.
// As pausas e a fala em pedaços são tratadas em speech-session.ts.

function getCtor(): (new () => Recognition) | undefined {
  if (typeof window === "undefined") return undefined;
  if (hasNative("SpeechRecognition")) return NativeRecognition;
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

const ERRORS: Record<string, string> = {
  "not-allowed": "Precisamos da permissão do microfone. Peça ajuda a um familiar.",
  "audio-capture": "Não encontrei o microfone deste aparelho.",
  network: "A voz precisa de internet. Confira a conexão e tente de novo.",
};

/** Só um microfone aberto por vez no app. */
let active: SpeechSession | null = null;

export function useSpeech(
  onText: (text: string, alternatives: string[]) => void,
  /** Ninguém falou. Sem isto, aparece "Não ouvi nada". */
  onSilence?: () => void,
) {
  const [supported, setSupported] = useState(false);
  const [state, setState] = useState<SpeechState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [partial, setPartial] = useState("");
  const session = useRef<SpeechSession | null>(null);
  const cb = useRef({ onText, onSilence });
  cb.current = { onText, onSilence };

  useEffect(() => setSupported(isSpeechSupported()), []);
  useEffect(() => () => session.current?.cancel(), []);

  const start = useCallback(() => {
    const Ctor = getCtor();
    if (!Ctor) return;
    stopSpeaking(); // o microfone não pode ouvir a voz do próprio celular
    active?.cancel();
    setError(null);
    setPartial("");
    setState("listening");
    const s = new SpeechSession(
      () => new Ctor(),
      {
        onText: (text, alts) => {
          setState("idle");
          cb.current.onText(text, alts);
        },
        onPartial: setPartial,
        onSilence: () => {
          if (cb.current.onSilence) {
            setState("idle");
            cb.current.onSilence();
          } else {
            setState("error");
            setError("Não ouvi nada. Toque e fale de novo.");
          }
        },
        onError: (e) => {
          setState("error");
          setError(ERRORS[e] ?? "Não consegui ouvir. Tente de novo.");
        },
      },
      // No Android, ouvir sem parar repete palavras: ouve em pedaços e o app junta.
      !/android/i.test(navigator.userAgent),
    );
    session.current = active = s;
    s.start();
  }, []);

  /** "Terminei de falar": entrega o que já ouviu. */
  const stop = useCallback(() => session.current?.finish(), []);
  /** Fecha o microfone sem usar o que ouviu. */
  const cancel = useCallback(() => {
    session.current?.cancel();
    setState("idle");
  }, []);

  return { supported, state, error, partial, start, stop, cancel };
}

let turn = 0;

/**
 * Lê um texto em voz alta (grátis, voz do próprio celular).
 * `onEnd` é chamado quando termina de falar (ou logo, se o aparelho não tem voz),
 * para o assistente começar a ouvir só depois. Se outra fala começar antes, não é chamado.
 */
export function speak(text: string, onEnd?: () => void) {
  const mine = ++turn;
  if (hasNative("TextToSpeech")) {
    void speakNative(text).then(() => {
      if (mine === turn) onEnd?.();
    });
    return;
  }
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    onEnd?.();
    return;
  }
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "pt-BR";
  u.rate = 0.9;
  if (onEnd) {
    const done = () => {
      if (mine !== turn) return;
      turn++;
      onEnd();
    };
    u.onend = done;
    u.onerror = done;
    // Alguns celulares não disparam onend: confere pelo tamanho do texto, sem falar por cima.
    const limit = Date.now() + 8000 + text.length * 180;
    const check = () => {
      if (mine !== turn) return;
      if (synth.speaking && Date.now() < limit) setTimeout(check, 400);
      else done();
    };
    setTimeout(check, 1500 + text.length * 90);
  }
  synth.speak(u);
}

/** Para a fala em andamento (ao sair do assistente ou abrir o microfone). */
export function stopSpeaking() {
  turn++;
  if (hasNative("TextToSpeech")) return stopSpeakNative();
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
}
