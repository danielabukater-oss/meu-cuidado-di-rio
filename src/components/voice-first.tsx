import { useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ErrorBox } from "@/components/big-ui";
import { ListenButton } from "@/components/listen-button";
import { speak, useSpeech } from "@/lib/use-speech";
import { classifyEmergency, normalize } from "@/lib/voice-parser";
import { hereFor, useHasWizard } from "@/lib/voice-here";
import { setPendingSpeech } from "@/lib/voice-pending";
import { parseCommand, routeVoice } from "@/lib/voice-tools";

/**
 * "Pedir por voz": SEMPRE o primeiro item de cada tela (Premissa nº 2).
 * A pessoa fala o que quer ("estou com dor nas costas", "tomei o remédio",
 * "cadastrar losartana 50 às oito da manhã") e o app abre a função certa já preenchida.
 * Não entendeu? Guarda o que ouviu, volta a ouvir e junta com a próxima fala.
 * `onText` deixa a tela tratar primeiro (devolve true quando já resolveu).
 */
export function VoiceFirst({
  label = "Pedir por voz",
  onText,
}: {
  label?: string;
  onText?: (text: string) => boolean;
}) {
  const navigate = useNavigate();
  const hasWizard = useHasWizard();
  const [msg, setMsg] = useState<string | null>(null);
  const before = useRef("");
  const tries = useRef(0);

  const open = (text: string) => {
    if (onText?.(text)) return true;
    const r = routeVoice(text);
    const here = hereFor(r, text);
    if (here) {
      setPendingSpeech(text);
      here.open();
      return true;
    }
    if (!r) return false;
    if (r.search?.["voz"] || (r.to === "/sos" && isUrgent(text))) setPendingSpeech(text);
    speak(r.say);
    // `voz` muda a cada pedido: abre o assistente de novo mesmo se a tela já estava aberta.
    const search = r.search && { ...r.search, ...(r.search["voz"] ? { voz: Date.now() } : {}) };
    // Rotas e parâmetros vêm de routeVoice (testado); o cast evita amarrar o tipo de cada rota.
    void navigate({ to: r.to, ...(search ? { search } : {}) } as never);
    return true;
  };

  const { supported, state, error, partial, start, stop } = useSpeech((text, alts) => {
    setMsg(null);
    if (parseCommand(text) === "cancelar") {
      before.current = "";
      return;
    }
    const joined = before.current ? [`${before.current} ${text}`] : [];
    const all = [...joined, text, ...alts];
    for (const t of [...all.filter((x) => routeVoice(x)), ...all])
      if (open(t)) {
        before.current = "";
        tries.current = 0;
        return;
      }
    before.current = `${before.current} ${text}`.trim().split(" ").slice(-25).join(" ");
    tries.current++;
    const again = tries.current < 3;
    const t = again
      ? `Ouvi “${text}”. O que você quer fazer? Por exemplo: tomei o remédio, estou com dor, ou marcar consulta.`
      : "Ainda não entendi. Toque numa das partes da tela, ou tente falar de novo.";
    setMsg(t);
    if (!again) {
      before.current = "";
      tries.current = 0;
    }
    speak(t, again ? () => startRef.current() : undefined);
  });
  const startRef = useRef(start);
  startRef.current = start;

  if (!supported || hasWizard) return null;
  return (
    <div className="mb-5 space-y-2">
      <ListenButton
        listening={state === "listening"}
        partial={partial}
        label={label}
        onStart={() => {
          setMsg(null);
          start();
        }}
        onStop={stop}
        className="min-h-20 text-2xl"
      />
      {msg ? <ErrorBox>{msg}</ErrorBox> : null}
      {error ? <ErrorBox>{error}</ErrorBox> : null}
    </div>
  );
}

const isUrgent = (text: string) =>
  classifyEmergency(normalize(text)) === "maxima" ||
  /\b(socorro|cai|caiu|passando mal|desmai\w*|me machuquei)\b/.test(normalize(text));
