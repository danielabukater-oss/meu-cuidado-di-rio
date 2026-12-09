import { useState } from "react";
import { Mic, MicOff, Check, X } from "lucide-react";
import { BigButton, ErrorBox } from "@/components/big-ui";
import { useSpeech, speak } from "@/lib/use-speech";
import { describeIntent, parseVoice, type VoiceIntent } from "@/lib/voice-parser";

/**
 * Botão grande "Falar". Ouve o idoso, mostra o que entendeu e pede SIM / NÃO.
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
  const { supported, state, error, start, stop } = useSpeech((text) => {
    const intent = parseVoice(text, { emergencyMode });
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

  const listening = state === "listening";
  return (
    <div className="space-y-2">
      <BigButton
        variant={listening ? "danger" : "outline"}
        onClick={listening ? stop : start}
        aria-pressed={listening}
        className="min-h-16 text-xl"
      >
        {listening ? <MicOff aria-hidden /> : <Mic aria-hidden />}
        {listening ? "Estou ouvindo… toque para parar" : label}
      </BigButton>
      {error ? <ErrorBox>{error}</ErrorBox> : null}
    </div>
  );
}
