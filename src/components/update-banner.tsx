import { useEffect, useRef, useState } from "react";
import { RefreshCw, X } from "lucide-react";
import { setupPwa } from "@/lib/pwa";

const AUTO_SECONDS = 10;

/**
 * Atualização automática: quando sai versão nova, o app se atualiza sozinho em 10 segundos
 * (com "Atualizar agora" e "Depois"). Se a pessoa escolher "Depois", atualiza sozinho
 * na próxima vez que o app for aberto ou voltar para a tela.
 */
export function UpdateBanner() {
  const [update, setUpdate] = useState<(() => void) | null>(null);
  const [left, setLeft] = useState(AUTO_SECONDS);
  const [later, setLater] = useState(false);
  const fn = useRef<(() => void) | null>(null);

  useEffect(() => {
    void setupPwa((u) => {
      fn.current = u;
      setUpdate(() => u);
    });
    const onShow = () => {
      if (document.visibilityState === "visible" && fn.current) fn.current();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, []);

  useEffect(() => {
    if (!update || later) return;
    if (left <= 0) {
      update();
      return;
    }
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [update, later, left]);

  if (!update || later) return null;
  return (
    <div
      role="alert"
      className="fixed inset-x-0 top-0 z-50 bg-secondary p-3 text-secondary-foreground shadow-lg"
    >
      <div className="mx-auto flex max-w-xl flex-col items-center gap-2">
        <p className="text-center text-lg font-bold" aria-live="polite">
          Nova versão do Cuidar+. Atualizando em {left} segundos…
        </p>
        <div className="grid w-full grid-cols-2 gap-2">
          <button
            onClick={update}
            className="press inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-card px-4 text-lg font-bold text-foreground"
          >
            <RefreshCw className="size-6" aria-hidden /> Atualizar agora
          </button>
          <button
            onClick={() => setLater(true)}
            className="press inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-card px-4 text-lg font-bold"
          >
            <X className="size-6" aria-hidden /> Depois
          </button>
        </div>
      </div>
    </div>
  );
}
