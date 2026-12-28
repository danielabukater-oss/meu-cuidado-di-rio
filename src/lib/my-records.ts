// "Meus registros" (Perfil): o próprio usuário encontra e apaga o que anotou, um por um ou
// muitos de uma vez, com atalhos inteligentes (todos do período, só os repetidos).
// Funções puras: a tela só desenha e chama o banco.

import { dayKey } from "@/lib/med-schedule";
import { doctorKey } from "@/lib/appointments";

export type RecKind =
  | "sintomas"
  | "medicoes"
  | "doses"
  | "consultas"
  | "vacinas"
  | "exercicios"
  | "remedios"
  | "medicos"
  | "contatos";

export type RecConfig = {
  k: RecKind;
  label: string;
  table: string;
  /** Coluna da data (para o período). */
  col: string;
  /** A coluna guarda a hora local em texto ("AAAA-MM-DDTHH:MM"), não ISO. */
  localText?: boolean;
  /** Só o dia, sem hora ("AAAA-MM-DD"); se `col` estiver vazia, vale `col2`. Sem dia: aparece sempre. */
  dayOnly?: boolean;
  col2?: string;
  /** Cadastro (remédio, médico, contato): não tem dia, então o período não vale. */
  cadastro?: boolean;
};

export const REC_KINDS: RecConfig[] = [
  { k: "sintomas", label: "Como estou", table: "symptom_logs", col: "logged_at" },
  { k: "medicoes", label: "Medições", table: "vital_signs", col: "medido_em" },
  {
    k: "doses",
    label: "Remédios (tomei / não tomei)",
    table: "dose_logs",
    col: "scheduled_for",
    localText: true,
  },
  { k: "consultas", label: "Consultas", table: "appointments", col: "starts_at" },
  {
    k: "vacinas",
    label: "Vacinas",
    table: "vaccines",
    col: "taken_on",
    col2: "due_on",
    dayOnly: true,
  },
  { k: "exercicios", label: "Exercício e amigos", table: "activities", col: "starts_at" },
  {
    k: "remedios",
    label: "Remédios cadastrados",
    table: "medications",
    col: "name",
    cadastro: true,
  },
  { k: "medicos", label: "Médicos", table: "doctors", col: "name", cadastro: true },
  {
    k: "contatos",
    label: "Contatos de ajuda",
    table: "emergency_contacts",
    col: "name",
    cadastro: true,
  },
];
export const NOTE_KINDS = REC_KINDS.filter((x) => !x.cadastro);
export const CADASTRO_KINDS = REC_KINDS.filter((x) => x.cadastro);

/** "Tudo": sem limite de datas, com o que ainda vai acontecer. */
export const ALL_FROM = "1900-01-01";
export const ALL_TO = "2100-12-31";

export const recOf = (k: RecKind) => REC_KINDS.find((x) => x.k === k)!;

export type Rec = Record<string, unknown> & { id: string };

const VITAL: Record<string, string> = {
  pressao: "Pressão",
  glicemia: "Glicemia",
  batimentos: "Batimentos",
  saturacao: "Saturação",
  temperatura: "Temperatura",
  peso: "Peso",
  passos: "Passos",
  sono: "Sono",
};
const ACT: Record<string, string> = {
  caminhada: "Caminhada",
  ginastica: "Ginástica",
  hidroginastica: "Hidroginástica",
  danca: "Dança",
  cafe: "Café",
  jogo: "Jogo",
  missa: "Missa / Culto",
  passeio: "Passeio",
};
const DOSE: Record<string, string> = {
  taken: "tomou",
  skipped: "não tomou",
  snoozed: "adiou",
  missed: "não respondido",
};

const VAC: Record<string, string> = { tomou: "tomou", nao: "não tomou", marcada: "marcada" };

const str = (v: unknown) => (v == null ? "" : String(v));

/** Data/hora do registro como texto local "AAAA-MM-DDTHH:MM". */
export function whenOf(cfg: RecConfig, r: Rec): string {
  if (cfg.cadastro) return "";
  if (cfg.dayOnly) return str(r[cfg.col] ?? (cfg.col2 ? r[cfg.col2] : "")).slice(0, 10);
  const v = str(r[cfg.col]);
  if (cfg.localText) return v.slice(0, 16);
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v.slice(0, 16);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${dayKey(d)}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Texto curto de um registro ("Pressão 130/85 mmHg", "Losartana — tomou"). */
export function describe(k: RecKind, r: Rec, medName: (id: string) => string): string {
  switch (k) {
    case "sintomas": {
      const i = r["intensity"];
      const reg = str(r["body_region"]);
      // Banco guarda 0 a 10; a tela mostra 0 a 5.
      const n = typeof i === "number" ? Math.round(i / 2) : null;
      return `${str(r["symptom"])}${reg ? ` (${reg})` : ""}${n != null ? ` — ${n}/5` : ""}`;
    }
    case "medicoes":
      return `${VITAL[str(r["tipo"])] ?? str(r["tipo"])} ${str(r["valor"])}${
        r["valor2"] != null ? `/${str(r["valor2"])}` : ""
      } ${str(r["unidade"])}`.trim();
    case "doses":
      return `${medName(str(r["medication_id"]))} — ${DOSE[str(r["status"])] ?? str(r["status"])}`;
    case "consultas":
      return `Consulta: ${str(r["doctor"])}${r["specialty"] ? ` — ${str(r["specialty"])}` : ""}`;
    case "exercicios":
      return `${ACT[str(r["kind"])] ?? str(r["kind"])}${
        r["friend_name"] ? ` com ${str(r["friend_name"])}` : ""
      }`;
    case "vacinas":
      return `${str(r["name"])}${r["dose"] ? `, ${str(r["dose"]).toLowerCase()}` : ""} — ${
        VAC[str(r["status"])] ?? str(r["status"])
      }`;
    case "remedios":
      return [r["name"], r["dosage"]].map(str).filter(Boolean).join(" ");
    case "medicos":
      return [r["name"], r["specialty"]].map(str).filter(Boolean).join(" — ");
    case "contatos":
      return [r["name"], r["relation"]].map(str).filter(Boolean).join(" — ");
  }
}

/** Chave para achar repetidos: mesmo conteúdo, no mesmo minuto (ou dia, nas consultas). */
function dupKey(k: RecKind, cfg: RecConfig, r: Rec): string {
  const w = whenOf(cfg, r);
  switch (k) {
    case "sintomas":
      return [w, r["symptom"], r["body_region"], r["intensity"]].map(str).join("|");
    case "medicoes":
      return [w, r["tipo"], r["valor"], r["valor2"]].map(str).join("|");
    case "doses":
      return [r["medication_id"], r["scheduled_for"]].map(str).join("|");
    case "consultas":
      return [w.slice(0, 10), str(r["doctor"]).toLowerCase().replace(/\W/g, "")].join("|");
    case "exercicios":
      return [w, r["kind"]].map(str).join("|");
    case "vacinas":
      return [w, str(r["name"]).trim().toLowerCase(), r["dose"], r["status"]].map(str).join("|");
    case "remedios":
      return [str(r["name"]).trim().toLowerCase(), r["dosage"], JSON.stringify(r["times"] ?? [])]
        .map(str)
        .join("|");
    case "medicos":
      return doctorKey(str(r["name"]));
    case "contatos":
      return str(r["phone"]).replace(/\D/g, "").slice(-11) || r.id;
  }
}

/**
 * Repetidos: em cada grupo igual, fica o primeiro que foi anotado e os outros são marcados
 * para apagar.
 */
export function duplicateIds(k: RecKind, rows: Rec[]): string[] {
  const cfg = recOf(k);
  const seen = new Set<string>();
  const out: string[] = [];
  const sorted = rows
    .slice()
    .sort((a, b) => str(a["created_at"]).localeCompare(str(b["created_at"])));
  for (const r of sorted) {
    const key = dupKey(k, cfg, r);
    if (seen.has(key)) out.push(r.id);
    else seen.add(key);
  }
  return out;
}

/** Filtros do banco para o período (as duas pontas incluídas). */
export function periodFilters(cfg: RecConfig, from: string, to: string) {
  // Cadastro não tem dia; vacina usa um de dois dias (ou nenhum): o corte é feito por inPeriodRec.
  if (cfg.cadastro || cfg.dayOnly) return [];
  if (cfg.localText)
    return [
      { col: cfg.col, op: "gte" as const, val: `${from}T00:00` },
      { col: cfg.col, op: "lte" as const, val: `${to}T23:59` },
    ];
  // ISO em UTC: um dia de folga em cada ponta; o corte certo é feito por inPeriodRec.
  const d = (k: string, n: number) => {
    const x = new Date(`${k}T12:00`);
    x.setDate(x.getDate() + n);
    return dayKey(x);
  };
  return [
    { col: cfg.col, op: "gte" as const, val: `${d(from, -1)}T00:00` },
    { col: cfg.col, op: "lte" as const, val: `${d(to, 1)}T23:59:59` },
  ];
}

export function inPeriodRec(cfg: RecConfig, rows: Rec[], from: string, to: string): Rec[] {
  if (cfg.cadastro) return rows;
  return rows
    .filter((r) => {
      const d = whenOf(cfg, r).slice(0, 10);
      if (!d) return true;
      return d >= from && d <= to;
    })
    .sort((a, b) => whenOf(cfg, b).localeCompare(whenOf(cfg, a)));
}
