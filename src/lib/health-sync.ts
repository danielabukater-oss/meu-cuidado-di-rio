// Regras da troca com a saúde do celular, nos dois sentidos. Sem React e sem Capacitor:
// o celular e o banco entram como parâmetros, para testar tudo (src/test/health-sync.test.ts).
//
// O que nunca pode acontecer: duplicar, apagar ou trocar um registro antigo, e devolver ao celular
// o que veio dele. Valores diferentes no mesmo horário são os dois guardados.

import type { HealthPlugin, HealthSample, Workout } from "@capgo/capacitor-health";
import { HEALTH_KINDS, KINDS, type VitalKind, type VitalReading } from "@/lib/native-health";

/** Nome do app no celular: serve para reconhecer o que o próprio Cuidar+ gravou. */
export const APP_ID = "br.com.cuidarmais.app";

export type Phone = Pick<
  HealthPlugin,
  "readSamples" | "queryAggregated" | "queryWorkouts" | "saveSample"
>;
export type DbReading = VitalReading & { id: string };
export type Db = {
  list: (since: string) => Promise<DbReading[]>;
  add: (rows: VitalReading[]) => Promise<void>;
};
export type SyncError = { kind: VitalKind; step: "receber" | "enviar"; msg: string };
export type SyncResult = {
  at: string;
  /** Indicadores que trouxeram ou levaram alguma coisa. */
  got: Partial<Record<VitalKind, number>>;
  sent: Partial<Record<VitalKind, number>>;
  errors: SyncError[];
  /** Altura mais recente que está no celular (preenche a ficha, se estiver vazia). */
  height?: number;
};
export type FromPhone = VitalReading & {
  /** Gravado pelo próprio Cuidar+. */
  own?: boolean;
};

const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;
const pad = (n: number) => String(n).padStart(2, "0");
const localDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const APPS: [RegExp, string][] = [
  [/^com\.sec\.android\.app\.shealth/, "Samsung Health"],
  [/^com\.google\.android\.apps\.fitness/, "Google Fit"],
  [/^com\.fitbit/, "Fitbit"],
  [/^com\.xiaomi|^com\.mi\.health/, "Mi Fitness"],
  [/^com\.garmin/, "Garmin"],
  [/^com\.apple\.Health$/i, "Apple Saúde"],
  [/^com\.apple\.shortcuts/, "Atalhos"],
];
/** Nome que a pessoa conhece, no lugar de "com.sec.android.app.shealth". */
export function sourceName(id?: string, name?: string): string | null {
  const known = APPS.find(([re]) => re.test(id ?? ""))?.[1];
  // No Apple Saúde o nome já vem pronto ("Apple Watch de Ana").
  if (name && !/^[a-z]\w*(\.\w+)+$/i.test(name)) return known ? `${known} (${name})` : name;
  return known ?? name ?? null;
}

/** Converte uma amostra do celular. Mantém a data e a hora originais. */
export function fromSample(
  kind: VitalKind,
  s: HealthSample,
  origem: VitalReading["origem"],
): FromPhone {
  const m = HEALTH_KINDS[kind];
  const fonte = sourceName(s.sourceId, s.sourceName);
  const base = {
    tipo: kind,
    unidade: m.unit,
    medido_em: s.startDate,
    origem,
    ...(s.platformId ? { id_externo: s.platformId } : {}),
    ...(fonte ? { fonte } : {}),
    ...(s.deviceType ? { aparelho: s.deviceType } : {}),
    ...(s.sourceId === APP_ID ? { own: true } : {}),
  };
  if (kind === "pressao")
    return {
      ...base,
      valor: Math.round(s.systolic ?? s.value),
      ...(s.diastolic != null ? { valor2: Math.round(s.diastolic) } : {}),
    };
  return { ...base, valor: round(s.value, 1) };
}

/** Junta os pedaços de sono em noites; o dia é o de acordar. Relógio e celular juntos não somam em dobro. */
export function nights(samples: HealthSample[], origem: VitalReading["origem"]): FromPhone[] {
  const bits: { a: number; b: number; s: HealthSample }[] = [];
  for (const s of samples) {
    const stages = s.stages?.filter((x) => x.stage !== "awake" && x.stage !== "inBed");
    if (stages?.length)
      for (const x of stages) bits.push({ a: +new Date(x.startDate), b: +new Date(x.endDate), s });
    else if (s.sleepState !== "awake" && s.sleepState !== "inBed")
      bits.push({ a: +new Date(s.startDate), b: +new Date(s.endDate), s });
  }
  bits.sort((x, y) => x.a - y.a);
  // Une o que se sobrepõe e depois separa em sonos (3 horas acordado = outro sono).
  const runs: { a: number; b: number; ms: number; s: HealthSample }[] = [];
  for (const x of bits) {
    const last = runs.at(-1);
    if (last && x.a - last.b < 3 * 3600000) {
      last.ms += Math.max(0, x.b - Math.max(x.a, last.b));
      last.b = Math.max(last.b, x.b);
    } else runs.push({ a: x.a, b: x.b, ms: x.b - x.a, s: x.s });
  }
  const byDay = new Map<string, { a: number; b: number; ms: number; s: HealthSample }>();
  for (const r of runs) {
    const day = localDay(new Date(r.b).toISOString());
    const had = byDay.get(day);
    if (had) Object.assign(had, { ms: had.ms + r.ms, b: Math.max(had.b, r.b) });
    else byDay.set(day, { ...r });
  }
  return [...byDay].flatMap(([day, r]) => {
    const min = Math.round(r.ms / 60000);
    if (min < 10) return [];
    const fonte = sourceName(r.s.sourceId, r.s.sourceName);
    return [
      {
        tipo: "sono" as const,
        valor: min,
        unidade: "min",
        medido_em: new Date(r.b).toISOString(),
        fim: new Date(r.b).toISOString(),
        origem,
        id_externo: `dia:sono:${day}`,
        ...(fonte ? { fonte } : {}),
        ...(r.s.deviceType ? { aparelho: r.s.deviceType } : {}),
      },
    ];
  });
}

const WORKOUTS: Record<string, string> = {
  walking: "Caminhada",
  running: "Corrida",
  runningTreadmill: "Esteira",
  cycling: "Bicicleta",
  bikingStationary: "Bicicleta parada",
  swimming: "Natação",
  swimmingPool: "Natação",
  waterFitness: "Hidroginástica",
  strengthTraining: "Musculação",
  traditionalStrengthTraining: "Musculação",
  functionalStrengthTraining: "Exercício de força",
  yoga: "Yoga",
  pilates: "Pilates",
  dance: "Dança",
  dancing: "Dança",
  hiking: "Trilha",
  stretching: "Alongamento",
  flexibility: "Alongamento",
  elliptical: "Elíptico",
};
export function fromWorkout(w: Workout, origem: VitalReading["origem"]): FromPhone {
  const fonte = sourceName(w.sourceId, w.sourceName);
  return {
    tipo: "atividade",
    valor: Math.max(1, Math.round(w.duration / 60)),
    unidade: "min",
    medido_em: w.startDate,
    fim: w.endDate,
    origem,
    id_externo: w.platformId ?? `exercicio:${w.startDate}`,
    detalhe: [
      WORKOUTS[w.workoutType] ?? "Exercício",
      w.totalDistance ? `${String(round(w.totalDistance / 1000, 1)).replace(".", ",")} km` : "",
      w.totalEnergyBurned ? `${Math.round(w.totalEnergyBurned)} kcal` : "",
    ]
      .filter(Boolean)
      .join(" · "),
    ...(fonte ? { fonte } : {}),
  };
}

/** Aparelho que mede sem parar (ex.: oxigênio a noite toda): guarda o menor, o maior e o último do dia. */
export function thin(list: FromPhone[], max = 12): FromPhone[] {
  const days = new Map<string, FromPhone[]>();
  for (const r of list)
    days.set(localDay(r.medido_em), [...(days.get(localDay(r.medido_em)) ?? []), r]);
  return [...days.values()].flatMap((l) => {
    if (l.length <= max) return l;
    const v = [...l].sort((a, b) => a.valor - b.valor);
    const t = [...l].sort((a, b) => a.medido_em.localeCompare(b.medido_em));
    // O que o próprio Cuidar+ gravou continua na lista: é com ela que se evita reenviar.
    return [...new Set([v[0]!, v.at(-1)!, t.at(-1)!, ...l.filter((x) => x.own)])];
  });
}

/** Lê um indicador do celular no período. */
export async function readKind(
  H: Phone,
  kind: VitalKind,
  start: Date,
  now: Date,
  origem: VitalReading["origem"],
): Promise<FromPhone[]> {
  const m = HEALTH_KINDS[kind];
  const range = { startDate: start.toISOString(), endDate: now.toISOString() };
  if (m.mode === "workout") {
    const { workouts } = await H.queryWorkouts({ ...range, limit: 200 });
    return workouts.map((w) => fromWorkout(w, origem));
  }
  if (m.mode === "sleep") {
    const { samples } = await H.readSamples({ dataType: m.type, ...range, limit: 5000 });
    // A primeira noite pode ter vindo cortada pelo começo do período.
    return nights(samples, origem).filter(
      (r) => localDay(r.medido_em) > localDay(start.toISOString()),
    );
  }
  if (m.mode === "day") {
    const heart = kind === "batimentos";
    const { samples } = await H.queryAggregated({
      dataType: m.type,
      ...range,
      bucket: "day",
      aggregation: heart ? ["average", "min", "max"] : "sum",
    });
    return samples.flatMap((s) => {
      const v = heart ? (s.values?.average ?? s.value) : (s.values?.sum ?? s.value);
      if (!(v > 0)) return [];
      const { min, max } = s.values ?? {};
      return [
        {
          tipo: kind,
          valor: kind === "distancia" ? round(v / 1000, 2) : Math.round(v),
          unidade: m.unit,
          medido_em: s.startDate,
          origem,
          id_externo: `dia:${kind}:${localDay(s.startDate)}`,
          ...(heart && min != null && max != null
            ? { detalhe: `média do dia · mín. ${Math.round(min)} · máx. ${Math.round(max)}` }
            : {}),
        },
      ];
    });
  }
  const { samples } = await H.readSamples({ dataType: m.type, ...range, limit: 2000 });
  return thin(samples.map((s) => fromSample(kind, s, origem)));
}

/** Mesma medição, mesmo que tenha passado por outro app: mesmo tipo, valor e minuto. */
export function sameReading(a: VitalReading, b: VitalReading): boolean {
  return (
    a.tipo === b.tipo &&
    Math.abs(+new Date(a.medido_em) - +new Date(b.medido_em)) <= 60000 &&
    Math.abs(a.valor - b.valor) <= 0.1 &&
    (a.valor2 == null || b.valor2 == null || Math.abs(a.valor2 - b.valor2) <= 1)
  );
}

/** O que entra no Cuidar+. `ignored`: ids que a pessoa apagou aqui (não voltam). */
export function planImport(
  db: VitalReading[],
  phone: FromPhone[],
  ignored: ReadonlySet<string> = new Set(),
): VitalReading[] {
  const byId = new Map(db.filter((r) => r.id_externo).map((r) => [r.id_externo!, r]));
  const out: VitalReading[] = [];
  for (const { own, ...r } of phone) {
    if (own || !r.id_externo || ignored.has(r.id_externo)) continue;
    const had = byId.get(r.id_externo);
    if (r.id_externo.startsWith("dia:")) {
      // Resumo do dia: o de hoje ainda cresce (passos). Só regrava se mudou.
      if (had && Number(had.valor) === r.valor && (had.detalhe ?? null) === (r.detalhe ?? null))
        continue;
    } else if (had || [...db, ...out].some((x) => sameReading(x, r))) continue;
    out.push(r);
  }
  return out;
}

/** O que vai para o celular: só o digitado aqui, que ainda não está lá. */
export function planExport(
  db: DbReading[],
  phone: Partial<Record<VitalKind, VitalReading[]>>,
  send: VitalKind[],
  sentIds: ReadonlySet<string> = new Set(),
): DbReading[] {
  return db.filter(
    (r) =>
      r.origem === "manual" &&
      send.includes(r.tipo) &&
      HEALTH_KINDS[r.tipo].write &&
      !sentIds.has(r.id) &&
      // Sem conseguir conferir o que já existe lá, não envia: melhor atrasar que duplicar.
      !!phone[r.tipo] &&
      !phone[r.tipo]!.some((p) => sameReading(p, r)),
  );
}

/** Grava uma medição no celular com a data e hora em que foi feita. */
export async function writeReading(H: Phone, r: VitalReading): Promise<void> {
  const m = HEALTH_KINDS[r.tipo];
  if (!m.write || r.origem !== "manual") return;
  const at = new Date(r.medido_em);
  await H.saveSample({
    dataType: m.type,
    value: r.valor,
    startDate: at.toISOString(),
    // Batimentos são uma série no Android: precisam de um fim depois do começo.
    ...(r.tipo === "batimentos" ? { endDate: new Date(+at + 1000).toISOString() } : {}),
    ...(r.tipo === "pressao" ? { systolic: r.valor, diastolic: r.valor2 ?? 0 } : {}),
  });
}

const text = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 160);

/** Uma troca completa. Um indicador com erro não atrapalha os outros. */
export async function runSync(o: {
  phone: Phone;
  db: Db;
  origem: VitalReading["origem"];
  receive: VitalKind[];
  send: VitalKind[];
  ignored?: ReadonlySet<string>;
  sentIds?: ReadonlySet<string>;
  /** Avisa cada envio, para guardar que já foi. */
  onSent?: (id: string) => void;
  days?: number;
  /** Não olha antes disto (dia em que o celular passou a ser de outra pessoa). */
  from?: string | undefined;
  now?: Date;
}): Promise<SyncResult> {
  const now = o.now ?? new Date();
  const start = new Date(now);
  start.setDate(start.getDate() - (o.days ?? 30) + 1);
  start.setHours(0, 0, 0, 0);
  if (o.from && new Date(o.from) > start) start.setTime(+new Date(o.from));
  const result: SyncResult = { at: now.toISOString(), got: {}, sent: {}, errors: [] };
  const send = o.send.filter((k) => HEALTH_KINDS[k].write);
  const db = await o.db.list(start.toISOString());

  const phone: Partial<Record<VitalKind, FromPhone[]>> = {};
  // Para enviar batimentos sem repetir, confere medição por medição, e não o resumo do dia.
  const there: Partial<Record<VitalKind, VitalReading[]>> = {};
  for (const kind of KINDS) {
    const receives = o.receive.includes(kind);
    const sends = send.includes(kind);
    if (!receives && !sends) continue;
    try {
      const list = await readKind(o.phone, kind, start, now, o.origem);
      if (receives) phone[kind] = list;
      if (sends) {
        const mine = db.filter((r) => r.tipo === kind && r.origem === "manual");
        there[kind] =
          HEALTH_KINDS[kind].mode === "sample" || !mine.length
            ? list
            : (
                await Promise.all(
                  mine.map((r) =>
                    o.phone.readSamples({
                      dataType: HEALTH_KINDS[kind].type,
                      startDate: new Date(+new Date(r.medido_em) - 60000).toISOString(),
                      endDate: new Date(+new Date(r.medido_em) + 60000).toISOString(),
                      limit: 200,
                    }),
                  ),
                )
              ).flatMap((x) => x.samples.map((s) => fromSample(kind, s, o.origem)));
      }
    } catch (e) {
      result.errors.push({ kind, step: receives ? "receber" : "enviar", msg: text(e) });
    }
  }

  const tall = [...(phone.altura ?? [])].sort((a, b) => b.medido_em.localeCompare(a.medido_em))[0];
  if (tall) result.height = tall.valor;

  const rows = planImport(db, Object.values(phone).flat(), o.ignored).filter(
    (r) => !o.from || +new Date(r.medido_em) >= +new Date(o.from),
  );
  if (rows.length) {
    await o.db.add(rows);
    for (const r of rows) result.got[r.tipo] = (result.got[r.tipo] ?? 0) + 1;
  }
  for (const r of planExport(db, there, send, o.sentIds)) {
    try {
      await writeReading(o.phone, r);
      o.onSent?.(r.id);
      result.sent[r.tipo] = (result.sent[r.tipo] ?? 0) + 1;
    } catch (e) {
      if (!result.errors.some((x) => x.kind === r.tipo && x.step === "enviar"))
        result.errors.push({ kind: r.tipo, step: "enviar", msg: text(e) });
    }
  }
  return result;
}

export const countOf = (x: Partial<Record<VitalKind, number>>) =>
  Object.values(x).reduce((a, b) => a + b, 0);
