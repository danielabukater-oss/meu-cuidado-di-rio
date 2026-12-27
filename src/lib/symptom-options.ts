// "Como estou": listas de sintomas, partes do corpo e situações (tela e relatórios).
import { WELL } from "@/lib/symptom-report";

// Lista de sintomas (vários podem ser marcados no mesmo registro).
export const SYMPTOMS: { k: string; e: string; aliases?: string[] }[] = [
  { k: "Dor de estômago", e: "🫃", aliases: ["dor no estomago", "estomago", "azia", "queimacao"] },
  { k: "Dor de barriga", e: "🤢", aliases: ["dor na barriga", "barriga", "colica", "diarreia"] },
  { k: "Dor lombar", e: "🧍", aliases: ["dor na lombar", "lombar", "dor no fim das costas"] },
  { k: "Dor nas costas", e: "🔙", aliases: ["dor na costa", "costas", "costa"] },
  { k: "Dor de cabeça", e: "🤕", aliases: ["dor na cabeca", "cabeca", "enxaqueca"] },
  { k: "Dor no peito", e: "💔", aliases: ["peito", "aperto no peito"] },
  { k: "Dor no joelho", e: "🦵", aliases: ["joelho", "joelhos"] },
  { k: "Dor nas pernas", e: "🦿", aliases: ["dor na perna", "pernas", "perna", "caimbra"] },
  { k: "Tontura", e: "😵", aliases: ["tonto", "tonta", "zonzo", "zonza", "vertigem"] },
  { k: "Enjoo", e: "🤮", aliases: ["enjoado", "enjoada", "nausea", "vomito", "vomitei"] },
  { k: "Cansaço", e: "😴", aliases: ["cansado", "cansada", "fraqueza", "fraco", "fraca"] },
  {
    k: "Falta de ar",
    e: "😮‍💨",
    aliases: ["sem ar", "respirar mal", "falta ar", "nao consigo respirar", "sem folego"],
  },
  { k: "Febre", e: "🤒", aliases: ["febril", "quente"] },
  { k: "Tosse", e: "😷", aliases: ["tossindo"] },
  {
    k: "Dor de garganta",
    e: "😖",
    aliases: ["dor na garganta", "garganta", "garganta inflamada", "dor pra engolir"],
  },
  {
    k: "Coriza",
    e: "🤧",
    aliases: ["nariz escorrendo", "nariz correndo", "escorrendo o nariz", "nariz pingando"],
  },
  { k: "Dormi mal", e: "🌙", aliases: ["nao dormi", "insonia", "sono ruim"] },
  { k: WELL, e: "😊", aliases: ["bem", "tudo bem", "otimo", "otima", "nada"] },
];
export const SYM_NAMES = SYMPTOMS.map((s) => s.k);
/** Sintomas que podem ser grave: mostrar atalho para o SOS. */
export const ALERT = ["Dor no peito", "Falta de ar"];
export const REGIONS = [
  "Cabeça",
  "Peito",
  "Barriga",
  "Costas",
  "Braços",
  "Pernas",
  "Pés",
  "Corpo todo",
];
export const FACTORS = [
  "Fiquei nervoso",
  "Dormi mal",
  "Fiz esforço",
  "Comi diferente",
  "Esqueci remédio",
  "Calor ou frio",
];
