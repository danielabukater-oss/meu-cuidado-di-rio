// Lê a cópia que o Samsung Health gera ("Baixar dados pessoais"): uma pasta com um CSV por tipo.
// Tudo acontece no celular; só as medições escolhidas vão para o cadastro.
//
// Formato: a 1ª linha descreve o arquivo, a 2ª tem os nomes das colunas e cada linha termina com
// uma vírgula sobrando. As horas estão em UTC. O que vier fora do normal é descartado, nunca corrigido.

import type { HealthSample } from "@capgo/capacitor-health";
import { APP_ID, nights, planImport, thin, type FromPhone } from "@/lib/health-sync";
import { HEALTH_KINDS, type VitalKind, type VitalReading } from "@/lib/native-health";

const FONTE = "Samsung Health";
// Mesma origem da troca antiga pelo celular: assim o resumo de um dia não entra duas vezes.
const ORIGEM = "health_connect" as const;

const TYPES = [
  "blood_pressure",
  "blood_glucose",
  "weight",
  "body_temperature",
  "heart_rate",
  "oxygen_saturation",
  "sleep",
  "sleep_stage",
  "step_daily_trend",
  "pedometer_day_summary",
] as const;
type FileType = (typeof TYPES)[number];

/** "com.samsung.shealth.tracker.heart_rate.20261228221500.csv" → "heart_rate". */
export function fileType(name: string): FileType | null {
  const m = /^com\.samsung\.s?health\.(?:tracker\.)?([a-z_]+)(?:\.\d+)?(?: ?\(\d+\))?\.csv$/i.exec(
    name,
  );
  const t = m?.[1]?.toLowerCase();
  return TYPES.find((x) => x === t) ?? null;
}
/** Dia em que a cópia foi feita (ainda incompleto), tirado do nome do arquivo. */
const copyDay = (name: string) => {
  const m = /\.(20\d\d)(\d\d)(\d\d)\d*(?: ?\(\d+\))?\.csv$/i.exec(name);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
};

/** CSV com aspas, quebras de linha dentro das aspas e BOM no começo. */
export function csvRows(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n") {
      row.push(cell.replace(/\r$/, ""));
      out.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) out.push([...row, cell.replace(/\r$/, "")]);
  return out;
}

type Row = Record<string, string>;
/** Linhas pelo nome curto da coluna ("com.samsung.health.weight.start_time" → "start_time"). */
export function table(text: string): Row[] {
  const rows = csvRows(text);
  const isHead = (r?: string[]) =>
    !!r?.some((c) => /(^|\.)(start_time|day_time|datauuid)$/.test(c.trim()));
  const h = isHead(rows[0]) ? 0 : isHead(rows[1]) ? 1 : -1;
  if (h < 0) return [];
  const cols = rows[h]!.map((c) => c.trim().split(".").pop() ?? "");
  return rows.slice(h + 1).flatMap((r) => {
    if (r.length < 2) return [];
    const o: Row = {};
    cols.forEach((c, i) => {
      if (c && !o[c]) o[c] = (r[i] ?? "").trim();
    });
    return [o];
  });
}

const pad = (n: number) => String(n).padStart(2, "0");
const dayOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Hora em UTC ("2026-12-28 11:15:00.000") ou em milissegundos. */
export function instant(v: string | undefined): Date | null {
  if (!v) return null;
  const m = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d(?::\d\d)?)/.exec(v);
  const d = m ? new Date(`${m[1]}T${m[2]}Z`) : /^\d{12,13}$/.test(v) ? new Date(Number(v)) : null;
  return d && !Number.isNaN(+d) ? d : null;
}
/** `day_time` é uma data, sem fuso (nas cópias antigas, milissegundos da meia-noite em UTC). */
function calendarDay(v: string | undefined): string | null {
  if (!v) return null;
  if (/^\d{4}-\d\d-\d\d/.test(v)) return v.slice(0, 10);
  return /^\d{12,13}$/.test(v) ? new Date(Number(v)).toISOString().slice(0, 10) : null;
}
const midnight = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y ?? 2000, (m ?? 1) - 1, d ?? 1).toISOString();
};

const num = (v: string | undefined) => (v ? Number(v) : NaN);
const round = (n: number, d = 0) => Math.round(n * 10 ** d) / 10 ** d;
const between = (n: number, a: number, b: number) => n >= a && n <= b;

/** O Samsung guarda glicemia em mmol/L; o Cuidar+ usa mg/dL. Acima de 35 já é mg/dL. */
export const glucose = (v: number) => (v <= 35 ? Math.round(v * 18.0182) : Math.round(v));
const celsius = (v: number) => (v > 80 ? (v - 32) / 1.8 : v);

export type SamsungFile = { name: string; text: () => Promise<string> };
export type SamsungCopy = {
  list: FromPhone[];
  /** Último dia da cópia: os totais dele ainda podem crescer. */
  lastDay: string | null;
  /** Quantos arquivos conhecidos havia. */
  files: number;
};

/** Transforma os arquivos em medições do Cuidar+. */
export async function readSamsung(files: SamsungFile[], now = new Date()): Promise<SamsungCopy> {
  const got = new Map<FileType, Row[]>();
  let lastDay: string | null = null;
  let known = 0;
  for (const f of files) {
    const t = fileType(f.name);
    if (!t) continue;
    known++;
    const day = copyDay(f.name);
    if (day && (!lastDay || day > lastDay)) lastDay = day;
    got.set(t, [...(got.get(t) ?? []), ...table(await f.text())]);
  }
  const rows = (t: FileType) => got.get(t) ?? [];
  const okTime = (d: Date | null): d is Date =>
    !!d && +d <= +now + 60000 && d.getFullYear() >= 2010;

  const sample = (
    t: FileType,
    kind: VitalKind,
    value: (r: Row) => { valor: number; valor2?: number } | null,
  ): FromPhone[] =>
    rows(t).flatMap((r) => {
      const at = instant(r["start_time"]);
      const v = value(r);
      if (!okTime(at) || !v) return [];
      return [
        {
          tipo: kind,
          ...v,
          unidade: HEALTH_KINDS[kind].unit,
          medido_em: at.toISOString(),
          origem: ORIGEM,
          id_externo: `samsung:${r["datauuid"] || `${kind}:${at.getTime()}`}`,
          fonte: FONTE,
          ...(r["pkg_name"] === APP_ID ? { own: true } : {}),
        },
      ];
    });
  const daily = (kind: VitalKind, day: string, valor: number, detalhe?: string): FromPhone => ({
    tipo: kind,
    valor,
    unidade: HEALTH_KINDS[kind].unit,
    medido_em: midnight(day),
    origem: ORIGEM,
    id_externo: `dia:${kind}:${day}`,
    fonte: FONTE,
    ...(detalhe ? { detalhe } : {}),
  });

  const list: FromPhone[] = [
    ...sample("blood_pressure", "pressao", (r) => {
      const a = round(num(r["systolic"]));
      const b = round(num(r["diastolic"]));
      return between(a, 50, 300) && between(b, 20, 200) && a > b ? { valor: a, valor2: b } : null;
    }),
    ...sample("blood_glucose", "glicemia", (r) => {
      const v = glucose(num(r["glucose"]));
      return between(v, 20, 1000) ? { valor: v } : null;
    }),
    ...sample("weight", "peso", (r) => {
      const v = round(num(r["weight"]), 1);
      return between(v, 1, 400) ? { valor: v } : null;
    }),
    ...sample("body_temperature", "temperatura", (r) => {
      const v = round(celsius(num(r["temperature"])), 1);
      return between(v, 30, 45) ? { valor: v } : null;
    }),
    ...thin(
      sample("oxygen_saturation", "saturacao", (r) => {
        const v = round(num(r["spo2"] || r["oxygen_saturation"]));
        return between(v, 50, 100) ? { valor: v } : null;
      }),
    ),
  ];

  // Batimentos: um resumo por dia, como na troca pelo celular.
  const heart = new Map<string, { sum: number; n: number; min: number; max: number }>();
  for (const r of rows("heart_rate")) {
    const at = instant(r["start_time"]);
    const v = num(r["heart_rate"]);
    if (!okTime(at) || !between(v, 25, 250)) continue;
    const lo = num(r["min"]);
    const hi = num(r["max"]);
    const d = heart.get(dayOf(at)) ?? { sum: 0, n: 0, min: v, max: v };
    heart.set(dayOf(at), {
      sum: d.sum + v,
      n: d.n + 1,
      min: Math.min(d.min, v, between(lo, 25, 250) ? lo : v),
      max: Math.max(d.max, v, between(hi, 25, 250) ? hi : v),
    });
  }
  for (const [day, h] of heart)
    list.push(
      daily(
        "batimentos",
        day,
        Math.round(h.sum / h.n),
        `média do dia · mín. ${Math.round(h.min)} · máx. ${Math.round(h.max)}`,
      ),
    );

  // Passos: a linha -2 já junta relógio e celular. Somar as outras contaria em dobro.
  const steps = new Map<string, number>();
  const addSteps = (r: Row, v: number) => {
    const day = calendarDay(r["day_time"]);
    if (day && day <= dayOf(now) && between(v, 1, 200000))
      steps.set(day, Math.max(steps.get(day) ?? 0, Math.round(v)));
  };
  for (const r of rows("step_daily_trend"))
    if (r["source_type"] === "-2") addSteps(r, num(r["count"]));
  if (!steps.size) for (const r of rows("pedometer_day_summary")) addSteps(r, num(r["step_count"]));
  for (const [day, n] of steps) list.push(daily("passos", day, n));

  // Sono: desconta o tempo acordado quando a cópia traz as fases da noite.
  const stages = new Map<string, { startDate: string; endDate: string; stage: string }[]>();
  for (const r of rows("sleep_stage")) {
    const a = instant(r["start_time"]);
    const b = instant(r["end_time"]);
    const id = r["sleep_id"];
    if (!a || !b || !id || b <= a) continue;
    stages.set(id, [
      ...(stages.get(id) ?? []),
      {
        startDate: a.toISOString(),
        endDate: b.toISOString(),
        stage: r["stage"] === "40001" ? "awake" : "asleep",
      },
    ]);
  }
  const sleeps = rows("sleep").flatMap((r) => {
    const a = instant(r["start_time"]);
    const b = instant(r["end_time"]);
    if (!okTime(a) || !okTime(b) || b <= a || +b - +a > 20 * 3600000) return [];
    const st = stages.get(r["datauuid"] ?? "");
    return [
      {
        startDate: a.toISOString(),
        endDate: b.toISOString(),
        value: 0,
        sourceName: FONTE,
        ...(st ? { stages: st } : {}),
      } as unknown as HealthSample,
    ];
  });
  list.push(...nights(sleeps, ORIGEM));
  return { list, lastDay, files: known };
}

/** O que entra: sem repetir, e sem trocar um total do dia por outro de uma cópia incompleta. */
export function planSamsung(
  db: VitalReading[],
  copy: SamsungCopy,
  o: { since: Date; ignored?: ReadonlySet<string> },
): VitalReading[] {
  const had = new Map(db.filter((r) => r.id_externo).map((r) => [r.id_externo!, r]));
  const inside = copy.list.filter((r) => new Date(r.medido_em) >= o.since);
  const seen = new Set<string>();
  return planImport(db, inside, o.ignored).filter((r) => {
    // A mesma linha repetida na cópia entra uma vez só.
    if (seen.has(r.id_externo!)) return false;
    seen.add(r.id_externo!);
    const old = had.get(r.id_externo!);
    if (!old) return true;
    if (r.tipo === "passos") return r.valor > Number(old.valor);
    return !r.id_externo!.endsWith(copy.lastDay ?? "-");
  });
}
