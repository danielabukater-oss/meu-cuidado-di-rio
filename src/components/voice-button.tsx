import { useState } from "react";
import { Check, X } from "lucide-react";
import { BigButton, ErrorBox } from "@/components/big-ui";
import { ListenButton } from "@/components/listen-button";
import { useSpeech, speak } from "@/lib/use-speech";
import { describeIntent, normalize, parseVoice, type VoiceIntent } from "@/lib/voice-parser";

const NOT_EMERGENCY =
  /\b(sem querer|engano|enganei|nao foi nada|nao e nada|cancela|cancelar|era teste|so testando|estou bem|to bem|nao preciso)\b/;

/**
 * Botão grande "Falar". Ouve a pessoa, mostra o que entendeu e pede SIM / NÃO.
 * Só chama onConfirm depois do SIM. Se o navegador não tem voz, não aparece.
 */
export function VoiceButton({
  onConfirm,
  label = "Falar",
  emergencyMode = false,
  accept,
}: {
  onConfirm: (intent: VoiceIntent) => void;
  label?: string;
  emergencyMode?: boolean;
  /** Quais tipos de comando esta tela aceita (padrão: todos menos "unknown"). */
  accept?: VoiceIntent["kind"][];
}) {
  const [pending, setPending] = useState<VoiceIntent | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const { supported, state, error, partial, start, stop } = useSpeech((text, alts) => {
    setNote(null);
    // Tocou sem querer: não dispara o pedido de ajuda.
    if (emergencyMode && NOT_EMERGENCY.test(normalize(text))) {
      setNote("Tudo bem, não pedi ajuda.");
      speak("Tudo bem, não pedi ajuda. Se precisar, toque no botão vermelho.");
      return;
    }
    let intent = parseVoice(text, { emergencyMode });
    // O celular pode ter ouvido errado: vale a forma mais grave entre as que ele entendeu.
    for (const a of alts) {
      const i = parseVoice(a, { emergencyMode });
      if (i.kind === "emergency" && i.level === "maxima") intent = i;
    }
    const ok = intent.kind !== "unknown" && (!accept || accept.includes(intent.kind));
    const shown: VoiceIntent = ok ? intent : { kind: "unknown", text };
    // Emergência não espera confirmação.
    if (shown.kind === "emergency") return onConfirm(shown);
    setPending(shown);
    speak(
      shown.kind === "unknown" ? describeIntent(shown) : `${describeIntent(shown)}. Está certo?`,
    );
  });

  if (!supported) return null;

  if (pending) {
    const unknown = pending.kind === "unknown";
    return (
      <section
        aria-live="polite"
        className="space-y-3 rounded-2xl border-2 border-primary bg-card p-4"
      >
        <p className="text-2xl font-bold">{describeIntent(pending)}</p>
        {unknown ? (
          <BigButton variant="outline" onClick={() => setPending(null)}>
            Tentar de novo
          </BigButton>
        ) : (
          <>
            <p className="text-xl">Está certo?</p>
            <div className="grid grid-cols-2 gap-3">
              <BigButton
                variant="secondary"
                onClick={() => {
                  onConfirm(pending);
                  setPending(null);
                }}
              >
                <Check aria-hidden /> SIM
              </BigButton>
              <BigButton variant="outline" onClick={() => setPending(null)}>
                <X aria-hidden /> NÃO
              </BigButton>
            </div>
          </>
        )}
      </section>
    );
  }

  return (
    <div className="space-y-2">
      <ListenButton
        listening={state === "listening"}
        partial={partial}
        label={label}
        variant="outline"
        onStart={start}
        onStop={stop}
      />
      {note ? <p className="rounded-2xl border-2 p-3 text-lg font-bold">{note}</p> : null}
      {error ? <ErrorBox>{error}</ErrorBox> : null}
    </div>
  );
}
