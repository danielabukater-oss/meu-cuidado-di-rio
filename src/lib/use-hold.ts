import { useEffect, useRef, useState } from "react";

export const HOLD_MS = 2000;

/** Segurar o botão por 2 segundos faz outra coisa; toque normal continua o clique. */
export function useHold(onHold: () => void) {
  const [holding, setHolding] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<[number, number]>([0, 0]);
  const fired = useRef(false);
  const act = useRef(onHold);
  act.current = onHold;
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
  };
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return {
    holding,
    /** O clique que vem depois de segurar não conta como toque. */
    held: () => {
      const v = fired.current;
      fired.current = false;
      return v;
    },
    bind: {
      onPointerDown: (e: React.PointerEvent) => {
        fired.current = false;
        start.current = [e.clientX, e.clientY];
        setHolding(true);
        timer.current = setTimeout(() => {
          fired.current = true;
          stop();
          if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(40);
          act.current();
        }, HOLD_MS);
      },
      // Rolou a tela: não era para segurar.
      onPointerMove: (e: React.PointerEvent) => {
        const [x, y] = start.current;
        if (timer.current && Math.hypot(e.clientX - x, e.clientY - y) > 12) stop();
      },
      onPointerUp: stop,
      onPointerCancel: stop,
      onPointerLeave: stop,
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    },
  };
}
