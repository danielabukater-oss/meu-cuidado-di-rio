import { Mic, Square } from "lucide-react";
import { BigButton } from "@/components/big-ui";

/** Botão do microfone: mostra o que está ouvindo e deixa a pessoa dizer que terminou. */
export function ListenButton({
  listening,
  partial,
  label,
  onStart,
  onStop,
  variant = "primary",
  className = "min-h-16 text-xl",
}: {
  listening: boolean;
  partial: string;
  label: string;
  onStart: () => void;
  onStop: () => void;
  variant?: "primary" | "outline";
  className?: string;
}) {
  return (
    <div className="space-y-2">
      {listening ? (
        <p className="rounded-2xl border-2 border-dashed p-3 text-xl font-bold" aria-live="off">
          {partial ? `Ouvindo: ${partial}…` : "Estou ouvindo. Fale com calma."}
        </p>
      ) : null}
      <BigButton
        type="button"
        variant={listening ? "danger" : variant}
        onClick={listening ? onStop : onStart}
        aria-pressed={listening}
        className={className}
      >
        {listening ? <Square aria-hidden /> : <Mic aria-hidden />}
        {listening ? "Terminei de falar" : label}
      </BigButton>
    </div>
  );
}
