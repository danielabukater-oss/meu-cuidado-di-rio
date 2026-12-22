import { useEffect } from "react";
import { useNow } from "@/components/med-ui";
import { alarmOn } from "@/lib/med-history";
import { brTime } from "@/lib/med-doses";
import { dayKey, groupsForDay } from "@/lib/med-schedule";
import { useMeds } from "@/lib/meds-data";

/**
 * Mostra o aviso do celular. O Chrome do Android só aceita pelo service worker
 * ("new Notification" dá erro lá); no computador sem service worker, usa o jeito comum.
 */
export async function showAlert(title: string, body: string, tag: string) {
  const opts = { body, tag, icon: `${import.meta.env.BASE_URL}icon-192-v2.png`, lang: "pt-BR" };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) return await reg.showNotification(title, opts);
  } catch {
    /* tenta do jeito comum */
  }
  try {
    new Notification(title, opts);
  } catch {
    /* este aparelho não mostra avisos */
  }
}

/**
 * Enquanto o app está aberto, em qualquer tela, avisa na hora de cada remédio com alarme ligado.
 * Com o app fechado, quem toca é o alarme do calendário do celular.
 */
export function MedAlerts() {
  const { medications, logs } = useMeds(1);
  const day = dayKey(useNow());
  const sig = JSON.stringify([
    day,
    medications.map((m) => [m.id, m.name, m.dosage, m.times, m.frequency]),
    logs.map((l) => [l.medicationId, l.scheduledFor, l.status]),
  ]);
  useEffect(() => {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const now = Date.now();
    const withBell = medications.filter((m) => alarmOn(m.frequency));
    const timers = groupsForDay(withBell, new Date(), logs).flatMap((g) => {
      const [h, mi] = g.time.split(":").map(Number);
      const wait = new Date().setHours(h ?? 0, mi ?? 0, 0, 0) - now;
      const pend = g.items.filter((i) => i.status === "pending" || i.status === "snoozed");
      if (wait <= 0 || !pend.length) return [];
      const title = `Cuidar+: ${g.label} – ${brTime(g.time)}`;
      const body = pend.map((i) => `${i.med.name} ${i.med.dosage}`).join(", ");
      return [setTimeout(() => void showAlert(title, body, `cuidar-${g.scheduledFor}`), wait)];
    });
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  return null;
}
