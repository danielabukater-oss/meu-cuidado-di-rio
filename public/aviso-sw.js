// Tocar no aviso do remédio abre a agenda do Cuidar+.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL("remedios", self.registration.scope).href;
  e.waitUntil(
    self.clients.matchAll({ type: "window" }).then((abertas) => {
      const c = abertas[0];
      if (!c) return self.clients.openWindow(url);
      return c.focus().then((w) => w.navigate(url));
    }),
  );
});
