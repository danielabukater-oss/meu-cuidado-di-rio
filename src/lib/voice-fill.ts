// Uma frase só preenche o cadastro inteiro: "cadastrar losartana 50 miligramas, um comprimido às
// oito da manhã e oito da noite, para pressão". Cada função devolve só o que foi dito; o que
// faltar, o assistente pergunta. Funções puras (testes em src/test/voice-fill.test.ts).

import { canonDrug, matchWord } from "@/lib/voice-drugs";
import { correctWords } from "@/lib/voice-fuzzy";
import { collapseFixes, digitize, normalize, scanTimes, wordToNum } from "@/lib/voice-parser";
import {
  parseChoice,
  parseDate,
  parseMeasure,
  parseMulti,
  parseNumber,
  parsePastDate,
  parsePhone,
  parsePressure,
  parseTimes,
  phoneDigits,
  type Option,
} from "@/lib/voice-tools";

export type Filled = Record<string, string | number | string[] | boolean>;

const pad = (n: number) => String(n).padStart(2, "0");
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Tira "é...", "hum", "o nome é", "por favor" e deixa a primeira letra maiúscula. */
export function cleanText(text: string): string {
  let t = text.trim().replace(/[.!?…]+$/, "");
  // Correção no meio: vale o que veio depois.
  const fix = t.match(/^.*\b(?:quer dizer|ou melhor|ali[áa]s|me enganei|errei)\b[\s,]*(.+)$/i);
  if (fix?.[1]) t = fix[1];
  const lead =
    /^(?:(?:é|e|eh|ah|ahn|hum|hã|bom|ent[ãa]o|olha|assim|tipo|acho que|eu acho que|o nome (?:d[eoa]l?[ea]? ?(?:rem[ée]dio|m[ée]dico|pessoa|cl[íi]nica)? ?)?(?:é|e)|se chama|chama|ele é|ela é|fica (?:n[ao])?)[\s,…]+)+/i;
  t = t.replace(lead, "").replace(/[\s,]+(?:por favor|t[áa]|n[ée]|viu|s[óo] isso|pronto)$/i, "");
  return cap(t.trim());
}

/** Palavras da frase original com a versão sem acento ao lado. */
const wordsOf = (text: string) =>
  text
    .replace(/[,.;!?]+/g, " | ")
    .split(/\s+/)
    .filter(Boolean)
    .map((o) => ({ o, n: normalize(o) || o }));

const isNumber = (n: string) => /\d/.test(n) || wordToNum(n) !== undefined;

/** Primeiro nome próprio da frase, pulando as palavras de comando. */
function nameFrom(text: string, skip: Set<string>, glue: Set<string>, max = 3): string | undefined {
  const out: string[] = [];
  for (const { o, n } of wordsOf(text)) {
    const word = /^[a-z][a-z'-]*$/.test(n);
    if (!word || skip.has(n) || isNumber(n)) {
      if (out.length && glue.has(n) && out.length < max) {
        out.push(o.toLowerCase());
        continue;
      }
      if (out.length) break;
      continue;
    }
    out.push(cap(o));
    if (out.length >= max + 1) break;
  }
  while (out.length && glue.has(normalize(out.at(-1) ?? ""))) out.pop();
  return out.length ? out.join(" ") : undefined;
}

const set = (s: string) => new Set(s.split(/\s+/));
const COMMON =
  "eu quero queria preciso vou vamos pode por favor me ajuda ajude a o as os um uma uns umas e eh de da do das dos em no na nos nas com para pra pro que se meu minha meus minhas ele ela esse essa novo nova ai la aqui so tambem mais agora hoje amanha ontem depois anteontem ja sim nao entao bom olha acho tipo assim aham hum ah ahn tem tenho estou to foi fui ser sao esta ta dia dias mes hora horas manha tarde noite madrugada segunda terca quarta quinta sexta sabado domingo feira segunda-feira terca-feira quarta-feira quinta-feira sexta-feira semana vem proxima proximo passada meio meia";

// ---------- Remédio ----------

const MED_SKIP = set(
  `${COMMON} cadastrar cadastra cadastre cadastro adicionar adiciona colocar coloca coloque incluir inclui bota botar registrar registra anotar anota comecei comecar tomar tomo toma tomando usar uso remedio remedios remedinho medicamento comprimido comprimidos capsula capsulas gota gotas chama chamado chamada nome dose cada vez vezes todo todos continuo periodo quando precisar sempre mg ml mcg g miligrama miligramas grama gramas medico receitou passou mandou durante casa caixa estoque`,
);
const MED_GLUE = set("de com c d b b12 k e");
const PURPOSES: [RegExp, string][] = [
  [/\bpressao\b/, "Pressão"],
  [/\b(diabete|diabetes|acucar|glicose|glicemia)\b/, "Diabetes"],
  [/\bcolesterol\b/, "Colesterol"],
  [/\bcoracao\b/, "Coração"],
  [/\btireoide\b/, "Tireoide"],
  [/\bansiedade\b/, "Ansiedade"],
  [/\bdepressao\b/, "Depressão"],
  [/\b(dormir|sono|insonia)\b/, "Dormir"],
  [/\b(estomago|gastrite|azia|refluxo)\b/, "Estômago"],
  [/\bcirculacao\b/, "Circulação"],
  [/\b(rim|rins)\b/, "Rins"],
  [/\balergia\b/, "Alergia"],
  [/\binfeccao\b/, "Infecção"],
  [/\b(osso|ossos|osteoporose)\b/, "Ossos"],
  [/\bfebre\b/, "Febre"],
  [/\bmemoria\b/, "Memória"],
  [/\bprostata\b/, "Próstata"],
  [/\bgota\b(?!s)/, "Gota"],
];
const UNITS: Record<string, string> = { m: "mg", g: "g", c: "mcg", l: "ml", u: "UI", t: "gotas" };
const DOSE =
  /\b(\d+(?:\.\d+)?) ?(mcg|microgramas?|mg|miligramas?|miligrama|ml|mililitros?|ui|unidades|gotas?|gramas?|g)\b/;

/** "12 e meio miligramas" → "12.5 miligramas" */
const halves = (t: string) =>
  t.replace(/(\d) e mei[oa](?= (?:mg|milig|mcg|ml|g\b|grama))/g, "$1.5");

/** "cinquenta miligramas" → "50 mg". O que não reconhece volta limpo ("1 colher"). */
export function normalizeDose(text: string): string {
  const m = halves(collapseFixes(digitize(text))).match(DOSE);
  if (!m) {
    const n = collapseFixes(digitize(cleanText(text)));
    return /^\d+(\.\d+)?$/.test(n) ? n.replace(".", ",") : cleanText(text);
  }
  const u = m[2] ?? "";
  const k = /^(mcg|micro)/.test(u)
    ? "c"
    : /^(ml|mili(l))/.test(u)
      ? "l"
      : /^(mg|milig)/.test(u)
        ? "m"
        : /^got/.test(u)
          ? "t"
          : /^(ui|uni)/.test(u)
            ? "u"
            : "g";
  return `${String(m[1]).replace(".", ",")} ${UNITS[k]}`;
}

export function fillMed(text: string): Filled {
  const out: Filled = {};
  let t = halves(collapseFixes(digitize(text)));
  const cut = (re: RegExp) => {
    const m = t.match(re);
    if (m) t = t.replace(m[0], " ; ");
    return m;
  };
  const dose = t.match(DOSE);
  if (dose) {
    out["dosage"] = normalizeDose(t);
    cut(DOSE);
  }
  const box = t.match(/\b\d+ caixas? (?:de|com) \d+\b/);
  const stock =
    cut(/\b(\d+)(?: comprimidos?| capsulas?)? (?:em casa|na caixa|no estoque|sobrando)\b/) ??
    cut(
      /\b(?:tenho|tem|restam|sobraram|sobrou|ainda tem) (?:mais )?(\d+)(?: comprimidos?| capsulas?)?\b(?! caixa)/,
    ) ??
    cut(/\bcaixa (?:de|com) (\d+)(?: comprimidos?| capsulas?)?\b/);
  if (box) {
    out["stock"] = parseNumber(box[0]) ?? 0;
    cut(/\b(?:tenho |tem )?\d+ caixas? (?:de|com) \d+(?: comprimidos?)?\b/);
  } else if (stock) out["stock"] = Number(stock[1]);
  const pills =
    cut(
      /\b(\d+|mei[oa])( e mei[oa])? (?:comprimidos?|capsulas?|pilulas?|drageas?)(?: e (meio))?\b(?: (?:de|por|a) (?:cada )?vez)?/,
    ) ?? cut(/\b(\d+|mei[oa])( e mei[oa])? (?:de cada|por) vez\b/);
  if (pills)
    out["pills"] =
      (/^m/.test(pills[1] ?? "") ? 0.5 : Number(pills[1])) + (pills[2] || pills[3] ? 0.5 : 0);
  const days = cut(/\b(?:por|durante)(?: uns| umas)? (\d{1,3}) (dia|semana|mes)(?:s|es)?\b/);
  if (days) {
    out["uso"] = "period";
    out["dias"] = Number(days[1]) * (days[2] === "semana" ? 7 : days[2] === "mes" ? 30 : 1);
  } else if (
    /\b(quando precisar|se precisar|se doer|quando doer|quando sentir|quando tiver|se tiver dor|so com dor)\b/.test(
      t,
    )
  )
    out["uso"] = "as_needed";
  else if (/\b(continuo|continua|todo dia|todos os dias|sempre|vida toda|resto da vida)\b/.test(t))
    out["uso"] = "continuous";
  if (out["uso"] !== "as_needed") {
    const times = parseTimes(t, { strict: true });
    if (times.length) out["times"] = times;
  }
  // Dias da semana: "toda segunda e quinta", "de segunda a sexta".
  const days7 = "domingo segunda terca quarta quinta sexta sabado".split(" ");
  const span = t.match(/\b(?:de )?(segunda|terca|quarta)(?: feira)? a (quinta|sexta|sabado)\b/);
  const said = days7.flatMap((d, i) => (new RegExp(`\\b${d}s?\\b`).test(t) ? [i] : []));
  if (span) {
    const [a, b] = [days7.indexOf(span[1] ?? ""), days7.indexOf(span[2] ?? "")];
    out["semana"] = Array.from({ length: b - a + 1 }, (_, i) => String(a + i));
  } else if (
    said.length > 1 ||
    (said.length &&
      /\b(toda|todo|todas|todos|aos|as|nas|cada) (?:as |os )?(domingo|segunda|terca|quarta|quinta|sexta|sabado)/.test(
        t,
      ))
  )
    out["semana"] = said.map(String);
  // Para que serve: só depois de "para", "por causa de" ou "remédio de".
  const why = t.match(
    /\b(?:para|pra|pro|por causa d[aeo]s?|serve para|remedio d[aeo]|controlar|tratar)\b(?! (?:mim|cadastrar|as \d))(.*)$/,
  )?.[1];
  if (why) {
    const pain = why.match(/\bdor(?:es)?(?: (?:de|do|da|no|na|nos|nas) [a-z]+)?/);
    const p = PURPOSES.find(([re]) => re.test(why))?.[1] ?? (pain ? cap(pain[0]) : undefined);
    if (p) out["purpose"] = p;
  }
  // Nome: antes de "para ..." e sem as palavras de comando.
  const before = text.replace(/\b(?:para|pra|pro) (?!mim\b|tomar\b).*$/i, "");
  const skip = new Set([
    ...MED_SKIP,
    "almoco",
    "jantar",
    "cafe",
    "dormir",
    "deitar",
    "antes",
    "partir",
  ]);
  let name = nameFrom(before || text, skip, MED_GLUE);
  if (name) {
    if (/^vitamina$/i.test(name)) {
      const v = normalize(text).match(/\bvitamina ([abcdek])(?: ?(12|doze|6|seis))?\b/);
      if (v)
        name = `Vitamina ${(v[1] ?? "").toUpperCase()}${v[2] ? (/^(12|doze)$/.test(v[2]) ? "12" : "6") : ""}`;
    }
    name = name
      .split(" ")
      .map((w) => {
        const c = canonDrug(normalize(w));
        return c ? cap(c) : w;
      })
      .join(" ")
      .replace(/ ([a-z])$/, (_, c: string) => ` ${c.toUpperCase()}`);
    out["name"] = name;
  }
  return out;
}

const DOSE_SKIP = set(
  `${COMMON} tomei tomou tomar tomo tomando remedio remedios remedinho remedinhos comprimido comprimidos medicamento medicamentos todos todas tudo ambos menos mas porem esqueci esqueceu nenhum nenhuma nada todinhos certinho direitinho cedo almoco jantar cafe cada anotar anota marcar marca registrar daqui pouco hora horario meu acabei acabou mg mcg ml miligrama miligramas grama gramas gotas gota capsula capsulas chama chamado chamada nome dose`,
);

/** "tomei a losartana mas não tomei a metformina" / "tomei todos". Chave = id da dose. */
export function fillDoses(
  text: string,
  list: {
    id: string;
    name: string;
    /** Outras palavras que valem para ele (princípio ativo). */
    words?: string[];
    /** Só entra quando a pessoa cita o nome. */
    extra?: boolean;
  }[],
): Filled {
  const out: Filled = {};
  const vocab = list.flatMap((d) => [...normalize(d.name).split(" "), ...(d.words ?? [])]);
  const t = normalize(text.replace(/[,.;]+/g, " ¦ "))
    .replace(/¦/g, "|")
    .split(" ")
    .map((w) => (DOSE_SKIP.has(w) ? w : (matchWord(w, vocab) ?? w)))
    .join(" ");
  if (/\b(ainda nao|mais tarde|daqui a pouco|vou tomar|depois eu)\b/.test(t)) return out;
  const parts = t.split(/ (?:\||mas|porem|so que) | e (?=(?:nao|ja|tomei|esqueci)\b)/);
  let said: boolean | undefined;
  let named = false;
  for (const p of parts) {
    if (
      /\b(nao (?:tomei|tomou)|esqueci|faltou|menos|nao)\b/.test(p) &&
      !/\bnao (?:me )?esqueci\b/.test(p)
    )
      said = false;
    else if (/\b(tomei|tomou|ja|sim|esqueci)\b/.test(p)) said = true;
    if (said === undefined) continue;
    for (const d of list) {
      const first = normalize(d.name).split(" ")[0] ?? "";
      const keys = [first, ...(d.words ?? [])].filter(Boolean);
      if (keys.some((k) => ` ${p} `.includes(` ${k} `))) {
        out[d.id] = said;
        named = true;
      }
    }
  }
  // Falou um remédio que não está na lista: não marca os outros por engano.
  const other = nameFrom(text.replace(/[,.;]+/g, " "), DOSE_SKIP, new Set());
  if (!named && other) return out;
  // Sem falar o nome: vale para todos os da vez ("já tomei", "tomei todos", "tomei tudo menos...").
  const all = /\b(todos|todas|tudo|os remedios)\b/.test(t);
  if (all || !named) {
    const v = /\b(tomei|tomou|ja)\b/.test(t) && !/^(?:eu )?(?:nao|ainda nao)\b/.test(t);
    if (said !== undefined || v)
      for (const d of list) if (!d.extra && !(d.id in out)) out[d.id] = all ? v : (said ?? v);
  }
  return out;
}

/**
 * Remédios que a pessoa disse que tomou, mesmo sem cadastro: "tomei ivermec e dipirona" →
 * ["Ivermectina", "Dipirona"]. `answer`: resposta à pergunta "qual remédio?" (sem o "tomei").
 */
export function takenNames(text: string, answer = false): string[] {
  const out: string[] = [];
  let said = answer;
  const parts = fixTaken(text)
    .replace(/\b(?:para|pra|por causa d[aeo]) .*$/i, "")
    .split(/\s*[,.;]+\s*|\s+(?:mas|por[ée]m|e)\s+/i);
  for (const p of parts) {
    const n = normalize(p);
    if (/\b(nao|esqueci|faltou|menos)\b/.test(n) && !/\bnao (?:me )?esqueci\b/.test(n))
      said = false;
    else if (/\b(tomei|tomou|tomar)\b/.test(n)) said = true;
    if (!said) continue;
    const name = nameFrom(p, DOSE_SKIP, MED_GLUE);
    // "O da pressão" diz para que serve, não o nome.
    if (!name || PURPOSES.some(([re]) => re.test(normalize(name))) || /^dor\b/i.test(name))
      continue;
    const full = name
      .split(" ")
      .map((w) => {
        const c = canonDrug(normalize(w));
        return c ? cap(c) : w;
      })
      .join(" ");
    if (!out.includes(full)) out.push(full);
  }
  return out;
}
/** "tomei losartana, não, dipirona" → vale a última. */
const fixTaken = (t: string) =>
  t.replace(
    /\b(tomei|tomou)\b(?:(?!\btomei\b).)*?,?\s+(?:n[ãa]o|quer dizer|ali[áa]s|ou melhor),?\s+(?!tom)(?:foi |[ée] )?/i,
    "$1 ",
  );

/** Remédio cadastrado citado pelo motivo: "tomei o da pressão". */
export function purposeOf(text: string): string | undefined {
  const t = normalize(text);
  if (!/\b(d[aeo]|para|pra)\b/.test(t)) return undefined;
  return PURPOSES.find(([re]) => re.test(t))?.[1];
}

/** Quando tomou: "ontem às oito", "às nove". Sem dizer = agora. Nunca no futuro. */
export function takenAt(text: string, now: Date): string | undefined {
  const t = normalize(text);
  const back = /\banteontem\b/.test(t) ? 2 : /\bontem\b/.test(t) ? 1 : 0;
  const h = scanTimes(text, { strict: true, single: true })[0];
  if (!back && !h) return undefined;
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
  d.setHours(h?.hour ?? now.getHours(), h?.minute ?? now.getMinutes());
  const at = d.getTime() > now.getTime() ? now : d;
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}T${pad(at.getHours())}:${pad(at.getMinutes())}`;
}

// ---------- Consulta ----------

const SPECIALTIES: [string, string][] = [
  ["Cardiologista", "cardiologista cardiologia cardio"],
  ["Oftalmologista", "oftalmologista oculista oftalmo"],
  ["Dentista", "dentista odontologista"],
  ["Ginecologista", "ginecologista gineco"],
  ["Ortopedista", "ortopedista ortopedia"],
  ["Dermatologista", "dermatologista dermato"],
  ["Geriatra", "geriatra"],
  ["Neurologista", "neurologista neuro"],
  ["Psiquiatra", "psiquiatra"],
  ["Psicólogo", "psicologo psicologa"],
  ["Endocrinologista", "endocrinologista endocrino"],
  ["Urologista", "urologista"],
  ["Pediatra", "pediatra"],
  ["Nutricionista", "nutricionista"],
  ["Fisioterapeuta", "fisioterapeuta"],
  ["Otorrino", "otorrino otorrinolaringologista"],
  ["Reumatologista", "reumatologista"],
  ["Gastroenterologista", "gastroenterologista gastro"],
  ["Pneumologista", "pneumologista"],
  ["Nefrologista", "nefrologista"],
  ["Oncologista", "oncologista"],
  ["Angiologista", "angiologista vascular"],
];
const SPEC_VOCAB = SPECIALTIES.flatMap(([, k]) => k.split(" "));
export function parseSpecialty(text: string): string | undefined {
  const t = correctWords(normalize(text), SPEC_VOCAB);
  if (/\bclinic[oa] geral\b/.test(t)) return "Clínico geral";
  return SPECIALTIES.find(([, k]) => k.split(" ").some((x) => t.split(" ").includes(x)))?.[0];
}

const VISIT_STOP = set(
  `${COMMON} consulta consultas retorno marcar marca agendar agenda medico medica doutor doutora dr dra clinica hospital posto rua avenida levar exame exames disse falou mandou pediu recomendou paguei custou reais realizada primeira volta voltar ${SPEC_VOCAB.join(" ")} geral especialista particular convenio`,
);
const PLACE =
  /\b(?:n[ao]|em|l[áa] n[ao]|endere[çc]o(?: é)?)\s+((?:rua|avenida|av\.?|hospital|cl[íi]nica|posto|upa|ubs|shopping|pra[çc]a|santa casa|unimed)\b.*)$/i;

function doctorOf(text: string): string | undefined {
  const m = text.match(/\b(doutora|doutor|dra\.?|dr\.?)\s+(.+)$/i);
  if (m) {
    const n = nameFrom(m[2] ?? "", new Set(VISIT_STOP), set("de da dos"), 2);
    // O nome tem de vir logo depois de "doutor".
    if (n && normalize(m[2] ?? "").startsWith(normalize(n.split(" ")[0] ?? "")))
      return `${/a\.?$/i.test(m[1] ?? "") ? "Dra." : "Dr."} ${n}`;
  }
  return undefined;
}

/** Resposta à pergunta "qual médico?": "doutor Carlos" → "Dr. Carlos"; "é o Paulo" → "Paulo". */
export function doctorText(text: string): string | undefined {
  const d = doctorOf(text);
  if (d) return d;
  return (
    cleanText(text)
      .replace(/^(?:o|a|com o|com a|com)\s+/i, "")
      .replace(/^./, (c) => c.toUpperCase()) || undefined
  );
}

/** Corta o endereço antes do dia, da hora ou de outro assunto. */
function placeOf(text: string): string | undefined {
  const m = text.match(PLACE);
  if (!m) return undefined;
  const p = (m[1] ?? "").replace(
    /[\s,]+(?:no dia|dia \d|amanh[ãa]|depois de amanh[ãa]|hoje|ontem|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo|[àa]s? (?:\d|uma|duas|tr[êe]s|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|quinze)|e (?:levar|preciso|tenho)|levar|com (?:o|a) (?:doutor|dr)).*$/i,
    "",
  );
  return cap(p.trim());
}

const timeOf = (text: string) => {
  const t = scanTimes(text, { strict: true, single: true })[0];
  return t ? `${pad(t.hour)}:${pad(t.minute)}` : undefined;
};

export function fillAppointment(
  text: string,
  now: Date,
  tags: Option[],
  questions: Option[],
): Filled {
  const out: Filled = {};
  const spec = parseSpecialty(text);
  const place = placeOf(text);
  const doctor = doctorOf(text);
  if (spec) out["specialty"] = spec;
  // "Marcar o dentista amanhã às nove": sem nome, a especialidade identifica a consulta.
  if (doctor) out["doctor"] = doctor;
  else if (spec) out["doctor"] = spec;
  else if (place && /^(cl[íi]nica|hospital|posto|upa|ubs|santa casa|unimed)/i.test(place))
    out["doctor"] = place;
  const date = parseDate(text, now, true);
  if (date) out["date"] = date;
  const time = timeOf(text);
  if (time) out["time"] = [time];
  if (place) out["place"] = place;
  const tg = parseMulti(text, tags);
  if (tg.length) out["tags"] = tg;
  if (/\b(pergunt|quero saber)/.test(normalize(text))) {
    const qs = parseMulti(text, questions);
    if (qs.length) out["questions"] = qs;
  }
  return out;
}

/** Valor em dinheiro falado: "cento e cinquenta reais", "de graça", "pelo SUS". */
export function parseSpokenMoney(text: string): number | undefined {
  const t = collapseFixes(digitize(text));
  if (/\b(de graca|gratis|gratuit[oa]|pelo sus|nada|convenio)\b/.test(t)) return 0;
  const m = t.match(/\b(\d+(?:\.\d+)?)(?: reais?| real)?(?: e (\d{1,2})(?: centavos)?)?/);
  return m ? Number(m[1]) + (m[2] ? Number(m[2]) / 100 : 0) : undefined;
}

/** Onde começa a parte do retorno na frase já normalizada; -1 se não tem ("foi um retorno" não conta). */
function returnCut(t: string): number {
  for (const m of t.matchAll(/\b(?:voltar|volto|retorno|retornar)\b/g)) {
    const before = t.slice(0, m.index);
    if (/\b(?:foi|era|fui)(?: (?:um|1|o|no|de|na|consulta de))* $/.test(before)) continue;
    if (/\b(?:dia|em|as|amanha|segunda|terca|quarta|quinta|sexta|sabado)\b/.test(t.slice(m.index)))
      return m.index;
  }
  return -1;
}

export function fillVisit(text: string, now: Date, returns: Option[]): Filled {
  const out: Filled = {};
  const t = digitize(text);
  const spec = parseSpecialty(text);
  const doctor = doctorOf(text);
  if (spec) out["specialty"] = spec;
  if (doctor) out["doctor"] = doctor;
  else if (spec) out["doctor"] = spec;
  // "...e retorno dia 20 de março às 10 horas": o dia e a hora depois de "retorno" são do retorno.
  const cut = returnCut(t);
  const tail = cut < 0 ? "" : t.slice(cut);
  const date = parsePastDate(cut < 0 ? text : t.slice(0, cut), now, true);
  if (date) out["date"] = date;
  if (/\b(nao fui|faltei|nao foi realizada|nao teve|desmarc|cancelaram|nao passei)/.test(t))
    out["done"] = false;
  else if (/\b(fui|passei|consultei|foi realizada|voltei|disse|falou|mandou|pediu)\b/.test(t))
    out["done"] = true;
  if (/\bprimeira (consulta|vez)\b/.test(t)) out["kind"] = "primeira";
  else if (/\b(foi|era|no) (um |1 |o )?retorno\b/.test(t)) out["kind"] = "retorno";
  const pay =
    t.match(/\b(?:paguei|custou|foi|valor(?: de)?|cobrou) (\d+(?:\.\d+)?)(?: reais)/) ??
    t.match(/\b(?:paguei|custou|cobrou) (\d+(?:\.\d+)?)\b/);
  if (pay) {
    out["price"] = Number(pay[1]);
    if (/\bpaguei\b/.test(t)) out["paid"] = true;
  }
  const back = t.match(/\b(?:voltar|volto|retorno|retornar)\b.*?\b(\d+ (?:dias|mes|meses|ano))\b/);
  if (back) {
    const r = parseChoice(back[1] ?? "", returns);
    if (r) out["ret"] = r;
  }
  if (tail) {
    const day = out["ret"] ? undefined : parseDate(tail, now, true);
    if (day) out["retDate"] = day;
    const time = timeOf(tail);
    if (time && (day || out["ret"])) out["retTime"] = [time];
  }
  const said = text.match(
    /\b(?:ele|ela|m[ée]dic[oa]|doutora?|dra?\.?|[A-ZÀ-Ú][a-zà-ú]+)?\s*\b(?:disse|falou|mandou|pediu|recomendou|orientou)(?: que| (?:pra|para)(?: mim| eu)?)?\s+(.+)$/i,
  );
  if (said?.[1])
    out["said"] = cap(
      said[1]
        .replace(
          /[\s,]+(?:e )?(?:eu )?(?:paguei|custou|para voltar|voltar (?:em|dia|n[ao])|(?:j[áa] )?(?:marquei|marcou|marcamos|marcar) (?:o |um )?retorno|(?:o )?retorno (?:em|dia|n[ao]|para|amanh|segunda|ter[çc]a|quarta|quinta|sexta)).*$/i,
          "",
        )
        .trim(),
    );
  return out;
}

// ---------- Como estou ----------

/** Força de 0 a 5, por número ou por palavra. */
export function parseStrength(text: string): number | undefined {
  const t = collapseFixes(digitize(text)).replace(/\bde 0 a 5\b/g, " ");
  const nums = t.match(/\b\d+\b/g);
  if (nums) return Number(nums.at(-1));
  if (/\bnao (?:e |esta |ta |estou com |to com )?(?:muit[oa]|tao|forte)\b/.test(t)) return 2;
  // "Muita dor" = o nível mais alto.
  if (/\b(insuportavel|fortissim|horrivel|terrivel|demais|muit[oa]|bastante|pior|maximo)/.test(t))
    return 5;
  if (/\bforte\b/.test(t)) return 4;
  if (/\b(medi[oa]|mais ou menos|moderad|razoavel)/.test(t)) return 3;
  if (/\b(pouquinho|levinh|bem pouco|bem leve|quase nada)/.test(t)) return 1;
  if (/\b(leve|fraca|fraco|pouco|pouca)\b/.test(t)) return 2;
  if (/\b(nada|nenhuma)\b/.test(t)) return 0;
  return undefined;
}

export function fillSymptoms(
  text: string,
  symptoms: Option[],
  regions: Option[],
  when: Option[],
): Filled {
  const out: Filled = {};
  // "Cansaço forte" não é "fraco": tira as palavras de força antes de procurar o sintoma.
  const s = parseMulti(
    text.replace(/\bfrac[oa]\b/gi, (m) => (/\bdor\b/i.test(text) ? " " : m)),
    symptoms,
  );
  if (s.length) out["sintomas"] = s;
  const t = digitize(text);
  const n =
    t.match(/\b(?:forca|nota|nivel|intensidade)(?: de| e)? (\d)\b/) ?? t.match(/\b(\d) de 5\b/);
  const f = n
    ? Number(n[1])
    : parseStrength(t.replace(/\d+/g, " ").replace(/\b(nada|nenhuma)\b/g, " "));
  if (f !== undefined && f <= 5) out["forca"] = f;
  const w = parseChoice(text, when);
  if (w) out["quando"] = w;
  const part = parseMulti(text.replace(/\bcabe[çc]a\b/gi, " "), regions);
  // O sintoma já diz o lugar ("dor nas costas"): só usa a parte quando ela acrescenta.
  const extra = part.filter((r) => !s.some((x) => normalize(x).includes(normalize(r).slice(0, 5))));
  if (extra.length) out["onde"] = extra;
  return out;
}

const VITALS: [string, RegExp, [number, number]][] = [
  ["glicemia", /\b(glicemia|glicose|acucar|diabetes?|destro|dextro)\b/, [20, 800]],
  ["batimentos", /\b(batimentos?|frequencia|pulso|bpm)\b/, [25, 260]],
  ["saturacao", /\b(saturacao|oxigenio|oxigenacao|oximetro)\b/, [40, 100]],
  ["temperatura", /\b(temperatura|febre|graus|termometro)\b/, [30, 45]],
  ["peso", /\b(peso|pesei|pesando|pesou|quilos?|kg|balanca)\b/, [2, 400]],
];
export const VITAL_RANGE = Object.fromEntries(VITALS.map(([k, , r]) => [k, r]));
const VITAL_WORDS =
  "pressao glicemia glicose batimento batimentos saturacao oxigenio temperatura".split(" ");

const W_DAY = "domingo|segunda|terca|quarta|quinta|sexta|sabado";
const W_MONTH =
  "janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro";
const W_PART = "manha|tarde|noite|madrugada";
const WHEN_AGO =
  /\b(?:ha|faz) (?:uns |umas |mais ou menos )?(?:\d{1,3} (?:minutos?|horas?|dias?|semanas?)|meia hora)(?: atras)?\b|\b\d{1,3} (?:minutos?|horas?|dias?|semanas?) atras\b/;
const WHEN_DAY = new RegExp(
  `\\b(?:hoje|anteontem|ontem|semana passada)\\b|\\b(?:n[ao] )?dia \\d{1,2}(?: d[eo] (?:${W_MONTH}|\\d{1,2}\\b))?(?: de \\d{4})?|\\b\\d{1,2} de (?:${W_MONTH})\\b|\\b(?:n[ao] )?(?:${W_DAY})(?: feira)?(?: passad[ao])?\\b`,
);
const WHEN_TIME = new RegExp(
  `\\b(?:as|a) \\d{1,2}(?: horas?)?(?: e (?:\\d{1,2}|meia))?(?: horas?)?(?: (?:da|de) (?:${W_PART}))?\\b|\\bao? meio dia\\b`,
);
const WHEN_PART = new RegExp(`\\b(?:(?:de|da|a|na|pela) )?(${W_PART})\\b`);

/**
 * Quando mediu: "ontem às oito da manhã", "há duas horas", "dia vinte à noite".
 * Devolve também a frase sem essa parte, para a hora não virar medição. Nunca no futuro.
 */
export function measuredAt(text: string, now: Date): { at?: string; rest: string } {
  let rest = digitize(text);
  const take = (re: RegExp) => {
    const m = rest.match(re)?.[0];
    if (m) rest = rest.replace(m, " ; ");
    return m;
  };
  const key = (d: Date) =>
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const ago = take(WHEN_AGO);
  const mins = ago?.match(/(\d+) (min|hora)/);
  if (ago && (mins || /meia hora/.test(ago))) {
    const n = mins ? Number(mins[1]) * (mins[2] === "hora" ? 60 : 1) : 30;
    return { at: key(new Date(now.getTime() - n * 60000)), rest };
  }
  const dayText = ago ?? take(WHEN_DAY);
  const timeText = take(WHEN_TIME);
  const part = take(WHEN_PART)?.match(new RegExp(W_PART))?.[0];
  if (!dayText && !timeText && !part) return { rest };
  const day = dayText ? parsePastDate(dayText, now, true) : undefined;
  const base = day ? new Date(`${day}T12:00`) : new Date(now);
  const t = timeText ? scanTimes(timeText, { single: true })[0] : undefined;
  let h = t?.hour ?? { manha: 8, tarde: 15, noite: 20, madrugada: 3 }[part ?? ""] ?? now.getHours();
  const m = t ? t.minute : part ? 0 : now.getMinutes();
  // "Ontem à noite, às dez" = 22h.
  if (t && h < 12 && (part === "noite" || part === "tarde")) h += 12;
  const at = new Date(base.getFullYear(), base.getMonth(), base.getDate(), h, m);
  // "Às dez da noite", dito de manhã, foi ontem.
  if (at > now && !day) at.setDate(at.getDate() - 1);
  return { at: key(at > now ? now : at), rest };
}

/** Uma ou várias medições na mesma frase: "pressão doze por oito e glicose cento e dez". */
export function fillVitals(text: string, now: Date = new Date()): Filled {
  const out: Filled = {};
  const when = measuredAt(text, now);
  if (when.at) out["quando"] = when.at;
  const t = correctWords(collapseFixes(when.rest), VITAL_WORDS);
  const p = parsePressure(t);
  if (p && (/\bpressao\b/.test(t) || / (por|x) |\//.test(t)))
    out["pressao"] = `${p[0]} por ${p[1]}`;
  const rest = t.replace(
    /\bpressao\b.*?\d+(?:\.\d+)?(?: e mei[oa])?\s*(?:por|x|\/)\s*\d+(?:\.\d+)?(?: e mei[oa])?/,
    " ; ",
  );
  const marks = VITALS.flatMap(([k, re, r]) => {
    const m = re.exec(rest);
    return m ? [{ k, at: m.index, r }] : [];
  }).sort((a, b) => a.at - b.at);
  marks.forEach((m, i) => {
    const seg = rest.slice(m.at, marks[i + 1]?.at);
    let v = parseMeasure(seg);
    // "38 graus de febre", "72 quilos": o número vem antes.
    if (v === undefined && marks.length === 1) v = parseMeasure(rest);
    if (v !== undefined && v >= m.r[0] && v <= m.r[1]) out[m.k] = v;
  });
  return out;
}

// ---------- Família ----------

const CONTACT_SKIP = set(
  `${COMMON} cadastrar cadastra cadastre adicionar adiciona colocar coloca incluir registrar anotar contato pessoa familia familiar telefone celular numero whatsapp zap chama nome filha filho neta neto esposa marido irma irmao sobrinha sobrinho nora genro vizinha vizinho amiga amigo mae pai mulher esposo cuidadora cuidador tia tio prima primo cunhada cunhado emergencia ddd ${"zero um dois tres quatro cinco seis sete oito nove"}`,
);
export function fillContact(text: string, relations: Option[]): Filled {
  const out: Filled = {};
  const r = parseChoice(text, relations);
  if (r) out["relation"] = r;
  const n = nameFrom(text, CONTACT_SKIP, set("de da dos"), 3);
  if (n) out["name"] = n;
  if (phoneDigits(text).length >= 8) {
    const p = parsePhone(text);
    if (p) out["phone"] = p;
  }
  return out;
}

// ---------- Exercício ----------

export function fillActivity(text: string, acts: Option[], now: Date): Filled {
  const out: Filled = {};
  const a = parseChoice(text, acts);
  if (a) out["act"] = a;
  const d = parseDate(text, now, true);
  if (d) out["day"] = d;
  const t = timeOf(text);
  if (t) out["time"] = [t];
  const p = text.match(
    /\b(?:n[ao]|em) ((?:pra[çc]a|parque|academia|igreja|clube|shopping|casa|rua|avenida)\b[^,.]*)/i,
  )?.[1];
  if (p)
    out["place"] = cap(
      p
        .replace(
          /\s+(?:amanh[ãa]|hoje|depois|[àa]s |de manh[ãa]|n[ao] (?:segunda|ter|qua|qui|sex|s[áa]b|dom)|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo|dia ).*$/i,
          "",
        )
        .trim(),
    );
  return out;
}

/** Duração em minutos: "meia hora", "uma hora e meia", "quarenta minutos". */
export function parseMinutes(text: string): number | undefined {
  const t = collapseFixes(digitize(text));
  const h = t.match(/\b(\d{1,2}) horas?(?: e (meia|\d{1,2}))?\b(?! da)/);
  if (h) return Number(h[1]) * 60 + (h[2] === "meia" ? 30 : Number(h[2] ?? 0));
  if (/\bmeia hora\b/.test(t)) return 30;
  const m = t.match(/\b(\d{1,3}) ?min/) ?? t.match(/^(\d{1,3})$/);
  return m ? Number(m[1]) : undefined;
}

export function fillDone(
  text: string,
  acts: Option[],
  intensities: Option[],
  feelings: Option[],
): Filled {
  const out: Filled = {};
  const t = normalize(text)
    .replace(/\b(caminhei|andei)\b/g, "caminhada")
    .replace(/\bpedalei\b/g, "bicicleta")
    .replace(/\b(malhei|musculacao)\b/g, "academia")
    .replace(/\bdancei\b/g, "danca")
    .replace(/\bnadei\b/g, "natacao")
    .replace(/\bcorri\b/g, "corrida");
  const a = parseChoice(t, acts);
  if (a) out["act"] = a;
  const m = parseMinutes(text);
  if (m) out["minutes"] = m;
  const i = parseChoice(text, intensities);
  if (i) out["intensity"] = i;
  const f = parseMulti(text, feelings);
  if (f.length) out["feel"] = f;
  return out;
}
