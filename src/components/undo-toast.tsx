import { useEffect, useRef } from "react";
import { X } from "lucide-react";

export type UndoMsg = { ok: boolean; t: string; undo?: () => Promise<void> };

/** Aviso preso embaixo da tela: aparece onde quer que a pessoa esteja, com Desfazer. */
export function UndoToast({
  msg,
  onClose,
  high = false,
}: {
  msg: UndoMsg;
  onClose: () => void;
  /** Já há uma barra presa embaixo: o aviso fica acima dela. */
  high?: boolean;
}) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!msg.ok) return;
    const t = setTimeout(() => close.current(), msg.undo ? 12000 : 6000);
    return () => clearTimeout(t);
  }, [msg]);
  return (
    <div
      className={`fixed inset-x-0 z-40 px-3 ${high ? "bottom-[calc(14.5rem+env(safe-area-inset-bottom))]" : "bottom-[calc(5rem+env(safe-area-inset-bottom))]"}`}
    >
      <div
        role={msg.ok ? "status" : "alert"}
        className={`mx-auto flex max-w-xl items-center gap-1 rounded-2xl border-2 p-1 pl-3 text-base font-bold leading-tight ${msg.ok ? "border-success bg-success-soft" : "border-destructive bg-card"}`}
      >
        <span className="min-w-0 flex-1">{msg.t}</span>
        {msg.undo ? (
          <button
            type="button"
            className="press min-h-12 shrink-0 rounded-xl border-2 bg-card px-3 text-base"
            onClick={() => void msg.undo?.()}
          >
            Desfazer
          </button>
        ) : null}
        <button
          type="button"
          aria-label="Fechar aviso"
          className="press flex size-12 shrink-0 items-center justify-center"
          onClick={onClose}
        >
          <X className="size-6" aria-hidden />
        </button>
      </div>
    </div>
  );
}
