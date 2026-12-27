import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { syncNow, useHealthLink } from "@/lib/health-link";
import { loadChoice } from "@/lib/phone-choice";
import { nativePlatform } from "@/lib/native-health";

/**
 * Troca automática com o Samsung Health (pelo Health Connect), sem nada na tela: ao abrir o app,
 * ao voltar para ele e a cada 15 minutos com ele aberto. Ao abrir, busca também os dias anteriores.
 */
export function HealthAutoSync() {
  const qc = useQueryClient();
  const link = useHealthLink();
  const last = useRef(0);
  const at = link.log[0]?.at;

  useEffect(() => {
    if (at) void qc.invalidateQueries({ queryKey: ["vital_signs"] });
  }, [at, qc]);

  // Escolheu de quem é o celular em outro aparelho ou no navegador: vale aqui também.
  useEffect(() => {
    if (nativePlatform() === "android" && link.on) void loadChoice().catch(() => undefined);
  }, [link.on]);

  useEffect(() => {
    if (nativePlatform() !== "android" || !link.on) return;
    const go = () => {
      if (document.visibilityState !== "visible" || Date.now() - last.current < 60000) return;
      last.current = Date.now();
      void syncNow();
    };
    go();
    const t = setInterval(go, 15 * 60000);
    document.addEventListener("visibilitychange", go);
    window.addEventListener("online", go);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", go);
      window.removeEventListener("online", go);
    };
  }, [link.on]);
  return null;
}
