// O que merece aviso no celular com o app fechado: consulta, vacina e remédio acabando.
// Funções puras, usadas pela função "avisos" do Supabase, que confere a cada 15 minutos.
// O texto aparece na tela bloqueada: quanto ele mostra é escolha de quem ligou o aviso naquele
// celular (`PushLevel`). Sem escolha, nunca leva nome de remédio, médico, vacina ou pessoa.
import { LOW_STOCK_DAYS, addDays, stockDaysLeft, type Medication } from "./med-schedule.ts";

export const PUSH_KINDS = ["consultas", "vacinas", "estoque"] as const;
export type PushKind = (typeof PUSH_KINDS)[number];

/** discreto: sem nome; pessoa: diz de quem é; completo: também médico, local, vacina e remédio. */
export const PUSH_LEVELS = ["discreto", "pessoa", "completo"] as const;
export type PushLevel = (typeof PUSH_LEVELS)[number];
export type PushLevels = Partial<Record<PushKind, PushLevel>>;
/** Só o que é conhecido; o resto cai no discreto. */
export function cleanLevels(v: unknown): PushLevels {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return Object.fromEntries(
    PUSH_KINDS.flatMap((k) => {
      const l = PUSH_LEVELS.find((x) => x === o[k]);
      return l ? [[k, l]] : [];
    }),
  );
}

export type Due = {
  /** Um aviso pode juntar várias coisas; cada uma só avisa uma vez por aparelho. */
  keys: string[];
  title: string;
  body: string;
  /** Tela que abre ao tocar, a partir da raiz do app. */
  url: string;
};
/** `who`: primeiro nome da pessoa. */
export type DueAppt = {
  id: string;
  starts_at: string;
  created_at: string;
  who?: string;
  doctor?: string | null;
  specialty?: string | null;
  place?: string | null;
};
export type DueVaccine = {
  id: string;
  due_on: string | null;
  due_time: string | null;
  who?: string;
  name?: string;
  dose?: string | null;
  place?: string | null;
};
export type DueMed = Medication & { who?: string };

/** Dia ("AAAA-MM-DD") e hora ("HH:MM") no fuso do celular. */
export function localParts(at: Date, tz: string): { day: string; time: string } {
  let f: Intl.DateTimeFormat;
  const o = {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  } as const;
  try {
    f = new Intl.DateTimeFormat("en-CA", { ...o, timeZone: tz });
  } catch {
    f = new Intl.DateTimeFormat("en-CA", { ...o, timeZone: "America/Sao_Paulo" });
  }
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value]));
  return { day: `${p["year"]}-${p["month"]}-${p["day"]}`, time: `${p["hour"]}:${p["minute"]}` };
}
const br = (t: string) => t.slice(0, 5).replace(":", "h");
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/** Faltam de 15 minutos a 2 horas. */
const near = (min: number) => min >= 15 && min <= 120;

const short = (t: string) => (t.length > 160 ? `${t.slice(0, 157).trimEnd()}…` : t);
/** "Ana: consulta amanhã" ou, sem o nome, "Consulta amanhã". */
const withWho = (who: string | undefined, t: string) =>
  who ? `${who}: ${t.charAt(0).toLowerCase()}${t.slice(1)}` : t;
/** "Dr. Carlos, pediatra. Clínica Sol." */
const sentence = (...parts: (string | null | undefined)[]) =>
  parts
    .map((x) => x?.trim().replace(/\.$/, ""))
    .filter(Boolean)
    .map((x) => `${x}.`)
    .join(" ");
const joined = (...parts: (string | null | undefined)[]) =>
  parts
    .map((x) => x?.trim())
    .filter(Boolean)
    .join(", ");
/** Mostrando o nome, um aviso por pessoa; sem o nome, um só para todos. */
function byWho<T extends { who?: string | undefined }>(list: T[], level: PushLevel): T[][] {
  if (level === "discreto") return list.length ? [list] : [];
  const m = new Map<string, T[]>();
  for (const x of list) m.set(x.who ?? "", [...(m.get(x.who ?? "") ?? []), x]);
  return [...m.values()];
}

function lowStock(meds: DueMed[], today: string) {
  const noon = new Date(`${today}T12:00:00`);
  return meds.flatMap((m) => {
    if (m.active === false || today < m.startDate || (m.endDate && today > m.endDate)) return [];
    const left = stockDaysLeft(m, noon);
    if (left === undefined || left > LOW_STOCK_DAYS) return [];
    // Tratamento que termina antes de o remédio acabar: não falta nada.
    if (m.endDate && addDays(today, left) > m.endDate) return [];
    return [
      { m, who: m.who, left, keys: left <= 1 ? [`e:${m.id}:5`, `e:${m.id}:1`] : [`e:${m.id}:5`] },
    ];
  });
}
/** Chaves dos que estão acabando. Repôs o estoque: a chave sai daqui, e o próximo fim avisa de novo. */
export const lowStockKeys = (meds: Medication[], today: string): string[] =>
  lowStock(meds, today).flatMap((x) => x.keys);

const SEE = "Toque para ver no Cuidar+.";
const lasts = (n: number) =>
  n <= 0 ? "não dá para um dia inteiro" : `dá para ${n} ${n === 1 ? "dia" : "dias"}`;

export function dueNow(i: {
  now: Date;
  tz: string;
  kinds: readonly string[];
  levels?: PushLevels;
  appts: DueAppt[];
  vaccines: DueVaccine[];
  meds: DueMed[];
}): Due[] {
  const { day, time } = localParts(i.now, i.tz);
  const tomorrow = addDays(day, 1);
  const eve = time >= "18:00" && time < "21:00";
  const morning = time >= "09:00" && time < "12:00";
  const level = (k: PushKind): PushLevel => i.levels?.[k] ?? "discreto";
  const out: Due[] = [];

  if (i.kinds.includes("consultas")) {
    const l = level("consultas");
    for (const a of i.appts) {
      const at = new Date(a.starts_at);
      const w = localParts(at, i.tz);
      const wait = (at.getTime() - i.now.getTime()) / 60000;
      const add = (tag: string, when: string) =>
        out.push({
          keys: [`c:${a.id}:${at.toISOString()}:${tag}`],
          title: withWho(l === "discreto" ? "" : a.who, `Consulta ${when} às ${br(w.time)}`),
          body:
            (l === "completo" && short(sentence(joined(a.doctor, a.specialty), a.place))) || SEE,
          url: "consultas",
        });
      if (near(wait) && at.getTime() - new Date(a.created_at).getTime() > 2 * 3600000)
        add("2h", "hoje");
      else if (eve && w.day === tomorrow) add("v", "amanhã");
    }
  }

  if (i.kinds.includes("vacinas")) {
    const l = level("vacinas");
    const add = (all: DueVaccine[], tag: string, title: string, body = SEE) => {
      for (const list of byWho(all, l)) {
        const time1 = list.length === 1 && l === "completo" ? list[0]?.due_time : null;
        const what = list.map((v) => joined(v.name, v.dose?.toLowerCase())).join("; ");
        const places = [...new Set(list.map((v) => v.place?.trim()).filter(Boolean))].join("; ");
        out.push({
          keys: list.map((v) => `v:${v.id}:${v.due_on}:${v.due_time ?? ""}:${tag}`),
          title: withWho(
            l === "discreto" ? "" : list[0]?.who,
            tag === "v" && time1 ? `${title} às ${br(time1)}` : title,
          ),
          body:
            l === "completo" && what
              ? short(sentence(what, tag === "r" ? "Tomou? Toque para responder" : places))
              : body,
          url: "vacinas",
        });
      }
    };
    const on = (d: string) => i.vaccines.filter((v) => v.due_on === d);
    if (eve) add(on(tomorrow), "v", "Vacina marcada para amanhã");
    const today = on(day);
    for (const v of today)
      if (v.due_time && near(mins(v.due_time) - mins(time)))
        add([v], "2h", `Vacina hoje às ${br(v.due_time)}`);
    if (time >= "08:00" && time < "11:00")
      add(
        today.filter((v) => !v.due_time),
        "d",
        "Vacina marcada para hoje",
      );
    if (morning)
      add(
        on(addDays(day, -1)),
        "r",
        "Vacina de ontem ficou sem resposta",
        "Tomou? Toque para responder.",
      );
  }

  if (i.kinds.includes("estoque") && morning) {
    const l = level("estoque");
    for (const list of byWho(lowStock(i.meds, day), l))
      out.push({
        keys: list.flatMap((x) => x.keys),
        title: withWho(
          l === "discreto" ? "" : list[0]?.who,
          list.length > 1 && l !== "discreto" ? "Remédios acabando" : "Remédio acabando",
        ),
        body:
          l === "completo"
            ? short(
                sentence(
                  list
                    .map((x) => `${`${x.m.name} ${x.m.dosage}`.trim()}: ${lasts(x.left)}`)
                    .join("; "),
                ),
              )
            : "Toque para ver qual é e quanto falta.",
        url: "remedios?v=lista",
      });
  }
  return out;
}

/** Exemplo do aviso, feito com a mesma regra do aviso de verdade (prévia na tela e aviso de teste). */
export function sampleDue(kind: PushKind, level: PushLevel, who: string): Due {
  const now = new Date(kind === "estoque" ? "2027-01-04T13:00:00Z" : "2027-01-04T21:00:00Z");
  const [due] = dueNow({
    now,
    tz: "America/Sao_Paulo",
    kinds: [kind],
    levels: { [kind]: level },
    appts: [
      {
        id: "x",
        starts_at: "2027-01-05T17:00:00Z",
        created_at: "2026-12-01T12:00:00Z",
        who,
        doctor: "Dr. Carlos Souza",
        specialty: "pediatra",
        place: "Clínica Sol",
      },
    ],
    vaccines: [
      {
        id: "x",
        due_on: "2027-01-05",
        due_time: "09:00",
        who,
        name: "Febre amarela",
        dose: "Reforço",
        place: "Posto Central",
      },
    ],
    meds: [
      {
        id: "x",
        who,
        name: "Losartana",
        dosage: "50 mg",
        pills: 1,
        times: ["08:00"],
        frequency: { type: "daily" },
        startDate: "2026-01-01",
        stock: 5,
      },
    ],
  });
  if (!due) throw new Error("exemplo sem aviso");
  return due;
}
