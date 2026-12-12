import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { checkForUpdate } from "@/lib/pwa";
import { versionLabel } from "@/lib/version";
import { bigBtn, Success } from "@/components/big-ui";

/** "Atualizar o app": procura versão nova e aplica na hora (o app recarrega sozinho). */
export function UpdateButton() {
  const [state, setState] = useState<"idle" | "busy" | "updating" | "latest" | "unavailable">(
    "idle",
  );
  const run = async () => {
    setState("busy");
    const r = await checkForUpdate().catch(() => "unavailable" as const);
    setState(r);
    if (r !== "updating") setTimeout(() => window.location.reload(), 2500); // garante a última versão da página
  };
  const text = {
    idle: "Atualizar o app",
    busy: "Procurando…",
    updating: "Atualizando… o app vai reabrir",
    latest: "Já está na versão mais nova",
    unavailable: "Recarregando a versão mais nova…",
  }[state];
  return (
    <div className="space-y-2">
      <button onClick={() => void run()} disabled={state !== "idle"} className={bigBtn("outline")}>
        <RefreshCw
          className={state === "busy" || state === "updating" ? "animate-spin" : ""}
          aria-hidden
        />{" "}
        {text}
      </button>
      {state === "latest" ? (
        <Success>Tudo certo, você já tem a versão de {versionLabel()}.</Success>
      ) : null}
      <p className="text-center text-base text-muted-foreground">
        Versão de {versionLabel()} · o app também se atualiza sozinho
      </p>
    </div>
  );
}
