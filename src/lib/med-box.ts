// Lê o texto da caixa do remédio (nome, princípio ativo, dose e quantidade).
// Funções puras: a foto é lida no celular (photo-reader.ts) e descartada; aqui só chega o texto.
// Não inventa: o que não estiver claro fica vazio para a pessoa preencher.

import { DRUGS } from "@/lib/voice-drugs";
import { closest } from "@/lib/voice-fuzzy";
import { normalize } from "@/lib/voice-parser";

/** Linha lida, com a altura da letra (o nome costuma ser a maior letra da caixa). */
export type BoxLine = { text: string; height: number };
export type BoxInfo = {
  /** Nome comercial, ou o princípio ativo quando é genérico. */
  name?: string;
  ingredient?: string;
  dosage?: string;
  /** A dose foi lida com pouca nitidez: pedir para conferir. */
  unsure?: boolean;
  /** Comprimidos na caixa. */
  stock?: number;
};

const BRANDS =
  "tylenol novalgina dorflex buscopan neosaldina engov allegra rivotril glifage annita puran".split(
    " ",
  );
const SUBSTANCES = DRUGS.filter(
  (d) => !BRANDS.includes(d) && !["calcio", "omega", "vitamina"].includes(d),
);
const SALT_BEFORE =
  /^(cloridrato|dicloridrato|maleato|besilato|succinato|tartarato|hemitartarato|fumarato|mesilato|bromidrato|fosfato|sulfato|acetato|citrato|valerato|oxalato|hemifumarato|bissulfato|nitrato|mononitrato|dinitrato)$/;
const SALT_AFTER =
  /^(potassic[oa]|sodic[oa]|calcic[oa]|magnesic[oa]|monoidratad[oa]|di-?hidratad[oa]|tri-?hidratad[oa]|triidratad[oa]|diidratad[oa]|hemi-?hidratad[oa]|anidr[oa]|medoxomila)$/;
const NOISE = new Set(
  "medicamento medicamentos generico generica similar equivalente lei uso oral adulto adultos pediatrico infantil comprimido comprimidos comp cp revestido revestidos capsula capsulas dura duras mole moles gotas solucao suspensao xarope creme pomada injetavel venda sob prescricao medica com retencao receita contem cada embalagem caixa blister frasco via industria brasileira brasil farmaceutica laboratorio lote val validade fab ltda registro farm resp liberacao prolongada modificada gradual efervescente mastigavel sublingual acima anos meses novo nova formula acao rapida dor febre hospitalar amostra gratis proibida medley ems eurofarma neo quimica ache sanofi germed cimed teuto prati donaduzzi biolab hypera novartis bayer pfizer merck libbs torrent sandoz ranbaxy biosintetica legrand geolab vitamedic farmoquimica supera althaia uniao multilab pharma aurobindo zydus takeda abbott gsk mantecorp cristalia belfar globo greenpharma brainfarma nativita hipolabor mg mcg ml ui de da do e em para por a o tarja vermelha preta conservar temperatura ambiente manter fora alcance criancas todo este informacoes sac".split(
    " ",
  ),
);

const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();

/** Letra lida no lugar do número, colada na unidade: "5O mg", "l00mg". */
const fixDigits = (t: string) =>
  t.replace(
    /\b([\dOoIl|S]{1,4}(?:[.,][\dOo]{1,3})?)\s?(mg|mcg|ml|UI|g)\b/g,
    (all, n: string, u: string) => {
      const d = n.replace(/[Oo]/g, "0").replace(/[Il|]/g, "1").replace(/S/g, "5");
      return /\d/.test(n) ? `${d} ${u}` : all;
    },
  );

/** "mg" lido errado: "50 ma", "6 mo", "50 mq". */
const fixUnit = (t: string) => t.replace(/(\d) ?(?:ma|mo|mq|m9|rng|rmg|mgl)\b/gi, "$1 mg");

const AMOUNT = String.raw`\d{1,4}(?:[.,]\d{1,3})?`;
const DOSE = new RegExp(
  String.raw`${AMOUNT} ?(?:mg|mcg|µg|UI|g)(?: ?\/ ?(?:${AMOUNT})? ?m[lL])?(?: ?\+ ?${AMOUNT} ?(?:mg|mcg|g))*`,
  "gi",
);

export function findDose(text: string): string | undefined {
  const count = new Map<string, number>();
  for (const m of fixUnit(fixDigits(text)).matchAll(DOSE)) {
    const d = m[0]
      .replace(/\s+/g, " ")
      .replace(
        /(\d) ?(mg|mcg|µg|ui|g)\b/gi,
        (_, n: string, u: string) => `${n} ${/^ui$/i.test(u) ? "UI" : u.toLowerCase()}`,
      )
      .replace(/ ?\/ ?/g, "/")
      .replace(/ ?\+ ?/g, " + ")
      .replace(/ml\b/gi, "ml")
      .replace(/(\d)\.(\d{1,2}(?!\d))/g, "$1,$2");
    if (/^0+ /.test(d)) continue;
    count.set(d, (count.get(d) ?? 0) + 1);
  }
  // A mais repetida na caixa; empate: a mais completa ("50 mg + 12,5 mg"), depois a primeira.
  return [...count.entries()].sort(
    (a, b) => b[1] - a[1] || Number(b[0].includes("+")) - Number(a[0].includes("+")),
  )[0]?.[0];
}

function findIngredients(text: string): string[] {
  const words = text.split(/[^A-Za-zÀ-ú-]+/).filter(Boolean);
  const norm = words.map(normalize);
  const out: string[] = [];
  norm.forEach((w, i) => {
    if (w.length < 6) return;
    const d = SUBSTANCES.includes(w) ? w : closest(w, SUBSTANCES);
    if (!d || out.some((x) => normalize(x).includes(d))) return;
    const before =
      norm[i - 1] === "de" && SALT_BEFORE.test(norm[i - 2] ?? "") ? `${norm[i - 2]} de ` : "";
    const next = norm[i + 1] ?? "";
    const after = SALT_AFTER.test(next) ? ` ${(words[i + 1] ?? "").toLowerCase()}` : "";
    out.push(cap(`${before}${d}${after}`));
  });
  return out;
}

function findBrand(lines: BoxLine[]): string | undefined {
  const all = lines
    .map((l) => normalize(l.text))
    .join(" ")
    .split(" ");
  const known = BRANDS.find((b) => all.includes(b));
  if (known) return cap(known);
  const cand = lines
    .map((l) => ({
      height: l.height,
      words: l.text
        .split(/[^A-Za-zÀ-ú]+/)
        .filter(
          (w) =>
            w.length >= 4 &&
            !NOISE.has(normalize(w)) &&
            !SALT_BEFORE.test(normalize(w)) &&
            !SALT_AFTER.test(normalize(w)),
        ),
    }))
    .filter((l) => l.words.length && l.words.length <= 2)
    .sort((a, b) => b.height - a.height)[0];
  if (!cand) return undefined;
  // Letra pequena não é o nome da caixa.
  const max = Math.max(...lines.map((l) => l.height));
  return cand.height >= max * 0.45 ? cand.words.map(cap).join(" ") : undefined;
}

export function parseBox(lines: BoxLine[]): BoxInfo {
  const text = lines.map((l) => l.text).join("\n");
  const out: BoxInfo = {};
  const ing = findIngredients(text);
  const dose = findDose(text);
  if (dose) out.dosage = dose;
  const n = text.match(/\b(\d{1,3})\s*(?:comprimidos?|c[áa]psulas?|comp\b|dr[áa]geas?)/i);
  if (n && Number(n[1]) > 1) out.stock = Number(n[1]);
  if (ing.length) out.ingredient = ing.slice(0, 3).join(" + ");
  const brand = findBrand(lines);
  const b = normalize(brand ?? "").split(" ")[0] ?? "";
  const isIng = !!b && (SUBSTANCES.includes(b) || !!closest(b, SUBSTANCES));
  if (brand && !isIng) out.name = brand;
  else if (ing.length) out.name = ing.slice(0, 2).join(" + ");
  return out;
}

/** Junta duas leituras (foto de frente e de lado): a nova vale; o que faltar fica da anterior. */
export const mergeBox = (a: BoxInfo, b: BoxInfo): BoxInfo => ({ ...a, ...b });

// ---------- Princípio ativo e observação do cadastro ----------
// Ficam junto da frequência (jsonb), como o liga/desliga do alarme: não muda o banco.

type Extra = { ativo?: string; obs?: string };
export const medExtra = (f: unknown): Extra => {
  const x = (f ?? {}) as Extra;
  return {
    ...(typeof x.ativo === "string" && x.ativo ? { ativo: x.ativo } : {}),
    ...(typeof x.obs === "string" && x.obs ? { obs: x.obs } : {}),
  };
};
export function withExtra<T extends object>(f: T, e: Extra): T {
  const rest = { ...f } as T & Extra;
  delete rest.ativo;
  delete rest.obs;
  const ativo = e.ativo?.trim();
  const obs = e.obs?.trim();
  return { ...rest, ...(ativo ? { ativo } : {}), ...(obs ? { obs } : {}) };
}
