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
  "meio-dia": 12,
  meiodia: 12,
  "meia-noite": 0,
};

export function normalize(t: string): string {
  return t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[.,!?;]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function wordToNum(w: string): number | undefined {
  if (/^\d+$/.test(w)) return Number(w);
  return NUM[w];
}

/** Extrai horário: "8h", "8:30", "as 8 e meia", "oito da noite", "meio-dia". */
export function parseTime(text: string): { hour: number; minute: number } | undefined {
  const t = normalize(text);
  if (/\bmeio[- ]?dia\b/.test(t)) return { hour: 12, minute: /e meia/.test(t) ? 30 : 0 };
  if (/\bmeia[- ]?noite\b/.test(t)) return { hour: 0, minute: 0 };

  let m = t.match(/\b(\d{1,2})\s*(?:h|:|horas?)\s*(\d{2})?\b/);
  let hour: number | undefined;
  let minute = 0;
  if (m) {
    hour = Number(m[1]);
    minute = m[2] ? Number(m[2]) : 0;
  } else {
    m = t.match(/\b(?:as|a|para|pras?|de)\s+([a-z\d]+)(?:\s+e\s+([a-z\d]+))?/);
    if (m && m[1]) {
      hour = wordToNum(m[1]);
      if (m[2]) minute = m[2] === "meia" ? 30 : (wordToNum(m[2]) ?? 0);
    }
  }
  if (hour === undefined || hour > 23 || minute > 59) return undefined;
  if (/e meia\b/.test(t) && minute === 0) minute = 30;
  if (/\b(da tarde|da noite)\b/.test(t) && hour < 12) hour += 12;
  if (/\bda madrugada\b/.test(t) && hour === 12) hour = 0;
  return { hour, minute };
}

const EMERG_MAX = [
  "dor no peito",
  "falta de ar",
  "nao consigo respirar",
  "desmai",
  "sangr",
  "boca torta",
  "fala enrolada",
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
