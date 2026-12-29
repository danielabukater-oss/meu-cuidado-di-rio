// Widgets num Android de teste: coloca os cinco, confere o texto na tela inicial e o toque.
// Pessoas e remédios inventados; nenhum banco é usado.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { abrirPagina } from "./pagina.mjs";

const APP = "br.com.cuidarmais.app";
const adb = (...a) => execFileSync("adb", a, { maxBuffer: 1e8 });
const sh = (c) => adb("shell", c).toString();
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const foto = (n) => fs.writeFileSync(`tela-widget-${n}.png`, adb("exec-out", "screencap", "-p"));
const tela = () => {
  sh("uiautomator dump /sdcard/t.xml");
  return sh("cat /sdcard/t.xml");
};
async function tocar(re, vezes = 8) {
  for (let i = 0; i < vezes; i++) {
    const agora = tela();
    // A tela inicial do celular simulado às vezes trava por lentidão: toca em "Wait". Se quem
    // travou foi o Cuidar+, continua sendo erro.
    if (/Launcher isn(&apos;|')t responding/.test(agora) && !/^Wait$/.test(re.source)) {
      console.log("A tela inicial do celular simulado travou: esperando");
      await tocar(/^Wait$/, 2);
      await espera(4000);
      continue;
    }
    for (const no of agora.match(/<node [^>]*>/g) ?? []) {
      const t = /text="([^"]*)"/.exec(no)?.[1] || /content-desc="([^"]*)"/.exec(no)?.[1] || "";
      const b = /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(no)?.slice(1).map(Number);
      if (!re.test(t) || !b) continue;
      sh(`input tap ${(b[0] + b[2]) >> 1} ${(b[1] + b[3]) >> 1}`);
      return t;
    }
    await espera(1500);
  }
  foto("erro");
  throw new Error(`Não achei ${re} na tela`);
}
async function pagina() {
  adb("forward", "--remove-all");
  const pid = sh(`pidof ${APP}`).trim();
  adb("forward", "tcp:9222", `localabstract:webview_devtools_remote_${pid}`);
  return abrirPagina();
}
const erros = [];
const ok = (nome, sim, info) => {
  console.log(sim ? "OK  " : "ERRO", nome, sim ? "" : JSON.stringify(info ?? ""));
  if (!sim) erros.push(nome);
};

const TUDO = ["remedios", "como", "consultas", "vacinas", "atividades"];
const pessoas = [
  { id: "", name: "Marina", mods: TUDO },
  { id: "ana", name: "Ana", mods: TUDO },
  { id: "jose", name: "Vó Lúcia", mods: TUDO },
];
const cfg = { me: "eu", owner: "eu", nome: "Marina", pessoas, acts: { yoga: "Yoga" }, chave: "k" };
const chama = (p, m, o = {}) =>
  p.evaluate(`Capacitor.nativePromise("CuidarWidgets", "${m}", ${JSON.stringify(o)})`);

let p = await pagina();
await chama(p, "setup", { ...cfg, url: "https://banco.invalid", key: "x" });
for (const tipo of ["remedios", "familia", "proximas", "anotar", "semana"]) {
  const r = await chama(p, "pin", { tipo, owner: "eu", pessoa: "ana" });
  ok(`Pediu o widget ${tipo}`, r.ok, r);
  await espera(2500);
  if (tipo === "remedios") foto("pedido");
  await tocar(/^(add( to home screen| automatically)?|adicionar.*)$/i);
  await espera(2500);
}

// A última busca, como se tivesse acabado de vir do banco.
const agora = Date.now();
const hoje = sh("date +%Y-%m-%d").trim();
const dia = (n) => new Date(Date.parse(`${hoje}T12:00Z`) + n * 864e5).toISOString().slice(0, 10);
const h = Number(sh("date +%H"));
const hora = (n) => `${String(Math.min(23, Math.max(0, h + n))).padStart(2, "0")}:00`;
const med = (id, p, name, times) => ({
  id,
  p,
  name,
  times,
  freq: { type: "daily" },
  from: dia(-30),
  to: null,
  on: true,
});
const meds = [
  med("a", "ana", "Amoxicilina", [hora(-1), hora(2)]),
  med("b", "ana", "Vitamina D", [hora(2)]),
  med("c", "jose", "Losartana", [hora(-3)]),
];
const doses = [{ m: "c", at: `${hoje}T${hora(-3)}`, s: "taken" }];
for (let i = 1; i < 7; i++) {
  doses.push({ m: "a", at: `${dia(-i)}T${hora(-1)}`, s: "taken" });
  doses.push({ m: "a", at: `${dia(-i)}T${hora(2)}`, s: i === 3 ? "missed" : "taken" });
  doses.push({ m: "b", at: `${dia(-i)}T${hora(2)}`, s: "taken" });
}
const dados = {
  meds,
  doses,
  next: [
    {
      k: "consulta",
      p: "ana",
      at: `${dia(1)}T14:00:00+00:00`,
      title: "Dra. Lia",
      more: "Pediatria",
    },
    { k: "vacina", p: "ana", at: dia(5), time: "09:30", title: "Febre amarela", more: null },
    { k: "consulta", p: null, at: `${dia(2)}T14:00:00+00:00`, title: "Dr. Rui", more: null },
  ],
  vitals: [{ p: "ana", k: "temperatura", v: 37.2, v2: null, at: `${dia(-1)}T12:00:00+00:00` }],
  feel: [{ p: "ana", title: "Tosse", n: 2, at: `${dia(-1)}T12:00:00+00:00` }],
};
const arq = `/data/data/${APP}/no_backup/widgets.json`;
const cofre = JSON.parse(sh(`run-as ${APP} cat ${arq}`));
ok("Cada widget sabe de quem é", Object.values(cofre.donos ?? {}).length === 5, cofre.donos);
cofre.buscas = { eu: { em: agora, dados } };
fs.writeFileSync("cofre.json", JSON.stringify(cofre));
adb("push", "cofre.json", "/data/local/tmp/cofre.json");
sh(`chmod 644 /data/local/tmp/cofre.json; run-as ${APP} cp /data/local/tmp/cofre.json ${arq}`);
await chama(p, "refresh");
await espera(4000);
p.fechar();

sh("input keyevent HOME");
await espera(2500);
// O celular mostra a última página: volta para a primeira.
for (let i = 0; i < 6; i++) sh("input swipe 150 1500 900 1500 200");
sh("input keyevent HOME"); // sai da página do Google, à esquerda da primeira
await espera(2000);
const vistos = [];
for (let i = 1; i <= 5; i++) {
  foto(i);
  vistos.push(tela());
  sh("input swipe 900 1500 150 1500 200");
  await espera(1500);
}
const tudo = vistos.join("\n");
for (const [nome, re] of [
  ["Remédios: avisa o que está sem anotação", /Sem anotação: \d+h/],
  ["Família: as três pessoas", /Vó Lúcia/],
  ["Família: quem tomou aparece em dia", /Tomou tudo hoje/],
  ["Próximas: consulta de amanhã", /Amanhã às/],
  ["Próximas: vacina", /Vacina Febre amarela/],
  ["Anotar: botões", /Medição/],
  ["Semana: conta das doses", /7 dias: tomou \d+ de \d+/],
])
  ok(nome, re.test(tudo));

// Toca em "Medição": o app abre com a tela e a pessoa certas.
for (let i = 0; i < 6; i++) sh("input swipe 150 1500 900 1500 200");
sh("input keyevent HOME"); // sai da página do Google, à esquerda da primeira
await espera(2000);
for (let i = 0; i < 5 && !/text="Medição"/.test(tela()); i++) {
  sh("input swipe 900 1500 150 1500 200");
  await espera(1200);
}
await tocar(/^Medição$/);
await espera(6000);
p = await pagina();
const t = await chama(p, "take");
ok("Toque abre na pessoa certa", t.vai === "medir" && t.pessoa === "ana" && t.owner === "eu", t);
ok("O toque vale uma vez só", !(await chama(p, "take")).vai);
await chama(p, "clear");
await espera(1500);
ok("Sair apaga tudo do celular", !/Amoxicilina/.test(sh(`run-as ${APP} cat ${arq} 2>&1 || true`)));
p.fechar();
if (erros.length) process.exit(1);
