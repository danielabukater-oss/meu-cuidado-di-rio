// Single service-worker registrar. Never registers in dev, iframes or Lovable previews.
function blocked(): boolean {
  if (!import.meta.env.PROD) return true;
  if (window.self !== window.top) return true;
  const h = window.location.hostname.toLowerCase();
  if (new URLSearchParams(window.location.search).get("sw") === "off") return true;
  const label = h.split(".")[0] ?? "";
  if (/\.(lovable\.app|gpt-eng\.com|gptengineer\.run)$/.test(h)) {
    if (/^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/.test(label)) return true;
    if (/^project--.+-dev$/.test(label)) return true;
  }
  if (/(^|\.)lovableproject(-dev)?\.com$/.test(h)) return true;
  if (/(^|\.)beta\.lovable\.dev$/.test(h)) return true;
  return false;
}

export async function setupPwa(onNeedRefresh: (update: () => void) => void) {
  if (!("serviceWorker" in navigator)) return;
  if (blocked()) {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.allSettled(
      regs.filter((r) => (r.active?.scriptURL ?? "").endsWith("/sw.js")).map((r) => r.unregister()),
    );
    return;
  }
  const { registerSW } = await import("virtual:pwa-register");
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      onNeedRefresh(() => void updateSW(true));
    },
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      // Atualização remota: confere a cada abertura/volta ao app e a cada 30 min.
      setInterval(() => void reg.update(), 30 * 60 * 1000);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") void reg.update();
      });
      window.addEventListener("online", () => void reg.update());
      void (async () => {
        try {
          const cache = await caches.open(`workbox-runtime-${reg.scope}`);
          if (!(await cache.match(location.pathname))) await cache.add(location.pathname);
        } catch {
          /* ignore */
        }
      })();
    },
  });
}

export function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** Procura nova versão agora. Se houver, aplica e recarrega. Retorna se achou. */
export async function checkForUpdate(): Promise<boolean> {
  if (!("serviceWorker" in navigator)) return false;
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return false;
  await reg.update().catch(() => undefined);
  const waiting = reg.waiting ?? reg.installing;
  if (!waiting) return false;
  navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), {
    once: true,
  });
  reg.waiting?.postMessage({ type: "SKIP_WAITING" });
  return true;
}
