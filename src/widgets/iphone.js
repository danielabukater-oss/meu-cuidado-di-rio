// Desenho no iPhone, pelo app gratuito Scriptable. As regras (regras.js) vêm antes deste texto e
// CONFIG é trocado pelo Cuidar+ na hora de copiar. A chave só lê: não grava nem abre a conta.
const c = CONFIG;
const COR = {
  neutro: ["#395f8f", "#e6eff7"],
  remedios: ["#007a97", "#ddf8ff"],
  como: ["#007f35", "#ddf8e2"],
  consultas: ["#7f36bc", "#f3e3ff"],
  vacinas: ["#2c57cd", "#dbebff"],
  exercicio: ["#bb086f", "#ffdeed"],
  ok: ["#006b2b", "#ddf8e2"],
  aviso: ["#7a4b00", "#fff0c7"],
  alerta: ["#b3150c", "#ffe1dc"],
};
const SIMBOLO = {
  remedios: "pills.fill",
  sentir: "heart.fill",
  medir: "waveform.path.ecg",
  consulta: "calendar",
  vacina: "cross.case.fill",
  exercicio: "figure.walk",
  atualizar: "arrow.clockwise",
  mais: "plus",
  familia: "person.2.fill",
  semana: "chart.bar.fill",
  ok: "checkmark.circle.fill",
  alerta: "exclamationmark.triangle.fill",
  depois: "clock",
  nao: "xmark.circle",
  vazio: "minus",
};
const TEXTO = new Color("#122334");
const TEXTO2 = new Color("#44566a");
const abre = (vai, pessoa) => `${c.site}?w=${vai}&de=${encodeURIComponent(`${c.owner}:${pessoa}`)}`;

function icone(onde, nome, cor, tam) {
  const s = SFSymbol.named(SIMBOLO[nome]) || SFSymbol.named("circle.fill");
  const i = onde.addImage(s.image);
  i.imageSize = new Size(tam, tam);
  i.tintColor = new Color(cor);
}
function escreve(onde, texto, fonte, cor, linhas = 1) {
  const t = onde.addText(texto);
  t.font = fonte;
  t.textColor = cor;
  t.lineLimit = linhas;
  t.minimumScaleFactor = 0.75;
  return t;
}

// Guarda a última resposta no próprio iPhone, para mostrar algo sem internet.
async function buscar() {
  const fm = FileManager.local();
  const arq = fm.joinPath(fm.cacheDirectory(), `cuidar-${c.owner}.json`);
  try {
    const r = new Request(`${c.url}/rest/v1/rpc/widget_feed`);
    r.method = "POST";
    r.timeoutInterval = 12;
    r.headers = { apikey: c.key, "Content-Type": "application/json" };
    r.body = JSON.stringify({ _k: c.chave, _owner: c.owner });
    const texto = await r.loadString();
    if (r.response.statusCode === 200) {
      const dados = JSON.parse(texto);
      if (!dados) {
        if (fm.fileExists(arq)) fm.remove(arq);
        return { semAcesso: true };
      }
      const g = { em: Date.now(), dados };
      fm.writeString(arq, JSON.stringify(g));
      return g;
    }
  } catch (e) {
    console.log("Sem internet: mostra o que já tinha");
  }
  return fm.fileExists(arq) ? JSON.parse(fm.readString(arq)) : {};
}

function desenhar(v, familia) {
  const pequeno = familia === "small";
  const cabe = familia === "large" ? 6 : 2;
  const w = new ListWidget();
  w.backgroundColor = Color.white();
  w.setPadding(12, 12, 10, 12);
  w.url = abre(v.vai, v.pessoa);

  const topo = w.addStack();
  topo.centerAlignContent();
  icone(topo, v.icone, COR[v.cor][0], 20);
  topo.addSpacer(6);
  escreve(topo, v.titulo, Font.boldSystemFont(16), TEXTO);
  topo.addSpacer();
  if (v.acao && !pequeno) {
    const b = topo.addStack();
    b.backgroundColor = new Color(COR.consultas[1]);
    b.cornerRadius = 10;
    b.setPadding(5, 10, 5, 10);
    b.url = abre(v.acao.vai, v.pessoa);
    escreve(b, v.acao.texto, Font.boldSystemFont(14), new Color(COR.consultas[0]));
  }
  if (v.sub) escreve(w, v.sub, Font.systemFont(11), TEXTO2);
  w.addSpacer(6);

  if (v.faixa) {
    const f = w.addStack();
    f.backgroundColor = new Color(COR[v.faixa.tom][1]);
    f.cornerRadius = 10;
    f.setPadding(6, 10, 6, 10);
    escreve(f, v.faixa.texto, Font.boldSystemFont(14), new Color(COR[v.faixa.tom][0]), 2);
    if (!pequeno) f.addSpacer();
    w.addSpacer(6);
  }
  if (v.dias.length && !pequeno) {
    const s = w.addStack();
    v.dias.forEach((d, i) => {
      if (i) s.addSpacer();
      const col = s.addStack();
      col.layoutVertically();
      const cheio = d.previstas > 0 && d.tomou === d.previstas;
      escreve(col, d.nome, Font.systemFont(11), TEXTO2);
      escreve(
        col,
        d.previstas ? `${d.tomou}/${d.previstas}` : "–",
        Font.boldSystemFont(13),
        new Color(d.previstas ? COR[cheio ? "ok" : "aviso"][0] : COR.neutro[0]),
      );
    });
    w.addSpacer(6);
  }
  if (v.botoes.length) {
    // No tamanho pequeno o iPhone só aceita um toque para o widget inteiro.
    const lista = pequeno ? v.botoes.slice(0, 1) : v.botoes;
    if (pequeno) w.url = abre(lista[0].vai, v.pessoa);
    for (let i = 0; i < lista.length; i += 3) {
      const fila = w.addStack();
      lista.slice(i, i + 3).forEach((b, j) => {
        if (j) fila.addSpacer(6);
        const x = fila.addStack();
        x.backgroundColor = new Color(COR[b.tom][1]);
        x.cornerRadius = 12;
        x.setPadding(8, 8, 8, 8);
        x.centerAlignContent();
        x.url = abre(b.vai, v.pessoa);
        icone(x, b.icone, COR[b.tom][0], 16);
        x.addSpacer(5);
        escreve(x, b.texto, Font.boldSystemFont(13), TEXTO);
        x.addSpacer();
      });
      w.addSpacer(6);
    }
  }
  const ocupadas = v.dias.length && !pequeno ? 1 : 0;
  const max = Math.max(0, cabe - ocupadas - (v.faixa && familia !== "large" ? 1 : 0));
  v.linhas.slice(0, max).forEach((l) => {
    const s = w.addStack();
    s.centerAlignContent();
    s.url = abre(l.vai, l.pessoa);
    icone(s, l.icone, COR[l.tom][0], 18);
    s.addSpacer(8);
    const t = s.addStack();
    t.layoutVertically();
    escreve(t, l.titulo, Font.boldSystemFont(14), TEXTO);
    escreve(t, l.texto, Font.systemFont(12), TEXTO2);
    w.addSpacer(6);
  });
  w.addSpacer();
  return w;
}

const g = await buscar();
let v = montar(c, g.dados || null, new Date(g.em || 0), new Date());
if (g.semAcesso)
  v = {
    ...v,
    sub: "",
    linhas: [],
    dias: [],
    faixa: { tom: "neutro", texto: "Copie o widget de novo no Cuidar+" },
  };
const familia = config.widgetFamily || "medium";
const w = desenhar(v, familia);
w.refreshAfterDate = new Date(Date.now() + 15 * 60000);
if (config.runsInWidget) Script.setWidget(w);
else await w.presentMedium();
Script.complete();
