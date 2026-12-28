// UM botão de voz por tela. A tela diz o que ela preenche; o botão "Pedir por voz" entrega a
// frase para ela, ou leva para outra parte do app quando o pedido é outro.
import { useEffect, useRef, useSyncExternalStore } from "react";
import { normalize } from "@/lib/voice-parser";
import { VAC, type VoiceRoute } from "@/lib/voice-tools";

export type VoiceHere = {
  to: VoiceRoute["to"];
  /** Valor de `v` na rota (novo, nova, registrar...). */
  v?: string;
  /** Abre o assistente desta tela. */
  open: () => void;
};

let here: VoiceHere | null = null;
let wizards = 0;
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());

/** A tela aceita voz (null = agora não). */
export function useVoiceHere(h: VoiceHere | null) {
  const cur = useRef(h);
  cur.current = h;
  const on = !!h;
  const { to, v } = h ?? {};
  useEffect(() => {
    if (!on || !to) return;
    const mine: VoiceHere = { to, ...(v ? { v } : {}), open: () => cur.current?.open() };
    here = mine;
    return () => {
      if (here === mine) here = null;
    };
  }, [on, to, v]);
}

/** Com o assistente aberto, o botão "Pedir por voz" some: só um microfone na tela. */
export function useWizardOpen() {
  useEffect(() => {
    wizards++;
    tell();
    return () => {
      wizards--;
      tell();
    };
  }, []);
}
export const useHasWizard = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => wizards > 0,
    () => false,
  );

/** A frase é para a tela aberta? Pedido não reconhecido também é: vale como resposta dela. */
export function hereFor(r: VoiceRoute | undefined, text: string): VoiceHere | null {
  if (!here) return null;
  if (!r) return here;
  // Na tela de Vacinas, "gripe dia dez" é a vacina, não a doença.
  if (here.to === "/vacinas" && r.to === "/como-estou" && VAC.test(normalize(text))) return here;
  if (r.to !== here.to) return null;
  const v = r.search?.["v"];
  if (!v || !here.v || v === here.v || r.soft) return here;
  // No cadastro, só o nome do remédio ("dipirona") é cadastro; "tomei dipirona" é dose.
  return here.v === "novo" && !/\b(tomei|tomou|esqueci)\b/i.test(text) ? here : null;
}
