// Ferramentas puras do assistente guiado por voz (sem IA paga, sem internet extra).
// Tudo aqui é testável: recebe o texto falado e devolve o valor para preencher a tela.

import {
  classifyEmergency,
  collapseFixes,
  digitize,
  normalize,
  scanTimes,
  wordToNum,
} from "@/lib/voice-parser";
import { hasDrug } from "@/lib/voice-drugs";
import { correctWords } from "@/lib/voice-fuzzy";

export type Option = { value: string; label: string; aliases?: string[] };

/** Comandos que valem em qualquer pergunta do assistente. */
export type WizardCommand = "voltar" | "repetir" | "pular" | "cancelar" | "pronto";

const POLITE =
  /\b(por favor|por gentileza|pra mim|para mim|eu|quero|queria|pode|vamos|vou|vai|entao|bom|olha|agora|ta|to|uma|um|a|o|essa|esta|esse|isso ai|pergunta|resposta|tudo|app|aplicativo)\b/g;
const COMMANDS: [WizardCommand, string][] = [
  ["voltar", "voltar|volta|volte|anterior|atras"],
  [
    "repetir",
    "repetir|repete|repita|de novo|outra vez|nao entendi|nao ouvi|nao escutei|como|como e|como e que e|que|oque|hein|fala",
  ],
  [
    "pular",
    "pular|pula|pule|proxima|proximo|passar|passa|nao sei|nao lembro|sei la|deixa pra la|deixa para la|nenhum|nenhuma|nao tem|nao tenho|nao precisa|sem",
  ],
  ["cancelar", "cancelar|cancela|cancele|parar|pare|para|sair|sai|fechar|fecha|desistir|desisto"],
  [
    "pronto",
    "pronto|e so isso|so isso|e so|so|terminei|acabou|acabei|mais nada|salvar|salva|salve|grava|gravar|finalizar",
  ],
];

/**
 * Comando falado. Só vale quando a frase INTEIRA é um comando: "para pressão alta" é resposta,
 * não é "parar"; "de novo com o doutor Carlos" também é resposta.
 */
export function parseCommand(text: string): WizardCommand | undefined {
  const full = normalize(text);
  const t = full.replace(POLITE, " ").replace(/\s+/g, " ").trim();
  for (const x of [full, t])
    for (const [cmd, words] of COMMANDS)
      if (x && new RegExp(`^(?:${words})(?: (?:${words}))*$`).test(x)) return cmd;
  return undefined;
}

const YES =
  /\b(sim|isso|certo|certinho|certissimo|correto|corretissimo|pode|ok|okay|beleza|blz|confirmo|confirma|confirmar|confirmado|exato|exatamente|claro|certeza|positivo|perfeito|aham|uhum|joia|tomei|fui|foi|paguei|ja|quero|salva|salvar|salve|grava|gravar|anota|anotar|ta bom|esta bom|tudo bem)\b/;
const NO = /\b(nao|errado|errada|negativo|nunca|esqueci|faltei|incorreto|incorreta|nada disso)\b/;

/** "sim" / "não" falado, com os jeitos comuns de dizer. */
export function parseYesNo(text: string): boolean | undefined {
  const t = normalize(text);
  if (/^(e|eh|s)$/.test(t)) return true;
  if (/\bnao (me )?(esqueci|(esta|ta) errad)/.test(t)) return true;
  if (NO.test(t)) return false;
  if (YES.test(t)) return true;
  return undefined;
}

/** Número falado: "50", "cinquenta", "dois e meio", "meio", "cento e vinte". */
export function parseNumber(text: string): number | undefined {
  const t = collapseFixes(digitize(text));
  const box = t.match(/\b(\d+) caixas? (?:de|com) (\d+)\b/);
  if (box) return Number(box[1]) * Number(box[2]);
  const m = t.match(/\b(\d+(?:\.\d+)?)(?: (?!e\b)[a-z]+)?( e mei[oa]\b)?/);
  if (m) return Number(m[1]) + (m[2] ? 0.5 : 0);
  if (/\bmei[oa]\b/.test(t)) return 0.5;
  return undefined;
}

/**
 * Medida do aparelho: "trinta e seis e meio" → 36,5; "trinta e sete e dois" → 37,2;
 * "setenta quilos e meio" → 70,5.
 */
export function parseMeasure(text: string): number | undefined {
  const t = collapseFixes(digitize(text));
  const m = t.match(
    /\b(\d+(?:\.\d+)?)(?: (?:graus?|quilos?|kg))?(?: e (mei[oa]|\d)\b(?! (?:da|h)))?/,
  );
  if (!m) return undefined;
  const n = Number(m[1]);
  if (!m[2] || !Number.isInteger(n)) return n;
  return m[2].startsWith("mei") ? n + 0.5 : Number(`${n}.${m[2]}`);
}

/** Pressão falada: "quinze por nove", "120 por 80", "12/8", "doze e meio por oito". */
export function parsePressure(text: string): [number, number] | undefined {
  const t = collapseFixes(digitize(text)).replace(/(\d) e mei[oa]\b/g, "$1.5");
  const m = t.match(/(\d+(?:\.\d+)?)\s*(?:por|x|\/|com|e|a)\s*(\d+(?:\.\d+)?)/);
  return m ? [Number(m[1]), Number(m[2])] : undefined;
}

/** Uma opção falada (compara pelo nome e pelos apelidos, sem acento). */
export function parseChoice(text: string, options: Option[]): string | undefined {
  return parseMulti(text, options)[0];
}

/** Palavras das opções, para corrigir o que foi falado ou ouvido errado. */
const vocabOf = (options: Option[]) => [
  ...new Set(
    options.flatMap((o) => [o.label, ...(o.aliases ?? [])].flatMap((k) => normalize(k).split(" "))),
  ),
];

const FIX_BEFORE =
  /(?:^| )(?:nao|quer dizer|alias|digo|ou melhor|errei|me enganei|desculpa)(?: \|)?(?: e| eh)?(?: \|)*$/;

/**
 * Várias opções faladas de uma vez: "dor nas costas e dor de cabeça".
 * Entende negação ("não tenho febre, só tosse") e correção ("dor nas costas, não, de barriga").
 */
export function parseMulti(text: string, options: Option[]): string[] {
  const clean = normalize(text.replace(/[,.;!?]+/g, " ¦ ")).replace(/¦/g, "|");
  const t = ` ${correctWords(clean, vocabOf(options))} `
    .replace(/ (mas|so|porem|apenas) /g, " | ")
    .replace(/ e (?=(estou|to|tenho|sinto|tive) )/g, " | ");
  const hits: { value: string; pos: number; len: number; key: string }[] = [];
  for (const o of options) {
    for (const k of [o.label, ...(o.aliases ?? [])]) {
      const n = normalize(k);
      if (!n) continue;
      for (let pos = t.indexOf(` ${n}`); pos >= 0; pos = t.indexOf(` ${n}`, pos + 1))
        hits.push({ value: o.value, pos, len: n.length, key: n });
    }
  }
  // Mais longo primeiro: "dor nas costas" vence "dor".
  hits.sort((a, b) => b.len - a.len || a.pos - b.pos);
  const used: [number, number][] = [];
  const kept: typeof hits = [];
  for (const h of hits) {
    const end = h.pos + h.len;
    if (used.some(([s, e]) => h.pos < e && end > s)) continue;
    used.push([h.pos, end]);
    kept.push(h);
  }
  kept.sort((a, b) => a.pos - b.pos);
  let out: string[] = [];
  let last = 0;
  for (const h of kept) {
    const between = t.slice(last, h.pos).trimEnd();
    last = h.pos + h.len;
    if (out.length && FIX_BEFORE.test(between)) out = out.slice(0, -1);
    else if (h.key !== "nada") {
      const seg = t.slice(t.lastIndexOf("|", h.pos) + 1, h.pos);
      if (/\b(nao|nem|sem)\b(?: [a-z]+){0,6} *$/.test(seg)) continue;
    }
    if (!out.includes(h.value)) out.push(h.value);
  }
  return out;
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Vários horários: "oito da manhã e oito da noite", "8h, 14h e 20h", "de oito em oito horas",
 * "três vezes ao dia", "de manhã e à noite".
 */
export function parseTimes(text: string, o: { strict?: boolean } = {}): string[] {
  const t = collapseFixes(digitize(text));
  const every =
    t.match(/\b(\d{1,2}) em \1\b/) ?? t.match(/\bcada (\d{1,2}) h/) ?? t.match(/\b(\d{1,2})\/\1\b/);
  const n = every ? Number(every[1]) : 0;
  if ([2, 3, 4, 6, 8, 12, 24].includes(n)) {
    const from = t.match(/\b(?:partir|comecando|primeir[ao]|inicio|comeca)\b.*$/)?.[0] ?? "";
    const h0 = scanTimes(from, { single: true })[0] ?? { hour: 8, minute: 0 };
    return Array.from(
      { length: 24 / n },
      (_, i) => `${pad((h0.hour + i * n) % 24)}:${pad(h0.minute)}`,
    ).sort();
  }
  const found = scanTimes(text, { strict: !!o.strict, parts: true }).map(
    (x) => `${pad(x.hour)}:${pad(x.minute)}`,
  );
  if (found.length) return [...new Set(found)].sort();
  const per = t.match(/\b(\d) (?:vez|vezes) (?:ao|por|no) dia\b/);
  const byDay: Record<string, string[]> = {
    "1": ["08:00"],
    "2": ["08:00", "20:00"],
    "3": ["08:00", "14:00", "20:00"],
    "4": ["08:00", "12:00", "16:00", "20:00"],
  };
  return per ? (byDay[per[1] ?? ""] ?? []) : [];
}

/** Só os dígitos de um celular falado (serve para telefone dito em pedaços). */
export function phoneDigits(text: string): string {
  const w = normalize(text)
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ");
  let d = "";
  for (let i = 0; i < w.length; i++) {
    const x = w[i] ?? "";
    if (/^\d+$/.test(x)) {
      d += x;
      continue;
    }
    if (x === "meia") {
      d += "6";
      continue;
    }
    const n = wordToNum(x);
    if (n === undefined) continue;
    const u = w[i + 1] === "e" ? wordToNum(w[i + 2] ?? "") : undefined;
    // "noventa e nove" = 99
    if (n >= 20 && n < 100 && n % 10 === 0 && u !== undefined && u > 0 && u < 10) {
      d += String(n + u);
      i += 2;
    } else d += String(n);
  }
  return d;
}

/** Celular falado: "15 99999 8888", "quinze nove noventa e nove...". Devolve 10 ou 11 dígitos. */
export function parsePhone(text: string): string | undefined {
  const digits = phoneDigits(text)
    .replace(/^0+/, "")
    .replace(/^55(?=\d{10,11}$)/, "");
  return digits.length === 10 || digits.length === 11 ? digits : undefined;
}

const MONTHS = [
  "janeiro",
  "fevereiro",
  "marco",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];
const WEEKDAYS = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];

const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * Dia falado, sempre no futuro (ou hoje): "hoje", "amanhã", "depois de amanhã",
 * "segunda-feira", "dia 15", "15 de março", "15/03". Devolve "AAAA-MM-DD".
 */
export function parseDate(
  text: string,
  now: Date = new Date(),
  /** true: número solto não é dia (frase comprida, com horário e endereço). */
  strict = false,
): string | undefined {
  const t = collapseFixes(digitize(text.replace(/\bprimeiro\b/gi, "1")));
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const plus = (n: number) => {
    const d = new Date(base);
    d.setDate(d.getDate() + n);
    return dateKey(d);
  };
  if (/\bdepois de amanha\b/.test(t)) return plus(2);
  if (/\bamanha\b/.test(t)) return plus(1);
  if (/\bhoje\b/.test(t)) return plus(0);
  const rel = t.match(/\b(?:daqui(?: a| ha)?|em|dentro de) (\d{1,3}) (dia|semana|mes)/);
  if (rel) {
    const n = Number(rel[1]);
    if (rel[2] === "mes")
      return dateKey(new Date(base.getFullYear(), base.getMonth() + n, base.getDate()));
    return plus(rel[2] === "semana" ? n * 7 : n);
  }

  // Dia e mês: "15/03", "15 de marco", "dia 15", "25 do 12"
  let day: number | undefined;
  let month: number | undefined;
  const slash =
    t.match(/\b(\d{1,2})\s*[/-]\s*(\d{1,2})\b/) ?? t.match(/\bdia (\d{1,2}) d[eo] (\d{1,2})\b/);
  const mi = MONTHS.findIndex((m) => new RegExp(`\\b${m}\\b`).test(t));
  if (slash) {
    day = Number(slash[1]);
    month = Number(slash[2]) - 1;
  } else if (mi >= 0) {
    month = mi;
    const nums = t.slice(0, t.indexOf(MONTHS[mi] ?? "")).match(/\b\d{1,2}\b(?= (?:de |do )?$)/);
    if (nums) day = Number(nums[0]);
  } else {
    const d = t.match(/\bdia (\d{1,2})\b/);
    if (d) day = Number(d[1]);
  }
  if (!day) {
    const wd = WEEKDAYS.findIndex((w) => new RegExp(`\\b${w}\\b`).test(t));
    if (wd >= 0) return plus((wd - base.getDay() + 7) % 7 || 7);
    if (/\b(semana que vem|proxima semana|outra semana)\b/.test(t)) return plus(7);
    if (/\bfim de semana\b/.test(t)) return plus((6 - base.getDay() + 7) % 7 || 7);
    if (!strict) day = Number(t.match(/\b(\d{1,2})\b/)?.[1]) || undefined;
  }
  if (!day || day < 1 || day > 31) return undefined;
  const y = base.getFullYear();
  let m = month ?? base.getMonth();
  if (month === undefined && day < base.getDate()) m += 1;
  let d = new Date(y, m, day);
  if (d < base) d = new Date(y + 1, m, day);
  if (d.getDate() !== day) return undefined; // 31 de abril etc.
  return dateKey(d);
}

/**
 * Dia falado no passado (ou hoje): "hoje", "ontem", "anteontem", "segunda-feira" (a última),
 * "dia 15", "15 de março", "15/03". Devolve "AAAA-MM-DD".
 */
export function parsePastDate(
  text: string,
  now: Date = new Date(),
  strict = false,
): string | undefined {
  const t = collapseFixes(digitize(text.replace(/\bprimeiro\b/gi, "1")));
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const minus = (n: number) => {
    const d = new Date(base);
    d.setDate(d.getDate() - n);
    return dateKey(d);
  };
  if (/\banteontem\b/.test(t)) return minus(2);
  if (/\bontem\b/.test(t)) return minus(1);
  if (/\bhoje\b/.test(t)) return minus(0);
  if (/\bsemana passada\b/.test(t)) return minus(7);
  const ago =
    t.match(/\b(?:ha|faz|tem) (?:uns |umas )?(\d{1,3}) (dia|semana)/) ??
    t.match(/\b(\d{1,3}) (dia|semana)s? atras\b/);
  if (ago) return minus(Number(ago[1]) * (ago[2] === "semana" ? 7 : 1));
  const wd = WEEKDAYS.findIndex((w) => new RegExp(`\\b${w}\\b`).test(t));
  if (wd >= 0 && !/\bdia \d/.test(t)) return minus((base.getDay() - wd + 7) % 7 || 7);
  const fut = parseDate(text, now, strict);
  if (!fut) return undefined;
  const [y, m, d] = fut.split("-").map(Number);
  let dt = new Date(y ?? 2000, (m ?? 1) - 1, d ?? 1);
  if (dt <= base) return fut;
  const hasMonth =
    /\b\d{1,2}\s*[/.-]\s*\d{1,2}\b/.test(t) ||
    MONTHS.some((mo) => new RegExp(`\\b${mo}\\b`).test(t));
  if (hasMonth)
    dt = new Date(
      base.getFullYear() - (dt.getFullYear() > base.getFullYear() ? 0 : 1),
      dt.getMonth(),
      dt.getDate(),
    );
  else
    dt = new Date(
      base.getFullYear(),
      base.getMonth() - (dt.getDate() > base.getDate() ? 1 : 0),
      dt.getDate(),
    );
  if (dt > base) dt = new Date(dt.getFullYear() - 1, dt.getMonth(), dt.getDate());
  return dateKey(dt);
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
    | "/relatorios"
    | "/vacinas"
    | "/sos"
    | "/configuracoes";
  search?: Record<string, string | number>;
  /** Frase para confirmar em voz alta. */
  say: string;
  /** Só deduziu pela data ou pela hora: se a tela aberta já é desta parte, vale a tela. */
  soft?: boolean;
};

const ROUTE_WORDS =
  "remedio remedios comprimido consulta consultas medico medica doutor doutora pressao glicemia glicose batimento batimentos saturacao temperatura medir medicao caminhada ginastica academia atividade exercicio familia familiar contato telefone socorro emergencia relatorio relatorios exame exames historico cadastrar cadastro adicionar marcar agendar tomei tomar perfil contraste cardiologista dentista tontura cabeca costas febre tosse pilates fisioterapia hidroginastica yoga natacao alongamento vacina vacinas conta costas anotacao anotacoes registro registros".split(
    " ",
  );
const ACT =
  /\b(atividade|exercicio|caminhada|caminhar|andar|esteira|corrida|correr|trilha|ginastica|funcional|tai chi|academia|musculacao|pilates|yoga|ioga|bicicleta|pedalar|fisioterapia|hidro|hidroginastica|natacao|nadar|alongamento|danca|dancar|zumba|jogar bola|joguei bola|volei|futebol|tenis|bocha|jardinagem)\b/;
const MEASURE =
  /\b(pressao|glicemia|glicose|acucar|diabete|batimento|batimentos|coracao bat|saturacao|oxigenio|oxigenacao|temperatura|termometro|balanca|peso|pesei|pesando|medir|medi|medicao|medida)\b/;
/** Vacina citada pelo nome, sem falar "vacina". */
export const VAC =
  /\b(triplice|tetraviral|tetra viral|penta|pentavalente|bcg|rotavirus|meningite|meningococica|pneumococica|dengue|febre amarela|hepatite|hpv|tetano|antitetanica|dtpa?|covid|gripe|polio|poliomielite|gotinha|catapora|varicela|zoster|raiva|vsr)\b/;
/** Jeito de tomar: quem fala assim está cadastrando, não anotando a dose de agora. */
const SCHED =
  /\b(\d+ em \d+|\d+ (?:vez|vezes) (?:ao|por|no) dia|por \d+ (?:dias?|semanas?)|tod[ao]s? (?:os |as )?(?:dias?|noites?|manhas?|domingo|segunda|terca|quarta|quinta|sexta|sabado)|em jejum|(?:antes|depois) d[oea] (?:cafe|almoco|jantar|dormir)|de manha e (?:de |a |da )?noite|pra dormir|para dormir|unidades|receitou|passou)\b/;
const TOOK = /\b(tomei|tomou|bebi|bebeu|engoli|dei|esqueci|esqueceu)\b/;
const DOC =
  /\b(consulta|consultas|medic[oa]|doutora?|dra?|dentista|cardiologista|oculista|oftalmologista|ortopedista|geriatra|neurologista|ginecologista|urologista|dermatologista|pediatra|otorrino|oncologista|reumatologista|pneumologista|nefrologista|fisioterapeuta|psicolog[oa]|psiquiatra|endocrinologista|clinico geral|nutricionista|especialista|retorno)\b/;

/**
 * Entende o pedido falado em qualquer tela e decide qual função abrir.
 * `voz: 1` abre o assistente, que preenche tudo o que foi dito e volta só para confirmar.
 */
export function routeVoice(text: string): VoiceRoute | undefined {
  const t = correctWords(normalize(text), ROUTE_WORDS);
  if (!t) return undefined;
  const past = /\b(ontem|anteontem|semana passada|mes passado|tive|teve)\b/.test(t);
  if (
    /\b(socorro|emergencia|sos|cai|caiu|passando mal|infarto|derrame|avc|desmai\w*|me machuquei)\b/.test(
      t,
    ) ||
    (!past &&
      !/\bnao (estou|to|tenho|sinto)\b/.test(t) &&
      !/\bremedio/.test(t) &&
      classifyEmergency(t) === "maxima")
  )
    return { to: "/sos", say: "Abrindo o SOS" };
  const area = (): VoiceRoute => {
    if (/\b(vacin\w*|caderneta)\b/.test(t))
      return { to: "/vacinas", search: { v: "historico" }, say: "Abrindo o histórico de vacinas" };
    if (DOC.test(t))
      return {
        to: "/consultas",
        search: { tab: "historico" },
        say: "Abrindo o histórico de consultas",
      };
    if (/\b(remedio|remedios|medicamentos?)\b/.test(t) || hasDrug(normalize(text)))
      return {
        to: "/remedios",
        search: { v: "historico" },
        say: "Abrindo o histórico de remédios",
      };
    if (ACT.test(t) || /\bexercicios\b/.test(t))
      return {
        to: "/atividades",
        search: { v: "historico" },
        say: "Abrindo o histórico de exercício",
      };
    return { to: "/como-estou", search: { v: "historico" }, say: "Abrindo o histórico" };
  };
  const report = /\b(relatorio|relatorios|pdf|excel|planilha)\b/.test(t);
  if (
    !report &&
    /\b(historico|evolucao|graficos?|quanto (?:eu )?(?:ja )?(?:gast\w+|paguei))\b/.test(t)
  )
    return area();
  // Coisas do Perfil.
  if (/\b(cuidar junto|convid\w*|convite)\b/.test(t))
    return { to: "/configuracoes", search: { aba: "junto" }, say: "Abrindo o Cuidar junto" };
  if (
    /\b(apagar (?:as |minhas |uma |a )?(?:anotac\w*|registros?|conta)|sair da conta|atualizar o app|instalar)\b/.test(
      t,
    )
  )
    return { to: "/configuracoes", search: { aba: "aplicativo" }, say: "Abrindo o Perfil" };
  if (/\b(trocar de pessoa|mudar de pessoa|outra pessoa|tenho hoje|tem hoje)\b/.test(t))
    return { to: "/app", say: "Abrindo o início" };
  const nums = digitize(t);
  const asking = /\b(quando|qual|quais|que horas|ver|mostra\w*|abrir|abre|cade)\b/.test(t);
  const when =
    !asking &&
    (!!parseDate(t, new Date(), true) || scanTimes(t, { strict: true, single: true }).length > 0);
  // "Tomou a tríplice", "vai tomar a da dengue": vacina, mesmo sem falar a palavra.
  const named =
    VAC.test(t) &&
    /\b(tomei|tomou|tomar|dei|deu|levei|marca\w*|agenda\w*|reforco|dose)\b/.test(t) &&
    !/\b(remedio|comprimido|xarope|para|pra)\b/.test(t);
  // "Tomou a vacina da gripe" não é remédio; "vacina" junto de consulta continua consulta.
  if (
    named ||
    (/\b(vacin\w*|caderneta|carteirinha de vacina\w*)\b/.test(t) && !/\bconsulta/.test(t))
  )
    return !report &&
      /\b(marca\w*|agenda\w*|vou|vai|tenho|tem|preciso|precisa)\b/.test(t) &&
      !/\b(tomei|tomou|tomaram|dei)\b/.test(t)
      ? { to: "/vacinas", search: { v: "agendar", voz: 1 }, say: "Vamos marcar a vacina" }
      : report
        ? { to: "/relatorios", search: { p: "vacinas" }, say: "Abrindo o compartilhar" }
        : /\b(tom\w+|dei|deu|levei|fiz|paguei|pagou|foi|anot\w*|registr\w*|cadastr\w*|coloc\w*)\b/.test(
              t,
            )
          ? { to: "/vacinas", search: { v: "registrar", voz: 1 }, say: "Vamos anotar a vacina" }
          : { to: "/vacinas", search: { v: "registrar" }, say: "Abrindo as vacinas" };
  if (report) {
    const p = DOC.test(t)
      ? "consultas"
      : /\b(remedio|remedios|medicamentos?|comprimidos?)\b/.test(t)
        ? "remedios"
        : ACT.test(t) || /\bexercicios\b/.test(t)
          ? "atividades"
          : MEASURE.test(t) || /\b(sintomas?|dor|dores|como estou)\b/.test(t)
            ? "como"
            : undefined;
    const d = /\b(90 dias|3 meses|trimestre)\b/.test(nums)
      ? 90
      : /\b(30 dias|mes|1 mes)\b/.test(nums)
        ? 30
        : /\b(7 dias|semana)\b/.test(nums)
          ? 7
          : undefined;
    return {
      to: "/relatorios",
      ...(p || d ? { search: { ...(p ? { p } : {}), ...(d ? { d } : {}) } } : {}),
      say: "Abrindo o compartilhar",
    };
  }
  const add =
    /\b(cadastr\w*|adicion\w*|coloc\w*|inclu\w*|nov[oa]|comecei|registr\w*|bot\w*|anot\w*)\b/.test(
      t,
    );
  if (/\b(remedio|remedios|medicamento|comprimido)\b/.test(t)) {
    if (TOOK.test(t) && !/\b(cadastr\w*|adicion\w*)\b/.test(t))
      return { to: "/remedios", search: { v: "hoje", voz: 1 }, say: "Vamos anotar os remédios" };
    if (
      add ||
      /\bpor (?:um|o|mais|outro)\b/.test(t) ||
      (hasDrug(normalize(text)) && !asking) ||
      SCHED.test(nums) ||
      (/\btom(o|ar)\b/.test(t) && /\d|\bmg\b|miligrama/.test(nums))
    )
      return { to: "/remedios", search: { v: "novo", voz: 1 }, say: "Vamos cadastrar o remédio" };
    if (/\btomar\b/.test(t))
      return { to: "/remedios", search: { v: "hoje", voz: 1 }, say: "Abrindo os remédios de hoje" };
    return { to: "/remedios", say: "Abrindo os seus remédios" };
  }
  if (
    (/\b(tomei|tomou|acabei de tomar|esqueci de tomar)\b/.test(t) &&
      !/\b(cafe|banho|agua|sol)\b/.test(t)) ||
    (TOOK.test(t) && hasDrug(normalize(text)))
  )
    return { to: "/remedios", search: { v: "hoje", voz: 1 }, say: "Vamos anotar os remédios" };
  if (/\d ?(mg|ml|mcg)\b|\b(miligrama|gotas|comprimido)/.test(digitize(t)))
    return { to: "/remedios", search: { v: "novo", voz: 1 }, say: "Vamos cadastrar o remédio" };
  // "Tomo ivermectina", "cadastrar losartana", ou só o nome do remédio.
  // "A doutora mandou parar a losartana" é a consulta, não a dose.
  const told = DOC.test(t) && /\b(mandou|disse|falou|pediu)\b/.test(t) && !/\breceitou\b/.test(t);
  if (hasDrug(normalize(text)) && !told)
    return add || SCHED.test(nums) || /\b(tomo|toma|tomar|tomando|uso|tenho)\b/.test(t)
      ? { to: "/remedios", search: { v: "novo", voz: 1 }, say: "Vamos cadastrar o remédio" }
      : { to: "/remedios", search: { v: "hoje", voz: 1 }, say: "Vamos anotar os remédios" };
  const feels = /\b(dor|dores|tont\w*|enjo\w*|vomit\w*|tosse|cansad\w*|mal|ruim|fraquez\w*)\b/.test(
    t,
  );
  // "Doze por oito", "setenta quilos", "38 de febre": o número já diz que é medição.
  const bare =
    /\b\d{1,3}(?:\.\d)?(?: e mei[oa])? (?:por|x) \d{1,3}\b/.test(nums) ||
    /\b\d{2,3}(?:\.\d)? (?:quilos?|kg)\b/.test(nums) ||
    (/\b(febre|graus)\b/.test(t) && /\b(3[5-9]|4[0-2])\b/.test(nums));
  if (
    (bare || (MEASURE.test(t) && (/\d/.test(nums) || !feels))) &&
    !/\b(marca\w*|agenda\w*)\b/.test(t)
  )
    return { to: "/como-estou", search: { v: "medir", voz: 1 }, say: "Vamos anotar a medição" };
  const phone = /\b(telefone|celular|contato|numero)\b/.test(t);
  if (
    (add &&
      /\b(familia|familiar|contato|pessoa|filh[oa]|net[oa]|irma|irmao|mae|pai|esposa|esposo|mulher|marido|ti[oa]|sobrinh[oa]|nora|genro|vizinh[oa]|amig[oa]|cuidadora?|telefone|celular)\b/.test(
        t,
      )) ||
    (phone && phoneDigits(t).length >= 8)
  )
    return { to: "/familia", search: { voz: 1 }, say: "Vamos cadastrar o contato" };
  if (DOC.test(t)) {
    if (
      /\b(fui|passei|consultei|voltei|faltei|foi a consulta|como foi|ja fiz|paguei|disse|mandou|pediu|falou)\b/.test(
        t,
      )
    )
      return {
        to: "/consultas",
        search: { v: "registrar", voz: 1 },
        say: "Vamos registrar a consulta",
      };
    // "Cadastrar médico doutor Paulo, cardiologista": sem falar em consulta.
    if (/\b(cadastr\w*|adicion\w*)\b/.test(t) && !/\bconsulta/.test(t))
      return {
        to: "/consultas",
        search: { v: "medico", voz: 1 },
        say: "Vamos cadastrar o médico",
      };
    const book = /\b(marca\w*|agenda\w*|nova|tenho|preciso|quero ir|vou)\b/.test(t);
    if (when || book)
      return {
        to: "/consultas",
        search: { v: "nova", voz: 1 },
        say: "Vamos marcar a consulta",
        ...(book ? {} : { soft: true }),
      };
    return { to: "/consultas", say: "Abrindo as consultas" };
  }
  if (ACT.test(t)) {
    if (/\b(fiz|fez|caminhei|andei|joguei|corri|nadei|terminei|fui|foi|pratiquei|voltei)\b/.test(t))
      return {
        to: "/atividades",
        search: { v: "fiz", voz: 1 },
        say: "Vamos registrar o exercício",
      };
    const book = /\b(marca\w*|combina\w*|agenda\w*|vamos|vou|quero|tenho)\b/.test(t);
    if (when || book)
      return {
        to: "/atividades",
        search: { v: "marcar", voz: 1 },
        say: "Vamos marcar o exercício",
        ...(book ? {} : { soft: true }),
      };
    return { to: "/atividades", say: "Abrindo exercício" };
  }
  if (
    /\b(caminhei|corri|pedalei|malhei|dancei|nadei|me exercitei|andei (?:\d|mei|no |na |ate |hoje|ontem))/.test(
      nums,
    )
  )
    return { to: "/atividades", search: { v: "fiz", voz: 1 }, say: "Vamos registrar o exercício" };
  if (/\banotacoes\b/.test(t))
    return { to: "/como-estou", search: { v: "historico" }, say: "Abrindo o histórico" };
  if (
    /\b(dor|dores|doi|doendo|dolorid\w*|sinto|sentindo|tontura|tont[oa]|enjoo|enjoad[oa]|vomit\w*|febre|tosse|garganta|coriza|nariz|cansad\w*|cansaco|falta de ar|triste|insonia|mal|ruim|bem|dormi|como estou|barriga|cabeca|joelhos?|costas?|coluna|estomago|pernas?|diarreia|azia|gripe|gripad[oa]|resfriad[oa]|fraquez\w*|inchad[oa]|coceira|ansios[oa])\b/.test(
      t,
    )
  )
    return {
      to: "/como-estou",
      search: { v: "sentir", voz: 1 },
      say: "Vamos anotar como você está",
    };
  if (/\b(familia|filh[oa]|net[oa]|contatos?|rede de apoio|ligar para)\b/.test(t))
    return { to: "/familia", say: "Abrindo a rede de apoio" };
  if (/\b(amig[oa]s?)\b/.test(t)) return { to: "/atividades", say: "Abrindo exercício" };
  if (/\b(letra|letras|ajustes?|configura\w*|perfil|contraste)\b/.test(t))
    return {
      to: "/configuracoes",
      ...(/\bletras?\b/.test(t) ? { search: { aba: "leitura" } } : {}),
      say: "Abrindo os ajustes",
    };
  if (/\b(inicio|voltar|comeco|tela inicial)\b/.test(t))
    return { to: "/app", say: "Voltando ao início" };
  if (/\bajud\w*\b/.test(t)) return { to: "/sos", say: "Abrindo o SOS" };
  return undefined;
}
