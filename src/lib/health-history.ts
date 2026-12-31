// Histórico de "Como estou": período (7 a 90 dias), filtros em dois níveis
// (Tudo / Se sentindo / Medições → itens), resumo e linhas do mais novo ao mais antigo,
// cada uma com a avaliação do app (ex.: "15/12 — 78 kg — IMC 25,4, adequado").
// Funções puras: a tela só desenha. A avaliação é só uma referência, não é diagnóstico.

import { addDays, dayKey } from "@/lib/med-schedule";
import { intensityLabel, type Entry, type SymRow } from "@/lib/symptom-report";
import type { VitalKind, VitalReading } from "@/lib/native-health";

export type HistCat = "tudo" | "sentir" | "medir";
/** keys vazio = todos os itens da categoria. */
export type HistFilter = { cat: HistCat; keys: string[] };

export const PERIOD_DAYS = [7, 15, 30, 60, 90] as const;

export const VITAL_NAMES: Record<VitalKind, string> = {
  pressao: "Pressão",
  glicemia: "Glicemia",
  batimentos: "Batimentos",
  saturacao: "Saturação",
  temperatura: "Temperatura",
  peso: "Peso",
  passos: "Passos",
  sono: "Sono",
  altura: "Altura",
  gordura: "Gordura corporal",
  distancia: "Distância",
  calorias: "Calorias gastas",
  atividade: "Atividade física",
};

const localDay = (iso: string) => dayKey(new Date(iso));

/** Primeiro dia do período (o período inclui hoje). */
export const periodStart = (today: string, days: number) => addDays(today, -(days - 1));

export function inPeriod<T>(rows: T[], from: string, today: string, at: (r: T) => string): T[] {
  return rows.filter((r) => {
    const d = localDay(at(r));
    return d >= from && d <= today;
  });
}

// ---------- Filtros ----------

/** Itens que existem nos dados, mais comuns primeiro (para os botões de filtro). */
export function symptomKeys(rows: Pick<SymRow, "symptom">[]): string[] {
  const c = new Map<string, number>();
  for (const r of rows) c.set(r.symptom, (c.get(r.symptom) ?? 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map((x) => x[0]);
}
export function vitalKeys(rows: Pick<VitalReading, "tipo">[]): VitalKind[] {
  const order = Object.keys(VITAL_NAMES) as VitalKind[];
  const have = new Set(rows.map((r) => r.tipo));
  return order.filter((k) => have.has(k));
}

export function filterSym<T extends Pick<SymRow, "symptom">>(rows: T[], f: HistFilter): T[] {
  if (f.cat === "medir") return [];
  if (f.cat === "sentir" && f.keys.length) return rows.filter((r) => f.keys.includes(r.symptom));
  return rows;
}
export function filterVit<T extends Pick<VitalReading, "tipo">>(rows: T[], f: HistFilter): T[] {
  if (f.cat === "sentir") return [];
  if (f.cat === "medir" && f.keys.length) return rows.filter((r) => f.keys.includes(r.tipo));
  return rows;
}

/** Texto curto do filtro escolhido ("Se sentindo: Tontura, Dor de cabeça"). */
export function filterText(f: HistFilter): string {
  if (f.cat === "tudo") return "Tudo";
  const base = f.cat === "sentir" ? "Se sentindo" : "Medições";
  if (!f.keys.length) return `${base}: todos`;
  const names = f.keys.map((k) => VITAL_NAMES[k as VitalKind] ?? k);
  return `${base}: ${names.length > 2 ? `${names.slice(0, 2).join(", ")} e mais ${names.length - 2}` : names.join(", ")}`;
}

// ---------- Avaliação do app ----------

export type Tone = "ok" | "warn" | "bad";
/** Cor da bolinha da avaliação. */
export const TONE_DOT: Record<Tone, string> = {
  ok: "bg-green-600",
  warn: "bg-yellow-500",
  bad: "bg-red-600",
};
export type Assessment = { value: string; eval: string; tone: Tone | null };

const fmt = (n: number, dec = 1) => String(Math.round(n * 10 ** dec) / 10 ** dec).replace(".", ",");

/** IMC (kg/m²). */
export const bmi = (kg: number, heightCm: number) => kg / (heightCm / 100) ** 2;

/**
 * Pressão em mmHg. No Brasil é comum dizer "15 por 9": vira 150/90.
 * Devolve null se os números não podem ser uma pressão (trocados ou fora da faixa).
 */
export function normalizePressure(max: number, min: number): [number, number] | null {
  const [a, b] = max <= 30 && min <= 20 ? [max * 10, min * 10] : [max, min];
  const hi = Math.round(a);
  const lo = Math.round(b);
  return hi >= 50 && hi <= 300 && lo >= 20 && lo <= 200 && hi > lo ? [hi, lo] : null;
}

/**
 * Valor e avaliação de uma medição. Referências para pessoas idosas:
 * pressão (Diretriz Brasileira de Hipertensão 2020), IMC do idoso (22 a 27 = adequado),
 * saturação, temperatura, batimentos e glicemia (faixas usuais). Só referência.
 */
export function assessVital(
  r: Pick<VitalReading, "tipo" | "valor" | "valor2" | "unidade">,
  heightCm?: number | null,
): Assessment {
  const v = r.valor;
  const unit = r.unidade;
  switch (r.tipo) {
    case "pressao": {
      const d = r.valor2 ?? 0;
      const value = `${fmt(v, 0)}/${fmt(d, 0)} ${unit}`;
      if (v < 90 || (d && d < 60)) return { value, eval: "pressão baixa", tone: "warn" };
      if (v >= 180 || d >= 110) return { value, eval: "pressão muito alta", tone: "bad" };
      if (v >= 140 || d >= 90) return { value, eval: "pressão alta", tone: "bad" };
      if (v >= 130 || d >= 85) return { value, eval: "pré-hipertensão", tone: "warn" };
      return { value, eval: "pressão normal", tone: "ok" };
    }
    case "glicemia": {
      const value = `${fmt(v, 0)} ${unit}`;
      if (v < 70) return { value, eval: "glicemia baixa", tone: "bad" };
      if (v < 100) return { value, eval: "normal", tone: "ok" };
      if (v < 140) return { value, eval: "acima do ideal se em jejum", tone: "warn" };
      if (v < 200) return { value, eval: "glicemia alta", tone: "bad" };
      return { value, eval: "glicemia muito alta", tone: "bad" };
    }
    case "batimentos": {
      const value = `${fmt(v, 0)} ${unit}`;
      if (v < 50) return { value, eval: "batimentos baixos", tone: "warn" };
      if (v > 100) return { value, eval: "batimentos altos", tone: "warn" };
      return { value, eval: "normal", tone: "ok" };
    }
    case "saturacao": {
      const value = `${fmt(v, 0)}%`;
      if (v < 92) return { value, eval: "oxigênio baixo", tone: "bad" };
      if (v < 95) return { value, eval: "atenção", tone: "warn" };
      return { value, eval: "normal", tone: "ok" };
    }
    case "temperatura": {
      const value = `${fmt(v)} ${unit}`;
      if (v < 35) return { value, eval: "temperatura baixa", tone: "bad" };
      if (v >= 37.8) return { value, eval: "febre", tone: "bad" };
      if (v >= 37.3) return { value, eval: "febrícula", tone: "warn" };
      return { value, eval: "normal", tone: "ok" };
    }
    case "peso": {
      const value = `${fmt(v)} ${unit}`;
      if (!heightCm) return { value, eval: "", tone: null };
      const b = bmi(v, heightCm);
      const txt = `IMC ${fmt(b)}`;
      if (b < 22) return { value, eval: `${txt}, abaixo do peso`, tone: "warn" };
      if (b <= 27) return { value, eval: `${txt}, adequado`, tone: "ok" };
      return { value, eval: `${txt}, acima do peso`, tone: "warn" };
    }
    default:
      return { value: `${fmt(v, 0)} ${unit}`, eval: "", tone: null };
  }
}

/** Avaliação de um registro de "Se sentindo" pela força mais alta. */
export function assessEntry(e: Pick<Entry, "max" | "symptoms">): Omit<Assessment, "value"> {
  if (e.max == null) return { eval: "", tone: e.symptoms.length ? "ok" : null };
  const tone: Tone = e.max >= 4 ? "bad" : e.max >= 3 ? "warn" : "ok";
  return { eval: `${e.max}/5, ${intensityLabel(e.max)}`, tone };
}

// ---------- Linhas (do mais novo ao mais antigo) ----------

export type HistLine =
  | {
      kind: "sentir";
      key: string;
      at: string;
      day: string;
      title: string;
      a: Omit<Assessment, "value">;
      entry: Entry;
    }
  | {
      kind: "medir";
      key: string;
      at: string;
      day: string;
      title: string;
      a: Assessment;
      vital: VitalReading & { id: string };
    };

const dm = (iso: string) => {
  const d = localDay(iso);
  return `${d.slice(8, 10)}/${d.slice(5, 7)}`;
};

export function historyLines(
  entries: Entry[],
  vitals: (VitalReading & { id: string })[],
  heightCm?: number | null,
): HistLine[] {
  const out: HistLine[] = [
    ...entries.map((e) => ({
      kind: "sentir" as const,
      key: `s-${e.key}`,
      at: e.at,
      day: dm(e.at),
      title: e.symptoms.join(", "),
      a: assessEntry(e),
      entry: e,
    })),
    ...vitals.map((r) => ({
      kind: "medir" as const,
      key: `v-${r.id}`,
      at: r.medido_em,
      day: dm(r.medido_em),
      title: VITAL_NAMES[r.tipo] ?? r.tipo,
      a: assessVital(r, heightCm),
      vital: r,
    })),
  ];
  return out.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
}

/** Junta as linhas por dia, na ordem em que vieram (do mais recente ao mais antigo). */
export function linesByDay(lines: HistLine[]): { day: string; lines: HistLine[] }[] {
  const out: { day: string; lines: HistLine[] }[] = [];
  for (const l of lines) {
    const day = dayKey(new Date(l.at));
    const last = out.at(-1);
    if (last?.day === day) last.lines.push(l);
    else out.push({ day, lines: [l] });
  }
  return out;
}

// ---------- Resumo ----------

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

type SumSym = Pick<SymRow, "symptom" | "intensity" | "logged_at"> &
  Partial<Pick<SymRow, "body_region" | "factors">>;
type SumVit = Pick<VitalReading, "tipo" | "valor" | "valor2" | "unidade" | "medido_em">;

/** Um sintoma ou uma medição no resumo. */
export type SummaryItem = {
  key: string;
  name: string;
  /** O mais importante, em destaque: última medição ou quantas vezes sentiu. */
  main: string;
  eval: string;
  tone: Tone | null;
  /** Detalhes em pares ("Média", "140/89"). Vazio no resumo geral. */
  facts: { label: string; value: string }[];
};
export type SummaryBlock = {
  cat: "sentir" | "medir";
  title: string;
  /** Linha de totais do bloco. */
  total: string;
  items: SummaryItem[];
  /** Itens que não couberam no resumo geral. */
  more: number;
};
export type Summary = {
  title: string;
  /** "Últimos 30 dias · 12 dias com anotação". */
  period: string;
  /** O que merece atenção, só do que está filtrado. */
  attention: string[];
  blocks: SummaryBlock[];
};

const WELL_KEY = "Estou bem";
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const byTime = <T>(rows: T[], at: (r: T) => string) =>
  rows.slice().sort((a, b) => new Date(at(a)).getTime() - new Date(at(b)).getTime());
/** O que mais se repete, se aparece pelo menos `min` vezes. */
function top(xs: (string | null | undefined)[], min = 1): string {
  const c = new Map<string, number>();
  for (const x of xs) if (x) c.set(x, (c.get(x) ?? 0) + 1);
  const best = [...c.entries()].sort((a, b) => b[1] - a[1])[0];
  return best && best[1] >= min ? best[0] : "";
}

function symItem(k: string, all: SumSym[], full: boolean): SummaryItem {
  const rs = byTime(
    all.filter((r) => r.symptom === k),
    (r) => r.logged_at,
  );
  const last = rs[rs.length - 1]!;
  const days = new Set(rs.map((r) => localDay(r.logged_at))).size;
  const withInt = rs.filter((r) => r.intensity != null);
  const ints = withInt.map((r) => r.intensity ?? 0);
  const max = ints.length ? Math.max(...ints) : null;
  const facts: SummaryItem["facts"] = [];
  if (full) {
    facts.push({ label: "Última vez", value: dm(last.logged_at) });
    if (days !== rs.length) facts.push({ label: "Em", value: plural(days, "dia", "dias") });
    if (ints.length > 1) {
      facts.push({ label: "Força média", value: `${fmt(mean(ints))} de 5` });
      facts.push({ label: "Evolução", value: `${ints[0]} → ${ints[ints.length - 1]}` });
    }
    // "Dor nas costas" já diz o lugar: só mostra a parte do corpo quando acrescenta.
    const where = top(rs.map((r) => r.body_region));
    if (where && !k.toLowerCase().includes(where.toLowerCase().slice(0, 5)))
      facts.push({ label: "Onde", value: where });
    const why = top(
      rs.flatMap((r) => r.factors ?? []),
      2,
    );
    if (why) facts.push({ label: "Anotado junto", value: why });
  }
  return {
    key: k,
    name: k,
    main: plural(rs.length, "vez", "vezes"),
    eval: max == null ? "" : `mais forte ${max} de 5 (${intensityLabel(max)})`,
    tone: max == null ? (k === WELL_KEY ? "ok" : null) : assessEntry({ max, symptoms: [k] }).tone,
    facts,
  };
}

function vitItem(
  k: VitalKind,
  all: SumVit[],
  full: boolean,
  heightCm?: number | null,
): SummaryItem & { bad: number; count: number } {
  const rs = byTime(
    all.filter((r) => r.tipo === k),
    (r) => r.medido_em,
  );
  const last = rs[rs.length - 1]!;
  const a = assessVital(last, heightCm);
  const two = k === "pressao" && rs.every((r) => r.valor2 != null);
  const dec = k === "peso" || k === "temperatura" ? 1 : 0;
  const show = (r: SumVit) =>
    two ? `${fmt(r.valor, 0)}/${fmt(r.valor2 ?? 0, 0)}` : fmt(r.valor, dec);
  const bad = rs.filter((r) => assessVital(r, heightCm).tone === "bad").length;
  const facts: SummaryItem["facts"] = [];
  if (full) {
    facts.push({ label: "Última em", value: dm(last.medido_em) });
    if (rs.length > 1) {
      facts.push({ label: "Medições", value: String(rs.length) });
      const media = { ...last, valor: mean(rs.map((r) => r.valor)) };
      facts.push({
        label: "Média",
        value: show(two ? { ...media, valor2: mean(rs.map((r) => r.valor2 ?? 0)) } : media),
      });
      const o = rs.slice().sort((x, y) => x.valor - y.valor);
      facts.push({ label: "Menor", value: show(o[0]!) });
      facts.push({ label: "Maior", value: show(o[o.length - 1]!) });
      facts.push({ label: "Evolução", value: `${show(rs[0]!)} → ${show(last)}` });
    }
    if (bad) facts.push({ label: "Fora do normal", value: `${bad} de ${rs.length}` });
  }
  return {
    key: k,
    name: VITAL_NAMES[k],
    main: a.value,
    eval: a.eval,
    tone: a.tone,
    facts,
    bad,
    count: rs.length,
  };
}

const RANK: Record<Tone, number> = { bad: 0, warn: 1, ok: 2 };
const rank = (t: Tone | null) => (t ? RANK[t] : 3);

/**
 * Resumo do que está filtrado. "Tudo": consolidado, com o principal dos sintomas e das medições.
 * "Se sentindo" ou "Medições": só aquele grupo, com os detalhes de cada item.
 * Recebe as linhas já filtradas; não mistura os grupos mesmo que venham dados a mais.
 */
export function buildSummary(
  symRows: SumSym[],
  vitRows: SumVit[],
  f: HistFilter,
  periodDays: number,
  heightCm?: number | null,
): Summary | null {
  const sym = f.cat === "medir" ? [] : symRows;
  const vit = f.cat === "sentir" ? [] : vitRows;
  if (!sym.length && !vit.length) return null;
  const full = f.cat !== "tudo";
  const MAX = 3; // itens de sintomas no resumo geral
  const days = new Set([
    ...sym.map((r) => localDay(r.logged_at)),
    ...vit.map((r) => localDay(r.medido_em)),
  ]).size;
  const blocks: SummaryBlock[] = [];
  const attention: string[] = [];

  if (sym.length) {
    const well = sym.filter((r) => r.symptom === WELL_KEY);
    const real = sym.filter((r) => r.symptom !== WELL_KEY);
    const keys = symptomKeys(real);
    const items = keys.map((k) => symItem(k, real, full));
    // No geral: primeiro o mais forte; no detalhado: primeiro o que mais se repete.
    if (!full) items.sort((a, b) => rank(a.tone) - rank(b.tone));
    const shown = full ? items : items.slice(0, MAX);
    if (well.length && full) shown.push(symItem(WELL_KEY, well, true));
    const wellDays = new Set(well.map((r) => localDay(r.logged_at))).size;
    blocks.push({
      cat: "sentir",
      title: "Como se sentiu",
      total: [
        keys.length ? plural(keys.length, "sintoma", "sintomas") : "nenhum sintoma",
        wellDays ? `${plural(wellDays, "dia", "dias")} bem` : "",
      ]
        .filter(Boolean)
        .join(" · "),
      items: shown,
      more: items.length - Math.min(items.length, full ? items.length : MAX),
    });
    for (const k of keys) {
      const strong = real.filter((r) => r.symptom === k && (r.intensity ?? 0) >= 4);
      if (strong.length) attention.push(`${k} forte ${plural(strong.length, "vez", "vezes")}`);
    }
  }
  if (vit.length) {
    const items = vitalKeys(vit).map((k) => vitItem(k, vit, full, heightCm));
    blocks.push({
      cat: "medir",
      title: "Medições",
      total: `${plural(vit.length, "medição", "medições")}${full ? "" : " · mostrando a última de cada"}`,
      items: items.map(({ bad: _b, count: _c, ...i }) => i),
      more: 0,
    });
    for (const i of items)
      if (i.bad) attention.push(`${i.name} fora do normal em ${i.bad} de ${i.count}`);
  }
  return {
    title:
      f.cat === "tudo"
        ? "Resumo geral"
        : f.cat === "sentir"
          ? "Resumo dos sintomas"
          : "Resumo das medições",
    period: `Últimos ${periodDays} dias · ${plural(days, "dia", "dias")} com anotação`,
    attention,
    blocks,
  };
}

/** Pontos de uma medição para o gráfico de linha (do mais antigo ao mais novo). */
export function vitalSeries(
  vit: Pick<VitalReading, "tipo" | "valor" | "valor2" | "medido_em">[],
  kind: VitalKind,
): { label: string; valor: number; valor2?: number }[] {
  return vit
    .filter((r) => r.tipo === kind)
    .slice()
    .sort((a, b) => a.medido_em.localeCompare(b.medido_em))
    .map((r) => ({
      label: dm(r.medido_em),
      valor: r.valor,
      ...(r.valor2 != null ? { valor2: r.valor2 } : {}),
    }));
}

// ---------- Altura (para o IMC), guardada no próprio celular ----------

const HEIGHT_KEY = "cuidar-altura-cm";
export function readHeight(): number | null {
  try {
    const n = Number(globalThis.localStorage?.getItem(HEIGHT_KEY));
    return n >= 100 && n <= 230 ? n : null;
  } catch {
    return null;
  }
}
export function saveHeight(cm: number | null) {
  try {
    if (cm == null) globalThis.localStorage?.removeItem(HEIGHT_KEY);
    else globalThis.localStorage?.setItem(HEIGHT_KEY, String(Math.round(cm)));
  } catch {
    /* sem armazenamento: o IMC só não aparece */
  }
}
/** "1,65", "165", "1.65 m" → 165 (cm). */
export function parseHeight(s: string): number | null {
  const n = Number(s.replace(",", ".").replace(/[^\d.]/g, ""));
  if (!n) return null;
  const cm = n < 3 ? n * 100 : n;
  return cm >= 100 && cm <= 230 ? Math.round(cm) : null;
}
