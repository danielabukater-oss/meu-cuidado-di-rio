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
      // Sem internet ou servidor lento, o navegador recusa a busca do sw.js: não é erro do app,
      // só tenta de novo na próxima vez. Por isso o .catch (antes virava "erro" na gerência).
      const check = () => {
        if (!navigator.onLine) return;
        reg.update().catch(() => undefined);
      };
      setInterval(check, 30 * 60 * 1000);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") check();
      });
      window.addEventListener("online", check);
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

/** Pré-visualização do Lovable, desenvolvimento ou iframe: aqui não há app para atualizar/instalar. */
export function isPreview(): boolean {
  return typeof window !== "undefined" && blocked();
}

/**
 * Procura nova versão agora. "updating": achou e vai recarregar sozinho;
 * "latest": já está na mais nova; "unavailable": sem service worker (pré-visualização, navegador antigo).
 */
export async function checkForUpdate(): Promise<"updating" | "latest" | "unavailable"> {
  if (!("serviceWorker" in navigator) || blocked()) return "unavailable";
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return "unavailable";
  await reg.update().catch(() => undefined);
  const sw = reg.waiting ?? reg.installing;
  if (!sw) return "latest";
  navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), {
    once: true,
  });
  const activate = (w: ServiceWorker) => w.postMessage({ type: "SKIP_WAITING" });
  if (reg.waiting) activate(reg.waiting);
  else
    sw.addEventListener("statechange", () => {
      if (sw.state === "installed") activate(sw);
    });
  // Garantia: se o navegador não trocar sozinho, recarrega.
  setTimeout(() => window.location.reload(), 10000);
  return "updating";
}
