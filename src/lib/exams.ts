// "Entender meus exames": acha os valores no texto do laudo (PDF ou foto lida no celular),
// compara com a faixa de referência para a idade e o sexo e dá um resumo simples.
// Tudo no próprio celular: nada é salvo no banco. É só uma referência, não é diagnóstico.

export type Sex = "F" | "M";
export type Status = "baixo" | "normal" | "atencao" | "alto";

type Range = { low?: number; high?: number; attentionHigh?: number; text: string };

export type ExamDef = {
  key: string;
  name: string;
  unit: string;
  /** Nomes como aparecem nos laudos (sem acento, minúsculos). */
  aliases: string[];
  /** Valores possíveis (para descartar número errado lido da foto). */
  plausible: [number, number];
  range: (sex: Sex, age: number) => Range;
  low?: string;
  high?: string;
};

const r = (
  low: number | undefined,
  high: number | undefined,
  text: string,
  attentionHigh?: number,
): Range => ({
  ...(low != null ? { low } : {}),
  ...(high != null ? { high } : {}),
  ...(attentionHigh != null ? { attentionHigh } : {}),
  text,
});

export const EXAMS: ExamDef[] = [
  {
    key: "glicose",
    name: "Glicose (jejum)",
    unit: "mg/dL",
    aliases: ["glicose", "glicemia de jejum", "glicemia"],
    plausible: [30, 700],
    range: () => r(70, 99, "70 a 99 mg/dL (100 a 125: alterada)", 125),
    low: "Açúcar baixo. Se tiver tremor, suor ou tontura, coma algo doce e fale com o médico.",
    high: "Açúcar acima do ideal. Mostre ao médico; pode ser pré-diabetes ou diabetes.",
  },
  {
    key: "hba1c",
    name: "Hemoglobina glicada",
    unit: "%",
    aliases: ["hemoglobina glicada", "hemoglobina glicosilada", "hba1c", "a1c"],
    plausible: [3, 20],
    range: () => r(undefined, 5.6, "até 5,6% (5,7 a 6,4: pré-diabetes)", 6.4),
    high: "Média do açúcar dos últimos 3 meses acima do ideal. Converse com o médico.",
  },
  {
    key: "colesterol",
    name: "Colesterol total",
    unit: "mg/dL",
    aliases: ["colesterol total"],
    plausible: [60, 600],
    range: () => r(undefined, 189, "menos de 190 mg/dL"),
    high: "Colesterol acima do desejável. Alimentação, exercício e conversa com o médico ajudam.",
  },
  {
    key: "ldl",
    name: "LDL (colesterol ruim)",
    unit: "mg/dL",
    aliases: ["ldl colesterol", "colesterol ldl", "ldl-colesterol", "ldl"],
    plausible: [10, 500],
    range: () =>
      r(
        undefined,
        129,
        "a meta depende do risco: em geral menos de 130 (menor se tem diabetes ou problema no coração)",
      ),
    high: "LDL alto. A meta certa depende do seu risco: pergunte ao médico.",
  },
  {
    key: "hdl",
    name: "HDL (colesterol bom)",
    unit: "mg/dL",
    aliases: ["hdl colesterol", "colesterol hdl", "hdl-colesterol", "hdl"],
    plausible: [5, 200],
    range: () => r(40, undefined, "maior que 40 mg/dL"),
    low: "HDL baixo. Exercício regular costuma ajudar a subir.",
  },
  {
    key: "triglicerides",
    name: "Triglicerídeos",
    unit: "mg/dL",
    aliases: ["triglicerides", "triglicerideos", "triglicérides", "triglicerídeos"],
    plausible: [20, 3000],
    range: () => r(undefined, 149, "menos de 150 mg/dL (em jejum)"),
    high: "Gordura no sangue acima do ideal. Menos doces, álcool e frituras ajudam.",
  },
  {
    key: "hemoglobina",
    name: "Hemoglobina",
    unit: "g/dL",
    aliases: ["hemoglobina"],
    plausible: [3, 25],
    range: (s) => (s === "M" ? r(13, 17.5, "13 a 17,5 g/dL") : r(12, 15.5, "12 a 15,5 g/dL")),
    low: "Pode ser anemia. Mostre ao médico.",
    high: "Acima do esperado. Mostre ao médico.",
  },
  {
    key: "hematocrito",
    name: "Hematócrito",
    unit: "%",
    aliases: ["hematocrito", "hematócrito"],
    plausible: [10, 75],
    range: (s) => (s === "M" ? r(40, 52, "40 a 52%") : r(36, 46, "36 a 46%")),
    low: "Abaixo do esperado; costuma andar junto com a hemoglobina.",
    high: "Acima do esperado. Beba água e mostre ao médico.",
  },
  {
    key: "leucocitos",
    name: "Leucócitos (defesa)",
    unit: "/mm³",
    aliases: ["leucocitos", "leucócitos", "globulos brancos"],
    plausible: [500, 100000],
    range: () => r(4000, 11000, "4.000 a 11.000 /mm³"),
    low: "Defesas baixas. Mostre ao médico.",
    high: "Defesas altas; pode ser infecção ou inflamação. Mostre ao médico.",
  },
  {
    key: "plaquetas",
    name: "Plaquetas",
    unit: "/mm³",
    aliases: ["plaquetas"],
    plausible: [5000, 2000000],
    range: () => r(150000, 450000, "150.000 a 450.000 /mm³"),
    low: "Plaquetas baixas. Mostre ao médico, principalmente se tiver manchas roxas.",
    high: "Plaquetas altas. Mostre ao médico.",
  },
  {
    key: "creatinina",
    name: "Creatinina (rins)",
    unit: "mg/dL",
    aliases: ["creatinina"],
    plausible: [0.1, 20],
    range: (s) => (s === "M" ? r(0.7, 1.3, "0,7 a 1,3 mg/dL") : r(0.6, 1.1, "0,6 a 1,1 mg/dL")),
    high: "Pode indicar que os rins estão trabalhando menos. Mostre ao médico e beba água.",
  },
  {
    key: "ureia",
    name: "Ureia (rins)",
    unit: "mg/dL",
    aliases: ["ureia", "uréia"],
    plausible: [3, 400],
    range: () => r(15, 50, "15 a 50 mg/dL"),
    high: "Acima do esperado; pode ser pouca água ou rins. Mostre ao médico.",
  },
  {
    key: "acido_urico",
    name: "Ácido úrico",
    unit: "mg/dL",
    aliases: ["acido urico", "ácido úrico"],
    plausible: [0.5, 20],
    range: (s) => (s === "M" ? r(3.4, 7, "3,4 a 7,0 mg/dL") : r(2.4, 6, "2,4 a 6,0 mg/dL")),
    high: "Ácido úrico alto (ligado à gota). Menos carne vermelha e álcool; fale com o médico.",
  },
  {
    key: "tsh",
    name: "TSH (tireoide)",
    unit: "mUI/L",
    aliases: ["tsh", "hormonio tireoestimulante", "tireotrofina"],
    plausible: [0.001, 150],
    range: (_s, age) =>
      age >= 70 ? r(0.4, 6, "0,4 a 6,0 mUI/L (acima de 70 anos)") : r(0.4, 4.5, "0,4 a 4,5 mUI/L"),
    low: "Tireoide pode estar acelerada. Mostre ao médico.",
    high: "Tireoide pode estar lenta. Mostre ao médico.",
  },
  {
    key: "t4l",
    name: "T4 livre",
    unit: "ng/dL",
    aliases: ["t4 livre", "t4l", "tiroxina livre"],
    plausible: [0.05, 10],
    range: () => r(0.7, 1.8, "0,7 a 1,8 ng/dL"),
  },
  {
    key: "vitd",
    name: "Vitamina D",
    unit: "ng/mL",
    aliases: [
      "vitamina d",
      "25-hidroxivitamina d",
      "25 hidroxi vitamina d",
      "25(oh)d",
      "25-oh vitamina d",
    ],
    plausible: [1, 200],
    range: (_s, age) =>
      age >= 60
        ? r(30, 100, "30 a 60 ng/mL para quem tem 60 anos ou mais")
        : r(20, 100, "acima de 20 ng/mL"),
    low: "Vitamina D baixa. Sol com cuidado e conversa com o médico sobre reposição.",
    high: "Vitamina D muito alta; confira com o médico se toma suplemento.",
  },
  {
    key: "b12",
    name: "Vitamina B12",
    unit: "pg/mL",
    aliases: ["vitamina b12", "cobalamina", "b12"],
    plausible: [50, 5000],
    range: () => r(200, 900, "200 a 900 pg/mL (200 a 300: limítrofe)"),
    low: "B12 baixa pode causar cansaço e formigamento. Mostre ao médico.",
  },
  {
    key: "ferritina",
    name: "Ferritina (ferro guardado)",
    unit: "ng/mL",
    aliases: ["ferritina"],
    plausible: [1, 5000],
    range: (s) => (s === "M" ? r(30, 400, "30 a 400 ng/mL") : r(13, 150, "13 a 150 ng/mL")),
    low: "Pouco ferro guardado. Mostre ao médico.",
    high: "Ferritina alta; pode ser inflamação ou excesso de ferro. Mostre ao médico.",
  },
  {
    key: "potassio",
    name: "Potássio",
    unit: "mEq/L",
    aliases: ["potassio", "potássio"],
    plausible: [1.5, 9],
    range: () => r(3.5, 5.1, "3,5 a 5,1 mEq/L"),
    low: "Potássio baixo (pode dar cãibra e fraqueza). Mostre ao médico.",
    high: "Potássio alto. Mostre ao médico logo.",
  },
  {
    key: "sodio",
    name: "Sódio",
    unit: "mEq/L",
    aliases: ["sodio", "sódio"],
    plausible: [100, 180],
    range: () => r(135, 145, "135 a 145 mEq/L"),
    low: "Sódio baixo (pode dar confusão e fraqueza, mais ainda depois dos 60 anos). Mostre ao médico.",
    high: "Sódio alto; pode ser pouca água. Mostre ao médico.",
  },
  {
    key: "calcio",
    name: "Cálcio",
    unit: "mg/dL",
    aliases: ["calcio total", "cálcio total", "calcio", "cálcio"],
    plausible: [4, 18],
    range: () => r(8.5, 10.5, "8,5 a 10,5 mg/dL"),
  },
  {
    key: "tgo",
    name: "TGO / AST (fígado)",
    unit: "U/L",
    aliases: ["tgo", "ast", "aspartato aminotransferase"],
    plausible: [3, 5000],
    range: () => r(undefined, 40, "até 40 U/L"),
    high: "Enzima do fígado alta. Evite álcool e mostre ao médico.",
  },
  {
    key: "tgp",
    name: "TGP / ALT (fígado)",
    unit: "U/L",
    aliases: ["tgp", "alt", "alanina aminotransferase"],
    plausible: [3, 5000],
    range: (s) => (s === "M" ? r(undefined, 41, "até 41 U/L") : r(undefined, 33, "até 33 U/L")),
    high: "Enzima do fígado alta. Evite álcool e mostre ao médico.",
  },
  {
    key: "psa",
    name: "PSA total (próstata)",
    unit: "ng/mL",
    aliases: ["psa total", "antigeno prostatico especifico", "psa"],
    plausible: [0.01, 1000],
    range: (_s, age) =>
      age >= 70
        ? r(undefined, 6.5, "até 6,5 ng/mL (70 anos ou mais)")
        : age >= 60
          ? r(undefined, 4.5, "até 4,5 ng/mL (60 a 69 anos)")
          : age >= 50
            ? r(undefined, 3.5, "até 3,5 ng/mL (50 a 59 anos)")
            : r(undefined, 2.5, "até 2,5 ng/mL"),
    high: "PSA acima do esperado para a idade. Mostre ao urologista.",
  },
];

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** "13,5" → 13.5; "4.500" → 4500; "250.000" → 250000; "1.234,5" → 1234.5. */
export function parseNumber(raw: string): number | null {
  let s = raw.trim();
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export type Found = { key: string; value: number };

/**
 * Procura cada exame no texto do laudo e pega o primeiro número depois do nome (na mesma
 * linha ou na seguinte), descartando valores impossíveis.
 */
export function parseExamText(text: string): Found[] {
  const lines = norm(text).split(/\r?\n/);
  const out: Found[] = [];
  const seen = new Set<string>();
  // Nomes mais longos primeiro ("hdl colesterol" antes de "colesterol").
  const defs = EXAMS.flatMap((d) => d.aliases.map((a) => ({ d, a: norm(a) }))).sort(
    (x, y) => y.a.length - x.a.length,
  );
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    for (const { d, a } of defs) {
      if (seen.has(d.key)) continue;
      const re = new RegExp(
        `(^|[^a-z0-9])${a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`,
      );
      const m = re.exec(line);
      if (!m) continue;
      // Evita "colesterol" dentro de "hdl colesterol" já usado por outro exame.
      if (d.key === "colesterol" && /hdl|ldl|vldl|nao.?hdl/.test(line)) continue;
      if (d.key === "hemoglobina" && /glicad|glicosil/.test(line)) continue;
      // Tira o que está entre parênteses logo depois do nome ("(25-OH)", "(HbA1c)").
      const after = (line.slice(m.index + m[0].length) + " " + (lines[i + 1] ?? "")).replace(
        /\([^)]*\)/g,
        " ",
      );
      const nums = after.match(/\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?/g) ?? [];
      for (const raw of nums.slice(0, 4)) {
        let v = parseNumber(raw);
        if (v == null) continue;
        // Plaquetas e leucócitos às vezes vêm em "mil" (250 = 250.000).
        if (
          (d.key === "plaquetas" || d.key === "leucocitos") &&
          v < d.plausible[0] &&
          v * 1000 <= d.plausible[1]
        )
          v = v * 1000;
        if (v >= d.plausible[0] && v <= d.plausible[1]) {
          out.push({ key: d.key, value: v });
          seen.add(d.key);
          break;
        }
      }
    }
  }
  return out;
}

export type Evaluated = {
  key: string;
  name: string;
  value: number;
  unit: string;
  ref: string;
  status: Status;
  tip: string;
};

export const STATUS_LABEL: Record<Status, string> = {
  baixo: "Abaixo",
  normal: "Dentro do esperado",
  atencao: "Atenção",
  alto: "Acima",
};

/** Compara cada valor com a faixa para a idade e o sexo. */
export function evaluate(found: Found[], sex: Sex, age: number): Evaluated[] {
  return found
    .map((f) => {
      const d = EXAMS.find((x) => x.key === f.key);
      if (!d) return null;
      const rg = d.range(sex, age);
      let status: Status = "normal";
      if (rg.low != null && f.value < rg.low) status = "baixo";
      else if (rg.attentionHigh != null && f.value > rg.attentionHigh) status = "alto";
      else if (rg.high != null && f.value > rg.high)
        status = rg.attentionHigh != null ? "atencao" : "alto";
      const tip =
        status === "baixo"
          ? (d.low ?? "Abaixo da referência. Mostre ao médico.")
          : status === "alto" || status === "atencao"
            ? (d.high ?? "Acima da referência. Mostre ao médico.")
            : "";
      return { key: d.key, name: d.name, value: f.value, unit: d.unit, ref: rg.text, status, tip };
    })
    .filter((x): x is Evaluated => !!x);
}

/** Resumo curto e recomendação geral. */
export function examSummary(rows: Evaluated[]): string[] {
  if (!rows.length) return [];
  const off = rows.filter((x) => x.status !== "normal");
  const out = [
    `${rows.length} exame(s) lido(s): ${rows.length - off.length} dentro do esperado, ${off.length} fora.`,
  ];
  if (off.length) out.push(`Fora da referência: ${off.map((x) => x.name).join(", ")}.`);
  out.push(
    off.length
      ? "Recomendação: leve este resultado à sua próxima consulta. Não mude remédios por conta própria."
      : "Recomendação: continue com seus cuidados e mostre os exames ao médico na próxima consulta.",
  );
  return out;
}

export const fmtNum = (n: number) =>
  n >= 1000 ? n.toLocaleString("pt-BR") : String(n).replace(".", ",");
