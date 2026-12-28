// Conversa com a página aberta dentro do app instalado no Android de teste.
export async function abrirPagina() {
  let page;
  for (let i = 0; i < 20 && !page; i++) {
    const list = await fetch("http://127.0.0.1:9222/json")
      .then((r) => r.json())
      .catch(() => []);
    page = list.find((x) => x.type === "page" && /^https/.test(x.url));
    if (!page) await new Promise((r) => setTimeout(r, 2000));
  }
  if (!page) throw new Error("O app não abriu a página");
  console.log("Página:", page.url, "|", page.title);
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, no) => ((ws.onopen = ok), (ws.onerror = no)));
  let id = 0;
  const evaluate = (expression) =>
    new Promise((ok, no) => {
      const mine = ++id;
      const on = (e) => {
        const m = JSON.parse(e.data);
        if (m.id !== mine) return;
        ws.removeEventListener("message", on);
        const x = m.result?.exceptionDetails;
        if (m.error || x)
          no(
            new Error(m.error?.message ?? x.exception?.description ?? x.exception?.value ?? x.text),
          );
        else ok(m.result.result.value);
      };
      ws.addEventListener("message", on);
      ws.send(
        JSON.stringify({
          id: mine,
          method: "Runtime.evaluate",
          params: { expression, awaitPromise: true, returnByValue: true },
        }),
      );
    });

  return { evaluate, fechar: () => ws.close() };
}
