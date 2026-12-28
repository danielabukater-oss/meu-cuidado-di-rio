// Conferência única do assistente: entende "sim", "não", "cancelar" e as correções faladas
// ("muda o horário para nove", "não, é 50 miligramas", "acrescenta às 14h", "tira a febre").
// Sem React: testado em src/test/voice-review.test.ts.

import { cleanText } from "@/lib/voice-fill";
import { collapseFixes, digitize, normalize } from "@/lib/voice-parser";
import {
  parseChoice,
  parseCommand,
  parseMulti,
  parseNumber,
  parseTimes,
  parseYesNo,
  type Option,
} from "@/lib/voice-tools";

export type WizardValue = string | number | string[] | boolean;
export type Values = Record<string, WizardValue>;

export type WizardStep = {
  id: string;
  /** Nome curto na conferência ("Dose"). */
  label: string;
  /** Outras formas de chamar o campo na hora de corrigir. */
  words?: string[];
  /** Pergunta falada, só quando a informação é obrigatória e a pessoa não disse. */
  ask: string;
  kind: "text" | "number" | "choice" | "multi" | "times" | "yesno";
  /** Um horário só (consulta, atividade). */
  single?: boolean;
  options?: Option[];
  /** true, ou uma regra que depende do que já foi respondido. */
  optional?: boolean | ((v: Values) => boolean);
  /** Já preenchido na tela (edição ou valor padrão): entra na conferência sem perguntar. */
  initial?: WizardValue | undefined;
  /**
   * O que o app supõe quando a pessoa não disse. Entra no resumo marcado como sugestão,
   * em vez de virar mais uma pergunta.
   */
  assume?: (v: Values) => WizardValue | undefined;
  /** Valor em palavras. */
  show?: (v: WizardValue) => string;
  /** Quando devolve false, o campo não se aplica (depende de outra resposta). */
  when?: (v: Values) => boolean;
  /** Validação; devolve a frase de erro. */
  check?: (v: WizardValue) => string | undefined;
  /** Nome próprio: sem a pessoa citar o campo, só muda em "não é X, é Y". */
  loose?: boolean;
  /** Leitura própria do campo (data, celular, dinheiro...). */
  parse?: (text: string) => WizardValue | undefined;
};

const keysOf = (s: WizardStep) => [s.label, ...(s.words ?? [])].map(normalize);

export const isOptional = (s: WizardStep, v: Values) =>
  typeof s.optional === "function" ? s.optional(v) : !!s.optional;

/** Campo citado na frase ("medir a glicose" → glicemia). */
export const mentioned = (text: string, steps: WizardStep[]) =>
  steps.find((s) => keysOf(s).some((k) => ` ${normalize(text)} `.includes(` ${k} `)));

export function showValue(s: WizardStep, v: WizardValue): string {
  if (s.show) return s.show(v);
  const label = (x: string) => s.options?.find((o) => o.value === x)?.label ?? x;
  if (Array.isArray(v)) {
    const items = v.map((x) =>
      s.kind === "times" ? x.replace(":", "h").replace(/h00$/, "h") : label(x),
    );
    return items.length > 1
      ? `${items.slice(0, -1).join(", ")} e ${items.at(-1)}`
      : (items[0] ?? "");
  }
  if (typeof v === "boolean") return v ? "sim" : "não";
  if (typeof v === "number") return String(v).replace(".", ",");
  return label(v);
}

const SWAP =
  /\bn[ãa]o (?:é|e|era|foi|s[ãa]o)\s+(.+?)[\s,]+(?:é|e sim|e|s[ãa]o|mas sim|foi|era)\s+(.+)$/i;

/** "não é losartana, é enalapril" → "enalapril". */
export function fixText(text: string): string {
  const m = text.match(SWAP);
  if (m?.[2]) return m[2];
  return text.replace(/^\s*(?:n[ãa]o|errado|est[áa] errado|t[áa] errado|na verdade)\b[\s,.]*/i, "");
}

export function parseFor(s: WizardStep, text: string): WizardValue | undefined {
  if (s.parse) return s.parse(text);
  switch (s.kind) {
    case "number":
      return parseNumber(text);
    case "choice":
      return parseChoice(text, s.options ?? []);
    case "multi": {
      const v = parseMulti(text, s.options ?? []);
      return v.length ? v : undefined;
    }
    case "times": {
      const v = parseTimes(text);
      return v.length ? (s.single ? v.slice(0, 1) : v) : undefined;
    }
    case "yesno":
      return parseYesNo(text);
    default:
      return cleanText(text) || undefined;
  }
}

const EDIT =
  /\b(muda|mudar|mude|troca|trocar|troque|corrige|corrigir|altera|alterar|edita|editar|arruma|arrumar|errad[oa]|errei|acrescenta\w*|adiciona\w*|inclu\w+|coloca|coloque|bota|poe|tira|tirar|tire|remove|remover|apaga|na verdade|mas|falta|faltou|nao)\b/;
const ADD = /\b(acrescenta\w*|adiciona\w*|inclu\w+|tambem|mais)\b/;
const DROP = /\b(tira|tirar|tire|remove|remover|apaga|apagar)\b/;
const JUST_YES =
  /^(?:(?:sim|isso|mesmo|ai|certo|certinho|correto|pode|salvar|salva|salve|gravar|grava|confirmo|confirmar|confirma|confirmado|ta|esta|tudo|ok|okay|beleza|perfeito|exato|exatamente|e|eh|claro|com|certeza|anota|anotar|agora|por|favor|aham|uhum|joia|ja|cadastra|cadastrar|cadastro|bom|otimo|obrigad[oa]) ?)+$/;

export type Review =
  | { do: "save" }
  | { do: "cancel" }
  | { do: "read" }
  | { do: "edit" }
  | { do: "ask"; id: string }
  | { do: "set"; values: Values }
  | { do: "unknown" };

/** Decide o que a pessoa quer depois de ouvir a conferência. */
export function reviewSpeech(
  text: string,
  steps: WizardStep[],
  values: Values,
  extract?: (text: string) => Values,
): Review {
  const t = normalize(text);
  const cmd = parseCommand(text);
  if (
    cmd === "cancelar" ||
    /\b(nao (quero )?(salva|salvar|salve|grava|gravar|cadastra|cadastrar|confirma|confirmar|confirmo))\b/.test(
      t,
    )
  )
    return { do: "cancel" };
  if (JUST_YES.test(t) || cmd === "pronto") return { do: "save" };
  if (cmd === "repetir") return { do: "read" };
  if (
    cmd === "voltar" ||
    /^(nao|errado|esta errado|ta errado|editar|corrigir|mudar|nao esta certo)$/.test(t)
  )
    return { do: "edit" };

  // Qual campo a pessoa citou? O nome mais comprido vence ("data do retorno" antes de "data").
  let hit: { s: WizardStep; k: string; at: number } | undefined;
  for (const s of steps)
    for (const k of keysOf(s)) {
      const at = ` ${t} `.indexOf(` ${k} `);
      if (at >= 0 && (!hit || k.length > hit.k.length)) hit = { s, k, at };
    }
  const editing = EDIT.test(t);
  const merge = (s: WizardStep, v: WizardValue): WizardValue => {
    const old = values[s.id];
    if (!Array.isArray(v) || !Array.isArray(old) || s.single) return v;
    if (DROP.test(t)) return old.filter((x) => !v.includes(x));
    if (ADD.test(t)) {
      const all = [...new Set([...old, ...v])];
      return s.kind === "times" ? all.sort() : all;
    }
    return v;
  };

  if (hit) {
    const { s, k } = hit;
    if (DROP.test(t) && isOptional(s, values) && !Array.isArray(values[s.id]))
      return { do: "set", values: { [s.id]: "" } };
    // Fica com o que veio depois do nome do campo.
    const words = text.trim().split(/\s+/);
    const nk = k.split(" ").length;
    const norm = words.map((w) => normalize(w));
    let i = norm.findIndex((_, j) => norm.slice(j, j + nk).join(" ") === k);
    i = i < 0 ? 0 : i + nk;
    const after = fixText(
      words
        .slice(i)
        .join(" ")
        .replace(
          /^[\s,]*(?:(?:para|pra|pro|é|eh|e|s[ãa]o|est[áa]|t[áa]|errad[oa]|do|da|de|dele|dela|rem[ée]dio|consulta)[\s,]+)*/i,
          "",
        ),
    );
    const v = after
      ? (parseFor(s, after) ?? (s.kind === "text" ? undefined : parseFor(s, text)))
      : undefined;
    if (v !== undefined && !(s.kind === "yesno" && !after))
      return { do: "set", values: { [s.id]: merge(s, v) } };
    if (editing || !extract) return { do: "ask", id: s.id };
  }

  // Sem citar o campo: "não, é 50 miligramas", "às nove da noite", "acrescenta para pressão".
  const clean = fixText(text);
  const got: Values = {};
  const found = extract?.(clean) ?? {};
  for (const [id, v] of Object.entries(found)) {
    const s = steps.find((x) => x.id === id);
    // Texto livre só muda quando a pessoa deixou claro que é correção.
    if (s?.kind === "text" && !s.parse && !editing) continue;
    if (s?.loose && (Object.keys(found).length > 1 || !SWAP.test(text))) continue;
    got[id] = s ? merge(s, v) : v;
  }
  if (!Object.keys(got).length)
    for (const s of steps) {
      if (s.kind !== "times" && s.kind !== "multi" && s.kind !== "choice") continue;
      if (s.loose && !SWAP.test(text)) continue;
      const v =
        s.kind === "times"
          ? parseTimes(clean, { strict: !/\bas\b/.test(collapseFixes(digitize(clean))) })
          : parseFor(s, clean);
      if (v !== undefined && (!Array.isArray(v) || v.length)) {
        got[s.id] = merge(s, Array.isArray(v) && s.single ? v.slice(0, 1) : v);
        break;
      }
    }
  // Só um número ("três"): vale para o único campo de número da tela.
  const nums = steps.filter((s) => s.kind === "number");
  if (!Object.keys(got).length && nums.length === 1 && nums[0]) {
    const only = collapseFixes(digitize(clean)).trim();
    const v = /^(?:e )?\d+(?:\.\d+)?$/.test(only) ? parseFor(nums[0], clean) : undefined;
    if (v !== undefined) got[nums[0].id] = v;
  }
  if (Object.keys(got).length) return { do: "set", values: got };
  if (editing) return { do: "edit" };
  if (parseYesNo(text) === true && !editing) return { do: "save" };
  return { do: "unknown" };
}
