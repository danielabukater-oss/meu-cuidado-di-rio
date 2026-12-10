// Ferramentas puras do assistente guiado por voz (sem IA paga, sem internet extra).
// Tudo aqui é testável: recebe o texto falado e devolve o valor para preencher a tela.

import { normalize, parseTime, wordToNum } from "@/lib/voice-parser";

export type Option = { value: string; label: string; aliases?: string[] };

/** Comandos que valem em qualquer pergunta do assistente. */
export type WizardCommand = "voltar" | "repetir" | "pular" | "cancelar" | "pronto";

export function parseCommand(text: string): WizardCommand | undefined {
  const t = normalize(text);
  if (/^(voltar|volta|anterior)\b/.test(t)) return "voltar";
  if (/^(repetir|repete|de novo|nao entendi|o que)\b/.test(t)) return "repetir";
  if (/^(pular|pula|proxima|nao sei|deixa pra la|nenhum|nenhuma)\b/.test(t)) return "pular";
  if (/^(cancelar|cancela|parar|para|sair)\b/.test(t)) return "cancelar";
  if (/^(pronto|so isso|e so|terminei|acabou|salvar|pode salvar)\b/.test(t)) return "pronto";
  return undefined;
}

/** "sim" / "não" falado. */
export function parseYesNo(text: string): boolean | undefined {
  const t = normalize(text);
  if (/\b(nao|errado|negativo|ta errado)\b/.test(t)) return false;
  if (/\b(sim|isso|certo|correto|pode|ok|beleza|confirmo|esta certo|ta certo|exato)\b/.test(t))
    return true;
  return undefined;
}

/** Número falado: "50", "cinquenta", "dois e meio", "meio". */
export function parseNumber(text: string): number | undefined {
  const t = normalize(text.replace(/(\d)[,.](\d)/g, "$1d$2"));
  const d = t.match(/\d+(?:d\d+)?/);
  if (d) return Number(d[0].replace("d", "."));
  if (/\bmeio\b|\bmeia\b/.test(t) && !/\be meio\b|\be meia\b/.test(t)) return 0.5;
  // "vinte e cinco", "dois e meio"
  const words = t.split(" ");
  let total: number | undefined;
  for (let i = 0; i < words.length; i++) {
    const w = words[i] ?? "";
    const n = wordToNum(w);
    if (n !== undefined && !["meio-dia", "meiodia", "meia-noite"].includes(w)) {
      total = (total ?? 0) + n;
    } else if ((w === "meio" || w === "meia") && total !== undefined) {
      total += 0.5;
    }
  }
  return total;
}

/** Uma opção falada (compara pelo nome e pelos apelidos, sem acento). */
export function parseChoice(text: string, options: Option[]): string | undefined {
  return parseMulti(text, options)[0];
}

/** Várias opções faladas de uma vez: "dor nas costas e dor de cabeça". */
export function parseMulti(text: string, options: Option[]): string[] {
  const t = ` ${normalize(text)} `;
  const hits: { value: string; pos: number; len: number }[] = [];
  for (const o of options) {
    for (const k of [o.label, ...(o.aliases ?? [])]) {
      const n = normalize(k);
      const pos = t.indexOf(` ${n}`);
      if (n && pos >= 0) hits.push({ value: o.value, pos, len: n.length });
    }
  }
  // Mais longo primeiro: "dor nas costas" vence "dor".
  hits.sort((a, b) => b.len - a.len);
  const used: [number, number][] = [];
  const out: { value: string; pos: number }[] = [];
  for (const h of hits) {
    const end = h.pos + h.len;
    if (used.some(([s, e]) => h.pos < e && end > s)) continue;
    if (out.some((o) => o.value === h.value)) continue;
    used.push([h.pos, end]);
    out.push({ value: h.value, pos: h.pos });
  }
  return out.sort((a, b) => a.pos - b.pos).map((o) => o.value);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Vários horários: "oito da manhã e oito da noite", "8h, 14h e 20h", "às 8 e meia". */
export function parseTimes(text: string): string[] {
  const parts = text
    .split(/[,;]/)
    .map((c) =>
      normalize(c)
        .replace(/\be meia\b/g, ":30")
        .replace(/\s*:\s*30/g, ":30"),
    )
    .flatMap((c) => c.split(/\s+(?:e|mais)\s+|\s+(?=\d{1,2}h)/))
    .map((c) => c.trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const p of parts) {
    let chunk = p.replace(/(\d{1,2}):30/, "$1h30").replace(/([a-z]+):30/, "$1 e meia");
    if (/^\d{1,2}$/.test(chunk) || /^[a-z]+$/.test(chunk)) chunk = `as ${chunk}`;
    if (/^\d{1,2} da (manha|tarde|noite|madrugada)$/.test(chunk)) chunk = `as ${chunk}`;
    if (/^[a-z]+ da (manha|tarde|noite|madrugada)$/.test(chunk)) chunk = `as ${chunk}`;
    const tm = parseTime(chunk);
    if (tm) {
      const v = `${pad(tm.hour)}:${pad(tm.minute)}`;
      if (!out.includes(v)) out.push(v);
    }
  }
  return out.sort();
}

export const isSupportedBrowser = () =>
  typeof window !== "undefined" &&
  ("SpeechRecognition" in window || "webkitSpeechRecognition" in window);

// ---------- Pedido por voz de qualquer tela: para onde ir ----------

export type VoiceRoute = {
  to:
    | "/app"
    | "/remedios"
    | "/como-estou"
    | "/consultas"
    | "/familia"
    | "/atividades"
    | "/sos"
    | "/configuracoes";
  search?: Record<string, string | number>;
  /** Frase para confirmar em voz alta. */
  say: string;
};

/**
 * Entende o pedido falado em qualquer tela e decide qual função abrir.
 * `voz: 1` pede para a tela de destino já abrir o assistente guiado.
 */
export function routeVoice(text: string): VoiceRoute | undefined {
  const t = normalize(text);
  if (!t) return undefined;
  if (/\b(socorro|emergencia|sos|me ajuda|ajuda|cai|caiu|passando mal|infarto|desmai)\b/.test(t))
    return { to: "/sos", say: "Abrindo o SOS" };
  if (
    /\b(cadastr|adicion|novo remedio|colocar remedio|incluir remedio)/.test(t) &&
    /\bremedio/.test(t)
  )
    return { to: "/remedios", search: { v: "novo", voz: 1 }, say: "Vamos cadastrar um remédio" };
  if (/\b(tomei|ja tomei|tomar|nao tomei|esqueci de tomar)\b/.test(t))
    return { to: "/remedios", search: { v: "hoje", voz: 1 }, say: "Abrindo os remédios de hoje" };
  if (/\bremedio/.test(t)) return { to: "/remedios", say: "Abrindo os seus remédios" };
  if (/\b(consulta|medico|medica|doutor|doutora)/.test(t))
    return { to: "/consultas", say: "Abrindo as consultas" };
  if (
    /\b(pressao|glicemia|glicose|acucar|batimento|saturacao|oxigenio|temperatura|peso|medir|medicao|medida)/.test(
      t,
    )
  )
    return { to: "/como-estou", search: { v: "medir" }, say: "Abrindo as medições" };
  if (/\b(historico|anotacoes)\b/.test(t))
    return { to: "/como-estou", search: { v: "historico" }, say: "Abrindo o histórico" };
  if (/\b(dor|doi|doendo|sinto|sentindo|tontura|enjoo|febre|tosse|cansad|mal|como estou)/.test(t))
    return {
      to: "/como-estou",
      search: { v: "sentir", voz: 1 },
      say: "Vamos anotar como você está",
    };
  if (/\b(familia|filho|filha|neto|neta|contato|ligar para)/.test(t))
    return { to: "/familia", say: "Abrindo a família" };
  if (/\b(atividade|caminhada|passeio|ginastica|amigo|amiga|cafe|bingo|danca)/.test(t))
    return { to: "/atividades", say: "Abrindo as atividades" };
  if (/\b(letra|ajuste|configura|perfil|contraste)/.test(t))
    return { to: "/configuracoes", say: "Abrindo os ajustes" };
  if (/\b(inicio|voltar|comeco|tela inicial)\b/.test(t))
    return { to: "/app", say: "Voltando ao início" };
  return undefined;
}
