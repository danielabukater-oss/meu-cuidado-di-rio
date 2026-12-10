import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Mic, MicOff } from "lucide-react";
import { BigButton, ErrorBox } from "@/components/big-ui";
import { speak, useSpeech } from "@/lib/use-speech";
import { routeVoice } from "@/lib/voice-tools";

/**
 * "Pedir por voz": SEMPRE o primeiro item de cada tela (Premissa nº 2).
 * A pessoa fala o que quer ("estou com dor nas costas", "tomei o remédio",
 * "cadastrar remédio") e o app abre a função certa, já com o assistente guiado.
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
  const [msg, setMsg] = useState<string | null>(null);
  const { supported, state, error, start, stop } = useSpeech((text) => {
    setMsg(null);
    if (onText?.(text)) return;
    const r = routeVoice(text);
    if (!r) {
      const t = `Não entendi “${text}”. Fale, por exemplo: tomei o remédio, estou com dor, ou marcar consulta.`;
      setMsg(t);
      speak(t);
      return;
    }
    speak(r.say);
    // Rotas e parâmetros vêm de routeVoice (testado); o cast evita amarrar o tipo de cada rota.
    void navigate({ to: r.to, ...(r.search ? { search: r.search } : {}) } as never);
  });

  if (!supported) return null;
  const listening = state === "listening";
  return (
    <div className="mb-5 space-y-2">
      <BigButton
        variant={listening ? "danger" : "primary"}
        onClick={listening ? stop : start}
        aria-pressed={listening}
        className="min-h-20 text-2xl"
      >
        {listening ? <MicOff aria-hidden /> : <Mic aria-hidden />}
        {listening ? "Estou ouvindo… fale agora" : label}
      </BigButton>
      {msg ? <ErrorBox>{msg}</ErrorBox> : null}
      {error ? <ErrorBox>{error}</ErrorBox> : null}
    </div>
  );
}
