// Interpreta frases simples faladas pelo idoso (pt-BR), sem IA paga.
// Sempre mostrar o resultado com "Está certo? SIM / NÃO" antes de salvar.

export type VoiceIntent =
  | { kind: "alarm"; hour: number; minute: number; label?: string }
  | { kind: "took_medicine" }
  | { kind: "activity"; activity: string; dayOffset: number; hour: number; minute: number }
  | { kind: "symptom"; symptom: string; intensity?: number }
  | { kind: "emergency"; level: "maxima" | "alta" | "media"; text: string }
  | { kind: "unknown"; text: string };

const NUM: Record<string, number> = {
  zero: 0,
  uma: 1,
  um: 1,
  duas: 2,
  dois: 2,
  tres: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
  sete: 7,
  oito: 8,
  nove: 9,
  dez: 10,
  onze: 11,
  doze: 12,
  treze: 13,
  catorze: 14,
  quatorze: 14,
  quinze: 15,
  dezesseis: 16,
  dezessete: 17,
  dezoito: 18,
  dezenove: 19,
  vinte: 20,
  trinta: 30,
  quarenta: 40,
  cinquenta: 50,
  sessenta: 60,
  setenta: 70,
  oitenta: 80,
  noventa: 90,
  cem: 100,
  cento: 100,
  duzentos: 200,
  duzentas: 200,
  trezentos: 300,
  trezentas: 300,
  quatrocentos: 400,
  quatrocentas: 400,
  quinhentos: 500,
  quinhentas: 500,
  seiscentos: 600,
  setecentos: 700,
  oitocentos: 800,
  novecentos: 900,
};

export function normalize(t: string): string {
  return t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[ºª]/g, "")
    .replace(/[.,!?;…"“”]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function wordToNum(w: string): number | undefined {
  if (/^\d+$/.test(w)) return Number(w);
  return NUM[w];
}

/**
 * Números por extenso viram algarismos: "cento e vinte por oitenta" → "120 por 80",
 * "trinta e sete vírgula cinco" → "37.5". O resto da frase fica igual (sem acento).
 */
export function digitize(text: string): string {
  const w = normalize(text.replace(/(\d)[.,](\d)/g, "$1¤$2")).split(" ");
  const out: string[] = [];
  for (let i = 0; i < w.length; i++) {
    let n = NUM[w[i] ?? ""];
    if (n === undefined) {
      out.push(w[i] ?? "");
      continue;
    }
    // Junta só do maior para o menor: 100 e 20 e 5. "Oito e vinte" continua separado.
    let room = n >= 100 ? 100 : n >= 20 && n % 10 === 0 ? 10 : 0;
    for (;;) {
      const e = w[i + 1] === "e" ? 1 : 0;
      const m = NUM[w[i + 1 + e] ?? ""];
      if (m === undefined || m === 0 || m >= room || (!e && room !== 100)) break;
      n += m;
      i += 1 + e;
      room = m >= 20 && m % 10 === 0 ? 10 : 0;
    }
    if (w[i + 1] === "mil") {
      n *= 1000;
      i++;
    }
    out.push(String(n));
  }
  return out
    .join(" ")
    .replace(/(\d) (?:virgula|ponto) (\d)/g, "$1¤$2")
    .replace(/¤/g, ".");
}

const DAY_WORD =
  "hoje|ontem|anteontem|depois de amanha|amanha|domingo|segunda|terca|quarta|quinta|sexta|sabado";
/** Quem se corrige no meio da frase: "nove, não, dez" → "dez". */
const FIX = "(?:nao nao|nao|quer dizer|alias|digo|ou melhor|melhor|errei|me enganei|desculpa)";
export function collapseFixes(t: string): string {
  return t
    .replace(
      new RegExp(
        `\\b\\d+(?:[.:h]\\d+)?(?: (?!e\\b)[a-z]+){0,3}? ${FIX}(?: (?:e|as|eh|foi|sao))? (?=\\d)`,
        "g",
      ),
      "",
    )
    .replace(
      new RegExp(
        `\\b(?:${DAY_WORD})(?:-feira| feira)? ${FIX}(?: (?:e|na|no|eh))? (?=${DAY_WORD}|dia)`,
        "g",
      ),
      "",
    )
    .replace(
      new RegExp(
        `\\b(?:de |a |da )?(?:manha|tarde|noite) ${FIX} (?=(?:de |a |da )?(?:manha|tarde|noite))`,
        "g",
      ),
      "",
    );
}

export type Time = { hour: number; minute: number };

const PERIODS = ["manha", "tarde", "noite", "madrugada"];
/** Depois do número, isto quer dizer que ele NÃO é uma hora. */
const NOT_HOUR =
  /^(mg|ml|mcg|g|ui|miligramas?|mililitros?|microgramas?|gramas?|gotas?|comprimidos?|capsulas?|pilulas?|caixas?|dias?|semanas?|mes|meses|anos?|vezes|vez|minutos?|reais|por|x|kg|quilos?|graus|de)$/;

/**
 * Acha os horários da frase, na ordem.
 * `strict`: só aceita número com cara de hora ("às 8", "8h", "8 da manhã").
 * `single`: "oito e vinte" é 8h20 (e não 8h e 20h).
 * `parts`: "de manhã", "no almoço", "antes de dormir" viram um horário (remédios).
 */
export function scanTimes(
  text: string,
  o: { strict?: boolean; single?: boolean; parts?: boolean } = {},
): Time[] {
  const t = collapseFixes(digitize(text))
    .replace(/\bmeio[- ]?dia\b/g, "12 h")
    .replace(/\bmeia[- ]?noite\b/g, "0 h")
    .replace(/(\d)\s*(?:hrs?|hs|h)(?=\d|\b)/g, "$1 h ")
    .replace(/(\d):(\d)/g, "$1 : $2")
    .replace(/\s+/g, " ")
    .trim();
  const w = t.split(" ");
  const isNum = (x?: string) => x !== undefined && /^\d{1,2}$/.test(x);
  const out: Time[] = [];
  for (let i = 0; i < w.length; i++) {
    const cur = w[i] ?? "";
    if (!isNum(cur)) {
      if (!o.parts) continue;
      const prev = w[i - 1] ?? "";
      const at = (hour: number) => out.push({ hour, minute: 0 });
      if (cur === "cafe" && w[i + 2] === "manha") {
        at(8);
        i += 2;
      } else if (cur === "manha") at(8);
      else if (/^almoc/.test(cur)) at(12);
      else if (cur === "tarde") at(15);
      else if (/^jant/.test(cur)) at(19);
      else if (cur === "noite") at(20);
      else if (/^(dormir|deitar)$/.test(cur) && !/^(para|pra)$/.test(prev)) at(22);
      else if (/^(acordar|levantar|jejum)$/.test(cur)) at(7);
      continue;
    }
    let hour = Number(cur);
    let minute = 0;
    let j = i + 1;
    let sure = /^(as|das|pras|aas)$/.test(w[i - 1] ?? "") || (w[i - 1] === "a" && hour === 1);
    // "quinze para as oito"
    const k = w[j] === "minutos" ? j + 1 : j;
    if (w[k] === "para" && [5, 10, 15, 20, 25].includes(hour)) {
      const h = /^(as|a|o)$/.test(w[k + 1] ?? "") ? k + 2 : k + 1;
      if (isNum(w[h]) && h === k + 2) {
        minute = 60 - hour;
        hour = (Number(w[h]) + 23) % 24;
        j = h + 1;
        sure = true;
      }
    }
    let unit = false;
    if (!minute && /^(h|horas?|:)$/.test(w[j] ?? "")) {
      unit = true;
      sure = true;
      j++;
    } else if (!minute && NOT_HOUR.test(w[j] ?? "") && !PERIODS.includes(w[j + 1] ?? "")) continue;
    else if (minute && /^(h|horas?)$/.test(w[j] ?? "")) j++;
    if (!minute) {
      const y = w[j + 1] ?? "";
      if (
        unit &&
        isNum(w[j]) &&
        (w[j] ?? "").length === 2 &&
        Number(w[j]) < 60 &&
        w[j + 1] !== "h"
      ) {
        minute = Number(w[j]);
        j++;
      } else if (w[j] === "e" && y === "meia") {
        minute = 30;
        j += 2;
      } else if (w[j] === "e" && isNum(y) && Number(y) > 0 && Number(y) < 60) {
        const n = Number(y);
        const after = w[j + 2] ?? "";
        const isMin =
          !/^(h|horas?|:)$/.test(after) &&
          (o.single ||
            after === "minutos" ||
            n > 23 ||
            [5, 10, 15].includes(n) ||
            (n === 20 && PERIODS.includes(w[j + 3] ?? "")));
        if (isMin) {
          minute = n;
          j += after === "minutos" ? 3 : 2;
        }
      }
    }
    let period: string | undefined;
    if (PERIODS.includes(w[j] ?? "")) period = w[j++];
    else if (/^(da|de|do|a|na|pela)$/.test(w[j] ?? "") && PERIODS.includes(w[j + 1] ?? "")) {
      period = w[j + 1];
      j += 2;
    }
    if (hour === 24) hour = 0;
    if (hour > 23 || (o.strict && !sure && !period)) continue;
    if (period === "tarde" && hour < 12) hour += 12;
    else if (period === "noite") {
      if (hour === 12) hour = 0;
      else if (hour >= 5 && hour < 12) hour += 12;
    } else if (period === "madrugada" && hour === 12) hour = 0;
    // "Às duas" sem dizer o turno: de dia. "02h" escrito com zero fica como está.
    else if (!period && hour >= 1 && hour <= 5 && cur.length === 1) hour += 12;
    if (!out.some((x) => x.hour === hour && x.minute === minute)) out.push({ hour, minute });
    i = j - 1;
  }
  return out;
}

/** Extrai o horário de uma frase: "às 8 e meia", "oito da noite", "meio-dia". */
export function parseTime(text: string): Time | undefined {
  return scanTimes(text, { strict: true, single: true })[0];
}

const EMERG_MAX = [
  "dor no peito",
  "falta de ar",
  "nao consigo respirar",
  "desmai",
  "sangr",
  "boca torta",
  "fala enrolada",
  "sem ar",
  "sem folego",
  "nao respira",
  "engasg",
  "nao sinto o braco",
  "nao sinto a perna",
  "infarto",
  "derrame",
  "avc",
];
const EMERG_ALTA = [
  "cai",
  "caiu",
  "queda",
  "estou perdid",
  "to perdid",
  "muita dor",
  "machuquei",
  "socorro",
];
const EMERG_MEDIA = [
  "mal estar",
  "passando mal",
  "preciso de ajuda",
  "tontura",
  "tonto",
  "tonta",
  "ajuda",
];

/** Classifica uma emergência falada. Sempre retorna um nível (na dúvida, "media"). */
export function classifyEmergency(text: string): "maxima" | "alta" | "media" {
  const t = normalize(text);
  if (EMERG_MAX.some((k) => t.includes(k))) return "maxima";
  if (EMERG_ALTA.some((k) => new RegExp(`\\b${k}`).test(t))) return "alta";
  return "media";
}

const ACTIVITIES = [
  "caminhada",
  "ginastica",
  "hidroginastica",
  "danca",
  "cafe",
  "jogo",
  "bingo",
  "missa",
  "culto",
  "passeio",
  "alongamento",
  "yoga",
];
const SYMPTOMS = [
  "dor de cabeca",
  "dor nas costas",
  "dor na lombar",
  "dor lombar",
  "dor de estomago",
  "dor no estomago",
  "dor de barriga",
  "dor na barriga",
  "dor no peito",
  "dor no joelho",
  "dor nas pernas",
  "dor de garganta",
  "dor na garganta",
  "coriza",
  "nariz escorrendo",
  "tontura",
  "enjoo",
  "cansaco",
  "febre",
  "tosse",
  "falta de ar",
  "falta de apetite",
  "insonia",
  "dor",
];

export function parseVoice(text: string, opts: { emergencyMode?: boolean } = {}): VoiceIntent {
  const t = normalize(text);
  if (!t) return { kind: "unknown", text };
  if (opts.emergencyMode) return { kind: "emergency", level: classifyEmergency(t), text };

  if (/\b(tomei|ja tomei)\b/.test(t)) return { kind: "took_medicine" };

  const activity = ACTIVITIES.find((a) => t.includes(a));
  const time = parseTime(t);
  if (activity && time) {
    const dayOffset = /\bdepois de amanha\b/.test(t) ? 2 : /\bamanha\b/.test(t) ? 1 : 0;
    return { kind: "activity", activity, dayOffset, ...time };
  }

  if (/\b(alarme|lembrete|despertador|me lembr|me avis)/.test(t) && time) {
    const label = /\bremedio\b/.test(t) ? "Remédio" : undefined;
    return label ? { kind: "alarm", ...time, label } : { kind: "alarm", ...time };
  }

  const symptom = SYMPTOMS.find((s) => t.includes(s));
  if (symptom) {
    const n = t.match(/\b(\d{1,2})\b/);
    let intensity = n ? Math.min(10, Math.max(1, Number(n[1]))) : undefined;
    if (intensity === undefined) {
      if (/\b(muito forte|insuportavel|demais)\b/.test(t)) intensity = 9;
      else if (/\bforte\b/.test(t)) intensity = 7;
      else if (/\b(fraca|leve|pouca|pouquinho)\b/.test(t)) intensity = 3;
    }
    return intensity === undefined
      ? { kind: "symptom", symptom }
      : { kind: "symptom", symptom, intensity };
  }

  return { kind: "unknown", text };
}

/** Frase simples para confirmar com o idoso ("Está certo?"). */
export function describeIntent(i: VoiceIntent): string {
  const hhmm = (h: number, m: number) => `${h}h${m ? String(m).padStart(2, "0") : ""}`;
  switch (i.kind) {
    case "alarm":
      return `Colocar alarme${i.label ? ` de ${i.label.toLowerCase()}` : ""} às ${hhmm(i.hour, i.minute)}`;
    case "took_medicine":
      return "Marcar que você tomou o remédio";
    case "activity": {
      const dia = i.dayOffset === 0 ? "hoje" : i.dayOffset === 1 ? "amanhã" : "depois de amanhã";
      return `Marcar ${i.activity} ${dia} às ${hhmm(i.hour, i.minute)}`;
    }
    case "symptom":
      return `Anotar: ${i.symptom}${i.intensity ? `, intensidade ${i.intensity} de 10` : ""}`;
    case "emergency":
      return i.level === "maxima"
        ? "EMERGÊNCIA GRAVE — avisar todos e ligar 192"
        : i.level === "alta"
          ? "Emergência — avisar toda a família"
          : "Pedir ajuda ao primeiro contato";
    default:
      return "Não entendi. Tente de novo ou use os botões.";
  }
}

// Mantido para compatibilidade com quem importava a lista de emergência média.
export const EMERGENCY_MEDIUM_WORDS = EMERG_MEDIA;
