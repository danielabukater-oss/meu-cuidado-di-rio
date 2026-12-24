import { Mic } from "lucide-react";
import { BigButton } from "@/components/big-ui";

/** Botão do microfone. Enquanto ouve, dá lugar ao aviso: termina sozinho no silêncio. */
export function ListenButton({
  listening,
  partial,
  label,
  onStart,
  variant = "primary",
  className = "min-h-16 text-xl",
}: {
  listening: boolean;
  partial: string;
  label: string;
  onStart: () => void;
  variant?: "primary" | "outline";
  className?: string;
}) {
  if (listening)
    return (
      <div
        role="status"
        aria-live="off"
        className="flex min-h-16 items-center gap-3 rounded-2xl border-2 border-dashed p-3 text-xl font-bold"
      >
        <Mic className="size-8 shrink-0 animate-pulse text-destructive" aria-hidden />
        <span className="min-w-0 break-words">
          {partial ? `Ouvindo: ${partial}…` : "Estou ouvindo. Fale com calma."}
        </span>
      </div>
    );
  return (
    <BigButton type="button" variant={variant} onClick={onStart} className={className}>
      <Mic aria-hidden />
      {label}
    </BigButton>
  );
}
