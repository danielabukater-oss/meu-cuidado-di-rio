// Troca real com o Health Connect, dentro do app instalado num Android de teste.
// Usa as mesmas regras do app (health-sync.ts); só o banco é de mentira. Sem login e sem dados de ninguém.
import fs from "node:fs";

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
        no(new Error(m.error?.message ?? x.exception?.description ?? x.exception?.value ?? x.text));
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

const COMMON = `
  const H = (m) => (o = {}) => Capacitor.nativePromise("Health", m, o);
  const real = { readSamples: H("readSamples"), queryAggregated: H("queryAggregated"), queryWorkouts: H("queryWorkouts"), saveSample: H("saveSample") };
  const at = (d, h, m = 0) => { const x = new Date(); x.setDate(x.getDate() - d); x.setHours(h, m, 0, 0); return x.toISOString(); };
  const same = (a, b) => +new Date(a) === +new Date(b);
  const log = [];
  const ok = (name, yes, info) => log.push({ name, ok: !!yes, info: yes ? undefined : JSON.stringify(info) });
`;
const STEPS = {
  // O outro app grava as medições dele no Health Connect.
  gravar: `
    const st = await H("isAvailable")();
    ok("Health Connect disponível", st.available, st);
    const w = (dataType, value, startDate, more = {}) => real.saveSample({ dataType, value, startDate, ...more });
    await w("bloodPressure", 131, at(3,8,15), { systolic: 131, diastolic: 84 });
    await w("bloodGlucose", 98, at(3,7));
    await w("heartRate", 64, at(3,9), { endDate: at(3,9,1) });
    await w("oxygenSaturation", 96, at(3,10));
    await w("bodyTemperature", 36.8, at(3,11));
    await w("weight", 72.3, at(6,7));
    await w("steps", 3200, at(1,9), { endDate: at(1,10) });
    await w("sleep", 420, at(2,23), { endDate: at(1,6) });
    ok("Outro app gravou as medições", true);`,
  // O Cuidar+ recebe tudo, envia o que foi digitado e troca de novo sem duplicar.
  trocar: `
    const types = ["bloodPressure","bloodGlucose","heartRate","oxygenSaturation","bodyTemperature","weight"];
    const auth = await H("checkAuthorization")({ read: [...types, "steps","sleep"], write: types });
    ok("Permissões do Cuidar+", !auth.readDenied.length && !auth.writeDenied.length, auth);
    const row = (tipo, valor, when, valor2) => ({ id: tipo, tipo, valor, valor2, unidade: "", medido_em: when, origem: "manual" });
    const rows = [row("pressao",128,at(2,8,15),82), row("glicemia",104,at(2,7)), row("batimentos",71,at(2,9)), row("saturacao",97,at(2,10)), row("temperatura",36.6,at(4,8)), row("peso",71.4,at(5,7))];
    const typed = rows.map((r) => JSON.stringify(r));
    const send = rows.map((r) => r.tipo);
    const db = { list: async () => rows, add: async (l) => { for (const r of l) { const i = rows.findIndex((x) => x.origem === r.origem && x.id_externo === r.id_externo); if (i >= 0) rows[i] = { ...rows[i], ...r }; else rows.push({ id: r.id_externo, ...r }); } } };
    const run = () => cuidarTroca.runSync({ phone: real, db, origem: "health_connect", send, receive: [...send, "passos", "sono"] });
    const r1 = await run();
    ok("Primeira troca sem erros", !r1.errors.length, r1);
    ok("Enviou as 6 medições digitadas", send.every((k) => r1.sent[k] === 1), r1);
    const got = (k) => rows.filter((r) => r.tipo === k && r.origem !== "manual");
    const is = (name, k, valor, more) => ok("Recebeu " + name, got(k).length === 1 && got(k)[0].valor === valor && (!more || more(got(k)[0])), got(k));
    is("pressão com mínima, data e app de origem", "pressao", 131, (r) => r.valor2 === 84 && same(r.medido_em, at(3,8,15)) && !!r.fonte);
    is("glicemia", "glicemia", 98); is("batimentos do dia", "batimentos", 64); is("saturação", "saturacao", 96);
    is("temperatura", "temperatura", 36.8); is("peso", "peso", 72.3); is("passos do dia", "passos", 3200); is("sono em minutos", "sono", 420);
    ok("O que foi digitado não mudou", typed.every((t, i) => JSON.stringify(rows[i]) === t), rows.slice(0, 6));
    const n = rows.length;
    const r2 = await run();
    ok("Segunda troca não reenvia nada", !r2.errors.length && !Object.keys(r2.sent).length, r2);
    // Os batimentos digitados entram no resumo daquele dia, que é calculado pelo celular.
    ok("Segunda troca não duplica", rows.length - n <= 1 && Object.keys(r2.got).every((k) => k === "batimentos"), { r2, novas: rows.slice(n) });
    const r3 = await run();
    ok("Terceira troca: nada novo", !Object.keys(r3.got).length && !Object.keys(r3.sent).length, r3);
    ok("Voz e envio de arquivo estão no app", ["SpeechRecognition","TextToSpeech","Share","Filesystem"].every((p) => Capacitor.PluginHeaders.some((h) => h.name === p)), Capacitor.PluginHeaders.map((h) => h.name));`,
  // O outro app enxerga o que foi digitado no Cuidar+, uma vez só.
  conferir: `
    const see = async (dataType) => (await real.readSamples({ dataType, startDate: at(20,0), endDate: new Date().toISOString(), limit: 100 })).samples.filter((s) => s.sourceId === "br.com.cuidarmais.app");
    const bp = await see("bloodPressure");
    ok("Outro app vê a pressão do Cuidar+ com valor e data", bp.length === 1 && bp[0].systolic === 128 && bp[0].diastolic === 82 && same(bp[0].startDate, at(2,8,15)), bp);
    for (const [t, v] of [["bloodGlucose",104],["heartRate",71],["oxygenSaturation",97],["bodyTemperature",36.6],["weight",71.4]]) {
      const l = await see(t);
      ok("Outro app vê " + t + " uma vez", l.length === 1 && Math.abs(l[0].value - v) < 0.05, l);
    }`,
};
const step = process.argv[2];
if (step === "trocar") await evaluate(fs.readFileSync("scripts/android/troca.js", "utf8") + ";0");
const out = await evaluate(`(async () => {${COMMON}${STEPS[step]}; return log; })()`);
for (const x of out) console.log(x.ok ? "OK  " : "ERRO", x.name, x.info ?? "");
ws.close();
if (out.some((x) => !x.ok)) process.exit(1);
