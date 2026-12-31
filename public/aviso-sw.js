// Avisos do Cuidar+: mostra o que chega com o app fechado e, ao tocar, abre a tela certa.
self.addEventListener("push", (e) => {
  let m = {};
  try {
    m = e.data.json();
  } catch {
    /* sem texto: mostra o aviso comum */
  }
  e.waitUntil(
    self.registration.showNotification(m.t || "Cuidar+", {
      body: m.b || "Toque para abrir.",
      tag: m.k || "aviso",
      icon: new URL("icon-192-v2.png", self.registration.scope).href,
      lang: "pt-BR",
      data: { u: m.u || "app" },
    }),
  );
});

// A tela pergunta se esta versão já sabe receber avisos.
self.addEventListener("message", (e) => {
  if (e.data && e.data.type === "AVISOS?") e.ports[0]?.postMessage(true);
});

// Sem tela no aviso (lembrete de remédio com o app aberto): abre os remédios.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const scope = self.registration.scope;
  let url = new URL(e.notification.data?.u || "remedios", scope).href;
  if (!url.startsWith(scope)) url = scope;
  e.waitUntil(
    self.clients.matchAll({ type: "window" }).then((abertas) => {
      const c = abertas[0];
      if (!c) return self.clients.openWindow(url);
      return c.focus().then((w) => w.navigate(url));
    }),
  );
});
