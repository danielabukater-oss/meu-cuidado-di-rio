import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { setupPwa } from "@/lib/pwa";

export function UpdateBanner() {
  const [update, setUpdate] = useState<(() => void) | null>(null);
  useEffect(() => {
    void setupPwa((fn) => setUpdate(() => fn));
  }, []);
  if (!update) return null;
  return (
    <div
      role="alert"
      className="fixed inset-x-0 top-0 z-50 bg-secondary p-3 text-secondary-foreground shadow-lg"
    >
      <div className="mx-auto flex max-w-xl flex-col items-center gap-2 sm:flex-row">
        <p className="text-lg font-bold">Nova versão disponível</p>
        <button
          onClick={update}
          className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-card px-5 text-lg font-bold text-foreground sm:w-auto"
        >
          <RefreshCw className="size-6" aria-hidden /> Atualizar
        </button>
      </div>
    </div>
  );
}
