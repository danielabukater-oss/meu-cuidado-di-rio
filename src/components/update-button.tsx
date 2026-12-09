import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { checkForUpdate } from "@/lib/pwa";
import { APP_VERSION } from "@/lib/version";
import { cn } from "@/lib/utils";
import { bigBtn } from "@/components/big-ui";

/**
 * Botão "Atualizar o app": procura versão nova e aplica na hora.
 * Se já estiver na mais nova, recarrega mesmo assim para garantir as últimas mudanças.
 */
export function UpdateButton({ compact = false }: { compact?: boolean }) {
  const [state, setState] = useState<"idle" | "busy" | "ok">("idle");
  const run = async () => {
    setState("busy");
    const found = await checkForUpdate().catch(() => false);
    if (found) return; // o app recarrega sozinho com a versão nova
    setState("ok");
    setTimeout(() => window.location.reload(), 1500);
  };
  return (
    <div className="space-y-1 text-center">
      <button
        onClick={() => void run()}
        disabled={state !== "idle"}
        className={cn(
          compact
            ? "press inline-flex min-h-12 items-center gap-2 rounded-xl border-2 bg-card px-4 text-base font-bold"
            : bigBtn("outline"),
        )}
      >
        <RefreshCw className={cn("size-6", state === "busy" ? "animate-spin" : "")} aria-hidden />
        {state === "busy"
          ? "Procurando…"
          : state === "ok"
            ? "Já está atualizado, recarregando…"
            : "Atualizar o app"}
      </button>
      <p className="text-sm text-muted-foreground">Versão {APP_VERSION}</p>
    </div>
  );
}
