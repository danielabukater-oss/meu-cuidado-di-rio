// "Como estou": registros de sintomas, filtros e números dos gráficos (funções puras).
// Modelo: um registro = um entry_id; uma linha por par sintoma × região, com sua intensidade.
// Situações (factors), observação (note) e logged_at são iguais em todas as linhas do registro.

import { addDays, dayKey } from "@/lib/med-schedule";
import { dayTitle } from "@/lib/med-doses";
import { healthReport, type Chart, type Report, type VitalRep } from "@/lib/reports";

export const WELL = "Estou bem";
export const NOT_DIAGNOSIS =
  "Isto mostra só o que foi anotado junto. Não é diagnóstico. Converse com seu médico.";

export type SymRow = {
  id: string;
  symptom: string;
  intensity: number | null;
  body_region: string | null;
  factors: string[] | null;
  note?: string | null;
  logged_at: string;
  entry_id?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  accuracy_m?: number | null;
  /** Marca interna: intensidade já convertida para a escala da tela (0 a 5). */
  _scale5?: true;
};

export type Entry = {
  key: string;
  at: string;
  items: SymRow[];
  symptoms: string[];
  regions: string[];
  factors: string[];
  note: string;
  max: number | null;
  avg: number | null;
};

const uniq = (a: string[]) => [...new Set(a.filter(Boolean))];
const round1 = (n: number) => Math.round(n * 10) / 10;
const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

/**
 * Escala da tela de "Como estou": 0 = sem dor/incômodo, 5 = muito forte (mais curta para o
 * idoso). O banco continua em 0 a 10 (regra do banco e registros antigos): grava o dobro e
 * lê pela metade. Assim os registros antigos (1 a 10) aparecem certos na escala nova.
 */
export const INT_MIN = 0;
export const INT_MAX = 5;
/** Banco (0 a 10) ÷ tela (0 a 5). */
export const STORE_FACTOR = 2;

export function intensityLabel(n: number): string {
  if (n <= 0) return "sem dor";
  if (n <= 2) return "leve";
  if (n <= 3) return "moderada";
  return "forte";
}

export const clampInt = (n: number) => Math.min(INT_MAX, Math.max(INT_MIN, Math.round(n)));

/** Valor da tela (0 a 5) → valor do banco (0 a 10). */
export const toStored = (n: number) => clampInt(n) * STORE_FACTOR;
/** Valor do banco (0 a 10) → valor da tela (0 a 5). */
export const fromStored = (n: number) => clampInt(n / STORE_FACTOR);

/**
 * Converte o que veio do banco para a escala da tela (0 a 5). Pode ser chamada mais de uma
 * vez sem converter duas vezes.
 */
export function normalizeRows<T extends Pick<SymRow, "intensity" | "_scale5">>(rows: T[]): T[] {
  return rows.map((r) =>
    r._scale5
      ? r
      : {
          ...r,
          intensity: r.intensity == null ? null : fromStored(r.intensity),
          _scale5: true as const,
        },
  );
}

/** Junta as linhas do mesmo registro. Linhas antigas sem entry_id viram um cartão cada. */
export function groupEntries(rows: SymRow[]): Entry[] {
  const map = new Map<string, SymRow[]>();
  for (const r of rows) {
    const k = r.entry_id ?? r.id;
    map.set(k, [...(map.get(k) ?? []), r]);
  }
  return [...map.entries()]
    .map(([key, items]) => {
      const ints = items.map((i) => i.intensity).filter((x): x is number => x != null);
      const avg = mean(ints);
      return {
        key,
        items,
        at: items[0]?.logged_at ?? "",
        symptoms: uniq(items.map((i) => i.symptom)),
        regions: uniq(items.map((i) => i.body_region ?? "")),
        factors: uniq(items.flatMap((i) => i.factors ?? [])),
        note: items.find((i) => i.note)?.note ?? "",
        max: ints.length ? Math.max(...ints) : null,
        avg: avg == null ? null : round1(avg),
      };
    })
    .sort((a, b) => b.at.localeCompare(a.at));
}

export type DayGroup = {
  date: string;
  title: string;
  entries: Entry[];
  max: number | null;
};

/** Registros por dia, do mais recente para o mais antigo ("Hoje, 11/12"...). */
export function groupByDay(entries: Entry[], today: string): DayGroup[] {
  const map = new Map<string, Entry[]>();
  for (const e of entries) {
    const k = dayKey(new Date(e.at));
    map.set(k, [...(map.get(k) ?? []), e]);
  }
  return [...map.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, list]) => {
      const ints = list.map((e) => e.max).filter((x): x is number => x != null);
      return {
        date,
        title: dayTitle(date, today),
        entries: list,
        max: ints.length ? Math.max(...ints) : null,
      };
    });
}

export type SymPick = { symptom: string; region: string | null; intensity: number | null };

/** Pares sintoma × região (sem região = um par por sintoma). "Estou bem" não tem região. */
export function pairsOf(
  symptoms: string[],
  regions: string[],
): { symptom: string; region: string | null }[] {
  const out: { symptom: string; region: string | null }[] = [];
  for (const s of symptoms) {
    if (s === WELL || !regions.length) out.push({ symptom: s, region: null });
    else for (const r of regions) out.push({ symptom: s, region: r });
  }
  return out;
}
export const pairKey = (p: { symptom: string; region: string | null }) =>
  `${p.symptom}|${p.region ?? ""}`;

/** Linhas a gravar para um registro. Todas com o mesmo entry_id, situações, nota e horário. */
export function entryRows(
  entryId: string,
  picks: SymPick[],
  common: { factors: string[]; note: string; logged_at: string },
  newId: () => string,
  geo: Partial<Pick<SymRow, "latitude" | "longitude" | "accuracy_m">> = {},
): SymRow[] {
  return picks
    .map((p) => ({
      id: newId(),
      entry_id: entryId,
      symptom: p.symptom,
      region: undefined,
      body_region: p.region,
      // Tela 0 a 5 → banco 0 a 10.
      intensity: p.symptom === WELL ? null : p.intensity == null ? null : toStored(p.intensity),
      factors: common.factors,
      note: common.note.trim() || null,
      logged_at: common.logged_at,
      ...geo,
    }))
    .map(({ region: _r, ...r }) => r);
}

/** Editar: grava as linhas novas e apaga só as antigas daquele registro. */
export function editPlan(old: SymRow[], next: SymRow[]) {
  const keep = new Set(next.map((r) => r.id));
  return { upsert: next, remove: old.map((r) => r.id).filter((id) => !keep.has(id)) };
}

// ---------- Filtros ----------

export type IntRange = "all" | "1-2" | "3-3" | "4-5" | `min-${number}`;
export type SymFilters = {
  from: string; // YYYY-MM-DD
  to: string;
  symptoms: string[];
  regions: string[];
  factors: string[];
  intensity: IntRange;
};

export function inRange(v: number | null, r: IntRange): boolean {
  if (r === "all") return true;
  if (v == null) return false;
  if (r.startsWith("min-")) return v >= Number(r.slice(4));
  const [a, b] = r.split("-").map(Number);
  return v >= (a ?? INT_MIN) && v <= (b ?? INT_MAX);
}

/** Linhas que passam em todos os filtros (situações: o registro tem todas as escolhidas? não: pelo menos uma). */
export function filterRows(
  rows: SymRow[],
  f: Omit<SymFilters, "from" | "to"> & { from?: string | undefined; to?: string | undefined },
): SymRow[] {
  return rows.filter((r) => {
    const d = dayKey(new Date(r.logged_at));
    if (f.from && d < f.from) return false;
    if (f.to && d > f.to) return false;
    if (f.symptoms.length && !f.symptoms.includes(r.symptom)) return false;
    if (f.regions.length && !f.regions.includes(r.body_region ?? "")) return false;
    if (f.factors.length && !(r.factors ?? []).some((x) => f.factors.includes(x))) return false;
    if (!inRange(r.intensity, f.intensity)) return false;
    return true;
  });
}

// ---------- Agregações ----------

const realOnly = (rows: SymRow[]) => rows.filter((r) => r.symptom !== WELL);

export function dailyIntensity(rows: SymRow[], from: string, to: string) {
  const out: { date: string; label: string; avg: number; max: number }[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const ints = realOnly(rows)
      .filter((r) => r.intensity != null && dayKey(new Date(r.logged_at)) === d)
      .map((r) => r.intensity as number);
    out.push({
      date: d,
      label: `${d.slice(8, 10)}/${d.slice(5, 7)}`,
      avg: ints.length ? round1(mean(ints) ?? 0) : 0,
      max: ints.length ? Math.max(...ints) : 0,
    });
    if (out.length > 400) break;
  }
  return out;
}

export function countBy(rows: SymRow[], key: (r: SymRow) => string | null) {
  const m = new Map<string, { n: number; sum: number; k: number }>();
  for (const r of realOnly(rows)) {
    const k = key(r);
    if (!k) continue;
    const c = m.get(k) ?? { n: 0, sum: 0, k: 0 };
    c.n += 1;
    if (r.intensity != null) {
      c.sum += r.intensity;
      c.k += 1;
    }
    m.set(k, c);
  }
  return [...m.entries()]
    .map(([label, c]) => ({ label, n: c.n, avg: c.k ? round1(c.sum / c.k) : 0 }))
    .sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
}

export const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
export const DAY_PARTS = ["Madrugada", "Manhã", "Tarde", "Noite"];
export const dayPart = (h: number) => (h < 6 ? 0 : h < 12 ? 1 : h < 18 ? 2 : 3);

export function byWeekday(rows: SymRow[]) {
  const n = WEEKDAYS.map(() => 0);
  for (const r of realOnly(rows)) {
    const i = new Date(r.logged_at).getDay();
    n[i] = (n[i] ?? 0) + 1;
  }
  return WEEKDAYS.map((label, i) => ({ label, value: n[i] ?? 0 }));
}

export function byDayPart(rows: SymRow[]) {
  const n = DAY_PARTS.map(() => 0);
  for (const r of realOnly(rows)) {
    const i = dayPart(new Date(r.logged_at).getHours());
    n[i] = (n[i] ?? 0) + 1;
  }
  return DAY_PARTS.map((label, i) => ({ label, value: n[i] ?? 0 }));
}

/** Últimos 7 dias × últimos 30 dias (30 dias dividido por semana). */
export function compare7x30(rows: SymRow[], now: Date) {
  const today = dayKey(now);
  const pick = (days: number) => {
    const from = addDays(today, -(days - 1));
    const list = realOnly(rows).filter((r) => {
      const d = dayKey(new Date(r.logged_at));
      return d >= from && d <= today;
    });
    const ints = list.map((r) => r.intensity).filter((x): x is number => x != null);
    return { n: list.length, avg: ints.length ? round1(mean(ints) ?? 0) : 0 };
  };
  const w = pick(7);
  const m = pick(30);
  return { last7: w, last30PerWeek: { n: round1((m.n / 30) * 7), avg: m.avg } };
}

/** Para cada situação: em quantos registros apareceu e a intensidade média com e sem ela. */
export function situations(entries: Entry[]) {
  const real = entries.filter((e) => e.symptoms.some((s) => s !== WELL));
  const all = uniq(real.flatMap((e) => e.factors));
  return all
    .map((f) => {
      const withF = real.filter((e) => e.factors.includes(f));
      const without = real.filter((e) => !e.factors.includes(f));
      const avgOf = (l: Entry[]) => {
        const v = mean(l.map((e) => e.avg).filter((x): x is number => x != null));
        return v == null ? null : round1(v);
      };
      return { factor: f, n: withF.length, avgWith: avgOf(withF), avgWithout: avgOf(without) };
    })
    .sort((a, b) => b.n - a.n);
}

const br = (n: number | null) => (n == null ? "—" : String(n).replace(".", ","));
const brDay = (k: string) => k.split("-").reverse().join("/");

/** Relatório da parte "Como estou" com os filtros: resumo, gráficos e exportações. */
/** Filtros que a pessoa ligou em "Filtrar por" (o relatório mostra só o que tem a ver). */
export type SymFocus = "sintoma" | "regiao" | "intensidade" | "situacao" | "medicao";

/** Medições do período; `kinds` vazio = todas (pressão, glicemia, peso...). */
export const vitalsIn = <T extends VitalRep>(vitals: T[], f: SymFilters, kinds: string[]): T[] =>
  vitals.filter((v) => {
    const d = dayKey(new Date(v.medido_em));
    return d >= f.from && d <= f.to && (!kinds.length || kinds.includes(v.tipo));
  });

export function symptomReport(
  rows: SymRow[],
  vitals: VitalRep[],
  f: SymFilters,
  now = new Date(),
  focus: SymFocus[] = [],
  /** Quais medições (vazio = todas). */
  kinds: string[] = [],
): Report {
  // Só "Medições" ligado: o relatório fica só nelas. Só filtros de sintoma: fica sem medições.
  const symOn = !focus.length || focus.some((x) => x !== "medicao");
  const vitOn = !focus.length || focus.includes("medicao");
  const all = normalizeRows(rows);
  const filtered = symOn ? filterRows(all, f) : [];
  const rest = filterRows(all, { ...f, from: undefined, to: undefined });
  const end = new Date(`${f.to}T23:59:59`);
  const days =
    Math.round(
      (new Date(`${f.to}T12:00`).getTime() - new Date(`${f.from}T12:00`).getTime()) / 86400000,
    ) + 1;
  const vit = vitOn ? vitalsIn(vitals, f, kinds) : [];
  const base = healthReport(filtered, vit, Math.max(1, days), end);
  if (!symOn) {
    const only = <T extends { name?: string; heading?: string }>(xs: T[]) =>
      xs.filter((x) => (x.name ?? x.heading) === "Medições");
    const at = (base.months ?? []).findIndex(
      (b) => b.kind === "heading" && b.text === "Medições por mês",
    );
    return {
      ...base,
      title: "Relatório de medições",
      period: `${brDay(f.from)} a ${brDay(f.to)}`,
      // A primeira frase é a dos sintomas.
      summary: vit.length ? base.summary.slice(1) : ["Nenhuma medição anotada no período."],
      charts: base.charts.slice(2).map((c) => ({
        ...c,
        screenOnly: false,
        pdfOnly: true,
        items: c.items.filter((i) => i.value > 0),
      })),
      months: at >= 0 ? (base.months ?? []).slice(at + 1) : [],
      sheets: only(base.sheets),
      tables: only(base.tables),
    };
  }
  const entries = groupEntries(filtered);
  const daily = dailyIntensity(filtered, f.from, f.to);
  const regions = countBy(filtered, (r) => r.body_region);
  const cmp = compare7x30(rest, now);
  const sit = situations(entries);
  const freq = countBy(filtered, (r) => r.symptom);
  const charts: Chart[] = [
    ...(base.charts[0] ? [{ ...base.charts[0], title: "Quantidade de ocorrências" }] : []),
    {
      title: "Intensidade média por dia",
      time: true,
      screenOnly: true,
      items: daily.map((d) => ({ label: d.label, value: d.avg })),
    },
    {
      title: "Intensidade máxima por dia",
      time: true,
      screenOnly: true,
      items: daily.map((d) => ({ label: d.label, value: d.max })),
    },
    {
      title: "Frequência de cada sintoma",
      items: freq.map((x) => ({ label: x.label, value: x.n })),
    },
    { title: "Regiões mais afetadas", items: regions.map((x) => ({ label: x.label, value: x.n })) },
    { title: "Por dia da semana", time: true, items: byWeekday(filtered) },
    { title: "Por período do dia", time: true, items: byDayPart(filtered) },
    {
      title: "Ocorrências por semana: 7 dias × 30 dias",
      time: true,
      items: [
        { label: "Últimos 7 dias", value: cmp.last7.n },
        { label: "30 dias (por semana)", value: cmp.last30PerWeek.n },
      ],
    },
    {
      title: "Situações que apareceram junto (registros)",
      items: sit.map((s) => ({ label: s.factor, value: s.n })),
    },
    ...base.charts.slice(2).map((c) => ({ ...c, pdfOnly: true })),
  ];
  // Só os gráficos de cada filtro ligado (+ os gerais: quantidade, dia da semana, período).
  const ONLY: Record<string, SymFocus> = {
    "Intensidade média por dia": "intensidade",
    "Intensidade máxima por dia": "intensidade",
    "Frequência de cada sintoma": "sintoma",
    "Regiões mais afetadas": "regiao",
    "Situações que apareceram junto (registros)": "situacao",
  };
  const shown = focus.length
    ? charts.filter((c) => {
        const k = ONLY[c.title];
        return k ? focus.includes(k) : true;
      })
    : charts;
  const summary = [
    ...base.summary,
    `Últimos 7 dias: ${cmp.last7.n} ocorrência(s), intensidade média ${br(cmp.last7.avg)}. Últimos 30 dias: ${br(cmp.last30PerWeek.n)} por semana, intensidade média ${br(cmp.last30PerWeek.avg)}.`,
    ...sit
      .slice(0, 5)
      .map(
        (s) =>
          `${s.factor}: em ${s.n} registro(s); intensidade média ${br(s.avgWith)} com ela, ${br(s.avgWithout)} sem ela.`,
      ),
    ...(sit.length ? [NOT_DIAGNOSIS] : []),
  ];
  const sheets = base.sheets.map((s) =>
    s.name === "Sintomas"
      ? {
          name: s.name,
          rows: [
            ["Dia", "Hora", "Sintoma", "Região", "Intensidade (0-5)", "Situações", "Observação"],
            ...filtered
              .slice()
              .sort((a, b) => b.logged_at.localeCompare(a.logged_at))
              .map((r) => {
                const d = new Date(r.logged_at);
                const p = (n: number) => String(n).padStart(2, "0");
                return [
                  brDay(dayKey(d)),
                  `${p(d.getHours())}:${p(d.getMinutes())}`,
                  r.symptom,
                  r.body_region ?? "",
                  r.intensity ?? "",
                  (r.factors ?? []).join(", "),
                  r.note ?? "",
                ];
              }),
          ],
        }
      : s,
  );
  sheets.push({
    name: "Situações",
    rows: [
      ["Situação", "Registros", "Intensidade média com", "Intensidade média sem"],
      ...sit.map((s) => [s.factor, s.n, s.avgWith ?? "", s.avgWithout ?? ""]),
      [],
      [NOT_DIAGNOSIS],
    ],
  });
  return {
    ...base,
    period: `${brDay(f.from)} a ${brDay(f.to)}`,
    summary:
      focus.length && !focus.includes("situacao")
        ? summary.filter((t) => !sit.some((x) => t.startsWith(`${x.factor}:`)))
        : summary,
    charts: shown,
    sheets:
      focus.length && !focus.includes("situacao")
        ? sheets.filter((x) => x.name !== "Situações")
        : sheets,
  };
}
