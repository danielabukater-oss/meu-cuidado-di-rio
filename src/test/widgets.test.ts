import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildDoses, summarize } from "@/lib/med-doses";
import { timesForDay, type DoseLog, type Medication } from "@/lib/med-schedule";
import { captureWidget, pegarToque, telaDe } from "@/lib/widgets";
import { textoIphone } from "@/lib/widget-iphone";
import regras from "@/widgets/regras.js?raw";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

type Linha = { titulo: string; texto: string; tom: string; pessoa: string; vai: string };
type Vista = {
  sub: string;
  faixa: { tom: string; texto: string } | null;
  linhas: Linha[];
  botoes: { vai: string }[];
  dias: { nome: string; tomou: number; previstas: number }[];
};
const { montar, horarios } = new Function(`${regras}; return { montar, horarios };`)() as {
  montar: (c: unknown, d: unknown, visto: Date, agora: Date) => Vista;
  horarios: (m: unknown, dia: string, semana: number) => string[];
};

const at = (h: number, m = 0) => new Date(2026, 11, 28, h, m);
const TUDO = ["remedios", "como", "consultas", "vacinas", "atividades"];
const pessoas = [
  { id: "", name: "Mãe", mods: TUDO },
  { id: "ana", name: "Ana", mods: TUDO },
  { id: "leo", name: "Léo", mods: ["consultas"] },
];
const cfg = (tipo: string, pessoa = "ana") => ({ tipo, pessoa, pessoas, acts: { yoga: "Yoga" } });
const med = (o = {}) => ({
  id: "m1",
  p: "ana",
  name: "Amoxicilina",
  times: ["08:00", "16:00"],
  freq: { type: "daily" },
  from: "2026-01-01",
  to: null,
  on: true,
  ...o,
});
const dados = (o = {}) => ({ meds: [med()], doses: [], next: [], vitals: [], feel: [], ...o });
const dose = (t: string, s: string, m = "m1", dia = "2026-12-28") => ({ m, at: `${dia}T${t}`, s });
const faixa = (d: unknown, agora: Date, visto = agora) =>
  montar(cfg("remedios"), d, visto, agora).faixa;

describe("widget de remédios", () => {
  it("diz se tomou, se falta anotar e qual é o próximo", () => {
    expect(faixa(dados(), at(7))).toEqual({ tom: "ok", texto: "Próximo remédio: 8h" });
    expect(faixa(dados(), at(8, 10))).toEqual({ tom: "aviso", texto: "Hora do remédio: 8h" });
    expect(faixa(dados(), at(8, 40))).toEqual({ tom: "alerta", texto: "Sem anotação: 8h" });
    expect(faixa(dados({ doses: [dose("08:00", "taken")] }), at(9))).toEqual({
      tom: "ok",
      texto: "Em dia · próximo: 16h",
    });
    expect(
      faixa(dados({ doses: [dose("08:00", "taken"), dose("16:00", "taken")] }), at(17)),
    ).toEqual({ tom: "ok", texto: "Tomou tudo hoje" });
  });
  it("sem anotação nunca vira não tomou; não tomou só quando a pessoa marcou", () => {
    expect(JSON.stringify(montar(cfg("remedios"), dados(), at(12), at(12)))).not.toMatch(
      /não tomou/,
    );
    expect(faixa(dados({ doses: [dose("08:00", "skipped")] }), at(9))?.texto).toBe(
      "Marcou que não tomou: 8h",
    );
    expect(faixa(dados({ doses: [dose("08:00", "snoozed")] }), at(9))?.tom).toBe("alerta");
  });
  it("com dado velho não afirma que falta", () => {
    // Conferiu às 7h50, antes da dose: não sabe se tomou às 8h.
    expect(faixa(dados(), at(8, 40), at(7, 50))).toEqual({
      tom: "neutro",
      texto: "Não consegui conferir: 8h",
    });
    const v = montar(cfg("remedios"), dados(), at(9), at(11));
    expect(v.faixa?.tom).toBe("neutro");
    expect(v.sub).toBe("Sem conferir desde 9h");
  });
  it("não mistura as pessoas", () => {
    expect(montar(cfg("remedios", ""), dados(), at(9), at(9)).faixa?.texto).toBe(
      "Nenhum remédio hoje",
    );
  });
});

describe("mesmas contas do app", () => {
  const f = [
    { type: "daily" },
    { type: "weekdays", days: [1, 3] },
    { type: "interval", everyHours: 8, firstTime: "06:30" },
    { type: "as_needed" },
  ] as Medication["frequency"][];
  it("horários iguais aos de med-schedule", () => {
    for (const freq of f)
      for (let i = 0; i < 10; i++) {
        const d = new Date(2026, 11, 20 + i, 12);
        const dia = `2026-12-${20 + i}`;
        const x = { from: "2026-12-22", to: "2026-12-28" };
        const app = {
          times: ["20:00", "08:00"],
          frequency: freq,
          startDate: x.from,
          endDate: x.to,
        };
        expect(horarios(med({ ...x, freq, times: ["20:00", "08:00"] }), dia, d.getDay())).toEqual(
          timesForDay(app as unknown as Medication, d),
        );
      }
  });
  it("semana igual à do relatório", () => {
    const doses = [
      dose("08:00", "taken", "m1", "2026-12-26"),
      dose("16:00", "missed", "m1", "2026-12-26"),
      dose("08:00", "taken"),
      dose("10:00", "taken", "sos", "2026-12-26"),
    ];
    const meds = [med(), med({ id: "sos", freq: { type: "as_needed" }, times: [] })];
    const v = montar(cfg("semana"), dados({ meds, doses }), at(12), at(12));
    const app = summarize(
      buildDoses(
        meds.map(
          (m) =>
            ({ ...m, frequency: m.freq, startDate: m.from, endDate: null, active: true }) as never,
        ),
        doses.map((d) => ({ medicationId: d.m, scheduledFor: d.at, status: d.s }) as DoseLog),
        "2026-12-22",
        "2026-12-28",
        at(12),
      ),
    );
    expect(v.dias.reduce((s, d) => s + d.tomou, 0)).toBe(app.taken);
    expect(v.dias.reduce((s, d) => s + d.previstas, 0)).toBe(app.expected);
    expect(v.dias.at(-1)).toEqual({ nome: "Hoje", tomou: 1, previstas: 1 });
  });
});

describe("outros widgets", () => {
  const next = [
    { k: "consulta", p: "ana", at: at(9).toISOString(), title: "Dra. Lia", more: "Pediatria" },
    { k: "vacina", p: "ana", at: "2026-12-29", time: "09:30", title: "Gripe", more: null },
    { k: "exercicio", p: "ana", at: at(18).toISOString(), title: "yoga", more: null },
    { k: "consulta", p: "leo", at: at(20).toISOString(), title: "Dr. Rui", more: null },
    { k: "vacina", p: "leo", at: "2026-12-29", time: null, title: "Gripe", more: null },
  ];
  it("próximas: em ordem, sem as que passaram e só da pessoa", () => {
    const v = montar(cfg("proximas"), dados({ next }), at(12), at(12));
    expect(v.linhas.map((l) => `${l.titulo} | ${l.texto}`)).toEqual([
      "Hoje às 18h | Yoga",
      "Amanhã às 9h30 | Vacina Gripe",
    ]);
  });
  it("família: quem precisa de atenção primeiro, e só as partes que a pessoa vê", () => {
    const v = montar(cfg("familia", ""), dados({ next }), at(12), at(12));
    expect(v.linhas.map((l) => [l.titulo, l.texto, l.pessoa])).toEqual([
      ["Ana", "Sem anotação: 8h", "ana"],
      ["Mãe", "Nada marcado", ""],
      ["Léo", "Hoje às 20h · Dr. Rui", "leo"],
    ]);
  });
  it("anotar: só os botões das partes ligadas, mesmo sem internet", () => {
    expect(montar(cfg("anotar", "leo"), null, at(0), at(9)).botoes.map((b) => b.vai)).toEqual([
      "consulta",
    ]);
  });
});

describe("toque no widget", () => {
  beforeEach(() => sessionStorage.clear());
  it("endereço do iPhone vira toque, uma vez só", () => {
    captureWidget({ href: "https://x.io/app?w=medir&de=dono%3Aana" });
    expect(pegarToque()).toEqual({ vai: "medir", owner: "dono", pessoa: "ana" });
    expect(pegarToque()).toBeNull();
    captureWidget({ href: "https://x.io/app?v=nova" });
    expect(pegarToque()).toBeNull();
  });
  it("vale por 10 minutos e tela desconhecida abre o Início", () => {
    captureWidget({ href: "https://x.io/app?w=medir&de=dono%3A" });
    expect(pegarToque(Date.now() + 11 * 60000)).toBeNull();
    expect(telaDe("qualquer").to).toBe("/app");
  });
});

/** Scriptable de mentira: guarda os textos e os endereços que o widget usou. */
async function rodarIphone(
  tipo: "remedios" | "anotar" | "semana",
  resposta: string,
  familia = "medium",
) {
  const textos: string[] = [];
  const urls: string[] = [];
  let pedido = "";
  class No {
    addStack = () => new No();
    addText = (t: string) => (textos.push(t), {});
    addImage = () => ({});
    addSpacer() {}
    setPadding() {}
    centerAlignContent() {}
    layoutVertically() {}
    set url(u: string) {
      urls.push(u);
    }
  }
  const Color = Object.assign(class {}, { white: () => ({}) });
  const Font = { boldSystemFont: () => ({}), systemFont: () => ({}) };
  const FileManager = {
    local: () => ({
      joinPath: (a: string, b: string) => a + b,
      cacheDirectory: () => "",
      fileExists: () => false,
      writeString() {},
    }),
  };
  class Request {
    response = { statusCode: 200 };
    body = "";
    loadString = async () => ((pedido = this.body), resposta);
  }
  const Script = { setWidget: vi.fn(), complete: vi.fn() };
  const txt = textoIphone({ tipo, owner: "dono", pessoa: "ana", pessoas, chave: "k1" });
  const nomes = "ListWidget,Color,Font,FileManager,Request,Script,SFSymbol,Size,config".split(",");
  const roda = new Function(...nomes, `return (async () => {${txt}\n})()`) as (
    ...a: unknown[]
  ) => Promise<void>;
  const SF = { named: () => ({ image: {} }) };
  const config = { runsInWidget: true, widgetFamily: familia };
  await roda(No, Color, Font, FileManager, Request, Script, SF, class {}, config);
  expect(Script.setWidget).toHaveBeenCalledOnce();
  return { textos, urls, pedido: JSON.parse(pedido) as unknown };
}

describe("widget do iPhone", () => {
  it("busca com a chave de leitura, desenha e liga os toques à pessoa", async () => {
    const r = await rodarIphone("remedios", JSON.stringify(dados({ meds: [] })));
    expect(r.pedido).toEqual({ _k: "k1", _owner: "dono" });
    expect(r.textos).toContain("Ana");
    expect(r.textos).toContain("Nenhum remédio hoje");
    expect(r.urls[0]).toMatch(/app\?w=remedios&de=dono%3Aana$/);
    expect((await rodarIphone("anotar", "{}")).textos).toContain("Sintoma");
    await rodarIphone("semana", JSON.stringify(dados()), "large");
  });
  it("sem acesso: não mostra dado nenhum", async () => {
    const r = await rodarIphone("remedios", "null");
    expect(r.textos).toContain("Copie o widget de novo no Cuidar+");
  });
});
