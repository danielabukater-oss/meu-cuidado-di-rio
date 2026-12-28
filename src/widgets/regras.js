// O que cada widget mostra. Funções puras, em JavaScript simples: este arquivo vai como texto
// dentro do widget do iPhone (iphone.js) e roda sem o app. O Android tem as mesmas regras em
// scripts/android/widgets/java/Regras.java: mudou aqui, mude lá.
// Regras de dose iguais às de src/lib/med-schedule.ts e med-doses.ts (há teste que compara).
//
// Cuidado que vale mais que tudo: "ninguém anotou" nunca vira "não tomou", e o widget nunca diz
// que falta remédio com dado velho. Sem conferir depois do horário, a situação é "conferir".

const pad2 = (n) => String(n).padStart(2, "0");
const diaDe = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const horaCurta = (t) => `${Number(t.slice(0, 2))}h${t.slice(3, 5) === "00" ? "" : t.slice(3, 5)}`;
const naData = (dia, hora) => {
  const [y, m, d] = dia.split("-").map(Number);
  const [h, mi] = (hora || "12:00").split(":").map(Number);
  return new Date(y, m - 1, d, h, mi);
};
const maisDias = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);
const difDias = (a, b) =>
  Math.round(
    (Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) -
      Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) /
      86400000,
  );
const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MES = "jan fev mar abr mai jun jul ago set out nov dez".split(" ");
/** "hoje", "amanhã", "ontem", "há 5 dias" ou "sex, 15 jan". */
function diaTexto(d, agora) {
  const n = difDias(agora, d);
  if (n === 0) return "hoje";
  if (n === 1) return "amanhã";
  if (n === -1) return "ontem";
  if (n < 0) return `há ${-n} dias`;
  return `${SEMANA[d.getDay()]}, ${d.getDate()} ${MES[d.getMonth()]}`;
}
const horaDe = (d) => horaCurta(`${pad2(d.getHours())}:${pad2(d.getMinutes())}`);
const maiuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Horários do remédio no dia. */
function horarios(m, dia, semana) {
  const f = m.freq || { type: "daily" };
  if (!m.on || dia < m.from || (m.to && dia > m.to) || f.type === "as_needed") return [];
  if (f.type === "weekdays" && !(f.days || []).includes(semana)) return [];
  if (f.type === "interval") {
    const [h0, m0] = String(f.firstTime || "0:00")
      .split(":")
      .map(Number);
    const passo = Math.max(1, Math.round(f.everyHours));
    const out = [];
    for (let h = h0 || 0; h < 24; h += passo) out.push(`${pad2(h)}:${pad2(m0 || 0)}`);
    return out;
  }
  return [...new Set(m.times || [])].sort();
}

/** Do mais urgente para o mais tranquilo. */
const ORDEM = ["falta", "agora", "conferir", "depois", "nao", "tomou"];
const VALE = 60 * 60000; // depois de 1 hora sem conferir, não afirma mais que falta
const TOLERA = 30 * 60000; // 30 min para anotar, como o aviso à família no app

function situacao(log, prevista, vistoEm, agora) {
  if (log === "taken") return "tomou";
  if (log === "skipped") return "nao";
  if (prevista > agora) return "depois";
  if (vistoEm < prevista || agora - vistoEm > VALE) return "conferir";
  return agora - prevista < TOLERA ? "agora" : "falta";
}

/** Remédios de hoje, um grupo por horário. */
function grupos(dados, pessoa, vistoEm, agora) {
  const dia = diaDe(agora);
  const logs = new Map(dados.doses.map((d) => [`${d.m}|${d.at}`, d.s]));
  const por = new Map();
  for (const m of dados.meds) {
    if ((m.p || "") !== pessoa) continue;
    for (const t of horarios(m, dia, agora.getDay())) {
      const s = situacao(logs.get(`${m.id}|${dia}T${t}`), naData(dia, t), vistoEm, agora);
      if (!por.has(t)) por.set(t, []);
      por.get(t).push({ nome: m.name, s });
    }
  }
  return [...por.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([hora, itens]) => {
      const s = ORDEM.find((o) => itens.some((i) => i.s === o));
      const nomes = itens.filter((i) => i.s === s).map((i) => i.nome);
      return { hora, s, nomes: nomes.sort((a, b) => a.localeCompare(b, "pt-BR")) };
    });
}

const listar = (l) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} e ${l.at(-1)}`);

/** Situação do dia numa frase. tom: ok, aviso, alerta ou neutro. */
function resumo(gs) {
  const de = (s) => gs.filter((g) => g.s === s).map((g) => horaCurta(g.hora));
  const falta = de("falta");
  const agora = de("agora");
  const conferir = de("conferir");
  const nao = de("nao");
  const depois = de("depois");
  if (!gs.length) return { tom: "neutro", texto: "Nenhum remédio hoje" };
  if (falta.length) return { tom: "alerta", texto: `Sem anotação: ${listar(falta)}` };
  if (agora.length) return { tom: "aviso", texto: `Hora do remédio: ${listar(agora)}` };
  if (conferir.length)
    return { tom: "neutro", texto: `Não consegui conferir: ${listar(conferir)}` };
  if (nao.length) return { tom: "aviso", texto: `Marcou que não tomou: ${listar(nao)}` };
  if (depois.length === gs.length) return { tom: "ok", texto: `Próximo remédio: ${depois[0]}` };
  if (depois.length) return { tom: "ok", texto: `Em dia · próximo: ${depois[0]}` };
  return { tom: "ok", texto: "Tomou tudo hoje" };
}

const ICONE = {
  tomou: "ok",
  nao: "nao",
  falta: "alerta",
  agora: "remedios",
  conferir: "atualizar",
  depois: "depois",
};
const TOM = {
  tomou: "ok",
  nao: "aviso",
  falta: "alerta",
  agora: "aviso",
  conferir: "neutro",
  depois: "neutro",
};
const DIZ = {
  tomou: "Tomou",
  nao: "Marcou que não tomou",
  falta: "Sem anotação",
  agora: "Hora de tomar",
  conferir: "Não consegui conferir",
  depois: "Mais tarde",
};

/** Consultas, vacinas e exercícios que ainda vão acontecer. */
function proximas(dados, pessoa, partes, nomesEx, agora) {
  const PARTE = { consulta: "consultas", vacina: "vacinas", exercicio: "atividades" };
  const COR = { consulta: "consultas", vacina: "vacinas", exercicio: "exercicio" };
  const VAI = { consulta: "consultas", vacina: "vacinas", exercicio: "exercicios" };
  const out = [];
  for (const x of dados.next) {
    if ((x.p || "") !== pessoa || !partes.includes(PARTE[x.k])) continue;
    const diaTodo = x.at.length === 10;
    const d = diaTodo ? naData(x.at, x.time || "23:59") : new Date(x.at);
    if (d < agora) continue;
    const hora = diaTodo ? (x.time ? ` às ${horaCurta(x.time)}` : "") : ` às ${horaDe(d)}`;
    const nome =
      x.k === "exercicio" ? nomesEx[x.title] || maiuscula(x.title) : x.title || "Consulta";
    out.push({
      ordem: +d,
      icone: x.k,
      tom: COR[x.k],
      titulo: maiuscula(diaTexto(d, agora) + hora),
      texto: [x.k === "vacina" ? `Vacina ${nome}` : nome, x.more].filter(Boolean).join(" · "),
      vai: VAI[x.k],
      pessoa,
    });
  }
  return out.sort((a, b) => a.ordem - b.ordem);
}

const virgula = (n) => String(Math.round(n * 10) / 10).replace(".", ",");
const MEDIDA = {
  pressao: (v) => ["Pressão", v.v2 == null ? virgula(v.v) : `${virgula(v.v)}/${virgula(v.v2)}`],
  glicemia: (v) => ["Glicemia", `${virgula(v.v)} mg/dL`],
  temperatura: (v) => ["Temperatura", `${virgula(v.v)} °C`],
  saturacao: (v) => ["Saturação", `${virgula(v.v)}%`],
  peso: (v) => ["Peso", `${virgula(v.v)} kg`],
};

/** Últimos 7 dias: tomadas de quantas previstas (hoje, só o que já foi respondido). */
function semana(dados, pessoa, agora) {
  const meds = dados.meds.filter((m) => (m.p || "") === pessoa);
  const comHora = new Set(meds.filter((m) => (m.freq || {}).type !== "as_needed").map((m) => m.id));
  const hoje = diaDe(agora);
  const out = [];
  for (let i = 6; i >= 0; i--) {
    const d = maisDias(agora, -i);
    const dia = diaDe(d);
    const doses = new Map();
    for (const m of meds)
      for (const t of horarios(m, dia, d.getDay())) doses.set(`${m.id}|${dia}T${t}`, "");
    for (const l of dados.doses)
      if (l.at.slice(0, 10) === dia && comHora.has(l.m) && l.s !== "snoozed")
        doses.set(`${l.m}|${l.at}`, l.s);
    const s = [...doses.values()];
    const tomou = s.filter((x) => x === "taken").length;
    const previstas =
      dia === hoje ? s.filter((x) => x === "taken" || x === "skipped").length : s.length;
    out.push({ nome: i ? maiuscula(SEMANA[d.getDay()]) : "Hoje", tomou, previstas });
  }
  return out;
}

const BOTOES = [
  { parte: "como", icone: "sentir", tom: "como", texto: "Sintoma", vai: "sentir" },
  { parte: "como", icone: "medir", tom: "como", texto: "Medição", vai: "medir" },
  { parte: "consultas", icone: "consulta", tom: "consultas", texto: "Consulta", vai: "consulta" },
  { parte: "remedios", icone: "remedios", tom: "remedios", texto: "Remédio", vai: "remedios" },
  {
    parte: "atividades",
    icone: "exercicio",
    tom: "exercicio",
    texto: "Exercício",
    vai: "exercicio",
  },
  { parte: "vacinas", icone: "vacina", tom: "vacinas", texto: "Vacina", vai: "vacina" },
];

/**
 * Monta um widget. c = { tipo, pessoa, pessoas: [{ id, name, mods }], acts }.
 * dados = resposta de widget_feed (null = ainda não buscou), vistoEm e agora = Date.
 */
function montar(c, dados, vistoEm, agora) {
  const quem = c.pessoas.find((p) => p.id === c.pessoa) || c.pessoas[0];
  const v = {
    titulo: quem.name,
    sub: "",
    icone: "familia",
    cor: "neutro",
    vai: "dia",
    pessoa: quem.id,
    faixa: null,
    linhas: [],
    botoes: [],
    dias: [],
  };
  if (c.tipo === "anotar") {
    v.sub = "Toque para anotar";
    v.icone = "mais";
    v.botoes = BOTOES.filter((b) => quem.mods.includes(b.parte));
    return v;
  }
  if (!dados) {
    v.faixa = { tom: "neutro", texto: "Ainda não consegui buscar" };
    v.sub = "Confira a internet";
    return v;
  }
  const dia = difDias(vistoEm, agora) === 0 ? "" : `${diaTexto(vistoEm, agora)} às `;
  const velho = agora - vistoEm > VALE;
  v.sub = `${velho ? "Sem conferir desde" : "Conferido às"} ${dia}${horaDe(vistoEm)}`;

  if (c.tipo === "familia") {
    v.titulo = "Família";
    v.linhas = c.pessoas
      .map((p) => {
        const tem = p.mods.includes("remedios");
        const r = tem ? resumo(grupos(dados, p.id, vistoEm, agora)) : null;
        const px = proximas(dados, p.id, p.mods, c.acts, agora)[0];
        const usa = r && dados.meds.some((m) => m.on && (m.p || "") === p.id);
        return {
          icone: !usa
            ? px
              ? px.icone
              : "vazio"
            : { ok: "ok", alerta: "alerta", aviso: "remedios", neutro: "vazio" }[r.tom],
          tom: usa ? r.tom : px ? px.tom : "neutro",
          titulo: p.name,
          texto: usa ? r.texto : px ? `${px.titulo} · ${px.texto}` : "Nada marcado",
          vai: usa ? "remedios" : px ? px.vai : "dia",
          pessoa: p.id,
        };
      })
      .sort((a, b) => (b.tom === "alerta") - (a.tom === "alerta"));
    return v;
  }
  if (c.tipo === "proximas") {
    v.icone = "consulta";
    v.cor = "consultas";
    v.vai = "consultas";
    v.linhas = proximas(dados, quem.id, quem.mods, c.acts, agora);
    if (!v.linhas.length) v.faixa = { tom: "neutro", texto: "Nada marcado" };
    if (quem.mods.includes("consultas")) v.acao = { texto: "Marcar", vai: "consulta" };
    return v;
  }
  const gs = grupos(dados, quem.id, vistoEm, agora);
  if (c.tipo === "semana") {
    v.icone = "semana";
    v.vai = "relatorio";
    v.dias = semana(dados, quem.id, agora);
    const t = v.dias.reduce((s, d) => s + d.tomou, 0);
    const p = v.dias.reduce((s, d) => s + d.previstas, 0);
    v.faixa = p
      ? { tom: "neutro", texto: `7 dias: tomou ${t} de ${p}` }
      : { tom: "neutro", texto: "Sem remédios em 7 dias" };
    if (!p) v.dias = [];
    if (quem.mods.includes("como")) {
      const f = dados.feel.find((x) => (x.p || "") === quem.id);
      if (f)
        v.linhas.push({
          icone: "sentir",
          tom: "como",
          titulo: f.title,
          texto: `Último registro ${diaTexto(new Date(f.at), agora)} às ${horaDe(new Date(f.at))}`,
          vai: "sentir",
          pessoa: quem.id,
        });
      dados.vitals
        .filter((x) => (x.p || "") === quem.id && MEDIDA[x.k])
        .sort((a, b) => new Date(b.at) - new Date(a.at))
        .forEach((x) => {
          const [nome, valor] = MEDIDA[x.k](x);
          v.linhas.push({
            icone: "medir",
            tom: "como",
            titulo: `${nome} ${valor}`,
            texto: `Medida ${diaTexto(new Date(x.at), agora)}`,
            vai: "medir",
            pessoa: quem.id,
          });
        });
    }
    return v;
  }
  // Remédios de hoje: o que falta primeiro, depois os próximos e por fim os respondidos.
  v.icone = "remedios";
  v.cor = "remedios";
  v.vai = "remedios";
  v.faixa = resumo(gs);
  const peso = (g) => (ORDEM.indexOf(g.s) <= 2 ? 0 : g.s === "depois" ? 1 : 2);
  v.linhas = gs
    .map((g, i) => ({ g, i }))
    .sort((a, b) => peso(a.g) - peso(b.g) || (peso(a.g) === 2 ? b.i - a.i : a.i - b.i))
    .map(({ g }) => ({
      icone: ICONE[g.s],
      tom: TOM[g.s],
      titulo: `${horaCurta(g.hora)} · ${DIZ[g.s]}`,
      texto: g.nomes.join(", "),
      vai: "remedios",
      pessoa: quem.id,
    }));
  return v;
}
