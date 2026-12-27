import { describe, it, expect } from "vitest";
import type { HealthSample } from "@capgo/capacitor-health";
import {
  APP_ID,
  fromSample,
  nights,
  planImport,
  runSync,
  sourceName,
  thin,
  type Db,
  type DbReading,
  type Phone,
} from "@/lib/health-sync";
import type { VitalReading } from "@/lib/native-health";

const now = new Date(2026, 11, 24, 18, 0);
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).toISOString();
const S = "com.sec.android.app.shealth";

/** Celular e banco de mentira que se comportam como os de verdade. */
function world(o: { samples?: HealthSample[]; rows?: DbReading[]; steps?: number } = {}) {
  const samples = [...(o.samples ?? [])];
  const rows = [...(o.rows ?? [])];
  let n = 0;
  const s = { steps: o.steps ?? 0, failSave: false, failRead: "" };
  const phone: Phone = {
    readSamples: async (q) => {
      if (s.failRead === q.dataType) throw new Error("sem permissão");
      return {
        samples: samples.filter(
          (x) =>
            x.dataType === q.dataType && x.startDate >= q.startDate! && x.startDate <= q.endDate!,
        ),
      };
    },
    queryAggregated: async (q) => ({
      samples:
        q.dataType === "steps" && s.steps
          ? [
              {
                startDate: at(24, 0),
                endDate: at(25, 0),
                value: s.steps,
                values: { sum: s.steps },
                unit: "count",
              },
            ]
          : [],
    }),
    queryWorkouts: async () => ({ workouts: [] }),
    saveSample: async (x) => {
      if (s.failSave) throw new Error("falhou");
      samples.push({
        dataType: x.dataType,
        value: x.value,
        unit: "mmHg",
        startDate: x.startDate!,
        endDate: x.endDate ?? x.startDate!,
        sourceId: APP_ID,
        platformId: `cel-${++n}`,
        ...(x.systolic ? { systolic: x.systolic, diastolic: x.diastolic! } : {}),
      });
    },
  };
  const db: Db = {
    list: async (since) => rows.filter((r) => r.medido_em >= since),
    add: async (list) => {
      for (const r of list) {
        const i = rows.findIndex((x) => x.origem === r.origem && x.id_externo === r.id_externo);
        if (i >= 0) rows[i] = { ...rows[i]!, ...r };
        else rows.push({ ...r, id: `db-${++n}` });
      }
    },
  };
  const sent = new Set<string>();
  const go = (p: Partial<Parameters<typeof runSync>[0]> = {}) =>
    runSync({
      phone,
      db,
      origem: "health_connect",
      receive: ["pressao", "peso", "batimentos", "passos", "sono"],
      send: ["pressao", "peso", "batimentos"],
      sentIds: sent,
      onSent: (id) => sent.add(id),
      now,
      ...p,
    });
  return { samples, rows, s, sent, go };
}
const manual = (tipo: VitalReading["tipo"], valor: number, when: string, valor2?: number) =>
  ({
    id: `m-${tipo}-${when}`,
    tipo,
    valor,
    ...(valor2 ? { valor2 } : {}),
    unidade: "",
    medido_em: when,
    origem: "manual",
  }) as DbReading;
const bp = (sys: number, dia: number, when: string, id: string, sourceId = S): HealthSample => ({
  dataType: "bloodPressure",
  value: sys,
  unit: "mmHg",
  systolic: sys,
  diastolic: dia,
  startDate: when,
  endDate: when,
  sourceId,
  platformId: id,
});

describe("troca com a saúde do celular", () => {
  it("traz a medição do celular com data, hora e origem", async () => {
    const w = world({ samples: [bp(130, 85, at(20, 8, 15), "a")] });
    const r = await w.go();
    expect(r.got).toEqual({ pressao: 1 });
    expect(w.rows[0]).toMatchObject({
      tipo: "pressao",
      valor: 130,
      valor2: 85,
      medido_em: at(20, 8, 15),
      origem: "health_connect",
      id_externo: "a",
      fonte: "Samsung Health",
    });
  });

  it("leva a medição digitada para o celular com a data original", async () => {
    const w = world({
      rows: [manual("pressao", 120, at(10, 7), 80), manual("peso", 72.5, at(11, 9))],
    });
    const r = await w.go();
    expect(r.sent).toEqual({ pressao: 1, peso: 1 });
    expect(w.samples.map((x) => x.startDate)).toEqual([at(10, 7), at(11, 9)]);
  });

  it("trocar de novo não duplica nada, nem depois de reinstalar o app", async () => {
    const w = world({
      samples: [bp(130, 85, at(20, 8, 15), "a")],
      rows: [manual("pressao", 120, at(10, 7), 80), manual("batimentos", 70, at(12, 10))],
      steps: 4000,
    });
    await w.go();
    const [a, b] = [w.rows.length, w.samples.length];
    expect(a).toBe(4);
    const again = await w.go();
    expect(again).toMatchObject({ got: {}, sent: {}, errors: [] });
    w.sent.clear(); // app reinstalado: esquece o que enviou, mas confere no celular
    await w.go();
    expect([w.rows.length, w.samples.length]).toEqual([a, b]);
  });

  it("reconhece a mesma medição que passou por outro app", async () => {
    const w = world({
      samples: [bp(120, 80, at(10, 7), "copia")],
      rows: [manual("pressao", 120, at(10, 7), 80)],
    });
    expect(await w.go()).toMatchObject({ got: {}, sent: {} });
  });

  it("valores diferentes no mesmo horário ficam os dois; o antigo não muda", async () => {
    const mine = manual("pressao", 150, at(10, 7), 95);
    const w = world({ samples: [bp(120, 80, at(10, 7), "b")], rows: [mine] });
    await w.go();
    expect(w.rows).toHaveLength(2);
    expect(w.rows[0]).toEqual(mine);
  });

  it("passos do dia crescem na mesma linha", async () => {
    const w = world({ steps: 1000 });
    await w.go();
    w.s.steps = 5200;
    expect((await w.go()).got).toEqual({ passos: 1 });
    expect(w.rows).toHaveLength(1);
    expect(w.rows[0]).toMatchObject({ valor: 5200, id_externo: "dia:passos:2026-12-24" });
  });

  it("só troca o que a pessoa escolheu", async () => {
    const w = world({
      samples: [bp(130, 85, at(20, 8), "a")],
      rows: [manual("peso", 70, at(19, 8))],
      steps: 900,
    });
    const r = await w.go({ receive: ["passos"], send: [] });
    expect(r.got).toEqual({ passos: 1 });
    expect(r.sent).toEqual({});
  });

  it("o que foi apagado aqui não volta", async () => {
    const w = world({ samples: [bp(130, 85, at(20, 8), "a")] });
    expect((await w.go({ ignored: new Set(["a"]) })).got).toEqual({});
  });

  it("um erro não atrapalha os outros, e a próxima troca completa", async () => {
    const w = world({
      samples: [bp(130, 85, at(20, 8), "a")],
      rows: [manual("peso", 70, at(19, 8))],
    });
    w.s.failSave = true;
    w.s.failRead = "sleep";
    const r = await w.go();
    expect(r.got).toEqual({ pressao: 1 });
    expect(r.errors.map((e) => `${e.step} ${e.kind}`)).toEqual(["receber sono", "enviar peso"]);
    w.s.failSave = false;
    w.s.failRead = "";
    expect(await w.go()).toMatchObject({ sent: { peso: 1 }, errors: [] });
  });

  it("sem conseguir conferir o celular, não envia (evita duplicar)", async () => {
    const w = world({ rows: [manual("peso", 70, at(19, 8))] });
    w.s.failRead = "weight";
    expect((await w.go()).sent).toEqual({});
  });
});

describe("sono, aparelhos e nomes", () => {
  const sleep = (a: string, b: string, more: Partial<HealthSample> = {}): HealthSample => ({
    dataType: "sleep",
    value: 0,
    unit: "minute",
    startDate: a,
    endDate: b,
    ...more,
  });
  it("noite conta no dia em que acordou, sem somar relógio e celular em dobro", () => {
    const r = nights(
      [
        sleep(at(22, 23), at(23, 6), { sourceId: S }),
        sleep(at(22, 23, 30), at(23, 6, 30)),
        sleep(at(23, 14), at(23, 14, 40)),
      ],
      "health_connect",
    );
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ valor: 450 + 40, id_externo: "dia:sono:2026-12-23" });
  });
  it("tempo acordado não conta (fases do Android e do iPhone)", () => {
    const android = nights(
      [
        sleep(at(22, 23), at(23, 7), {
          stages: [
            { startDate: at(22, 23), endDate: at(23, 3), stage: "deep", durationMinutes: 240 },
            { startDate: at(23, 3), endDate: at(23, 4), stage: "awake", durationMinutes: 60 },
            { startDate: at(23, 4), endDate: at(23, 7), stage: "rem", durationMinutes: 180 },
          ],
        }),
      ],
      "health_connect",
    );
    const iphone = nights(
      [
        sleep(at(22, 22), at(23, 7), { sleepState: "inBed" }),
        sleep(at(22, 23), at(23, 3), { sleepState: "deep" }),
        sleep(at(23, 4), at(23, 7), { sleepState: "rem" }),
      ],
      "apple_health",
    );
    expect([android[0]?.valor, iphone[0]?.valor]).toEqual([420, 420]);
  });
  it("relógio que mede sem parar: guarda o menor, o maior e o último do dia", () => {
    const l = Array.from({ length: 60 }, (_, i) =>
      fromSample(
        "saturacao",
        {
          dataType: "oxygenSaturation",
          value: i === 20 ? 88 : i === 30 ? 99 : 96,
          unit: "percent",
          startDate: at(23, 2, i),
          endDate: at(23, 2, i),
          platformId: String(i),
        },
        "health_connect",
      ),
    );
    expect(thin(l).map((r) => r.valor)).toEqual([88, 99, 96]);
  });
  it("mostra o nome do app, não o código", () => {
    expect(sourceName(S, S)).toBe("Samsung Health");
    expect(sourceName("com.apple.health.ABC", "Apple Watch de Ana")).toBe("Apple Watch de Ana");
  });
  it("não traz de volta o que o Cuidar+ gravou", () => {
    const own = fromSample(
      "peso",
      {
        dataType: "weight",
        value: 70,
        unit: "kilogram",
        startDate: at(1, 1),
        endDate: at(1, 1),
        platformId: "p",
        sourceId: APP_ID,
      },
      "health_connect",
    );
    expect(planImport([], [own])).toEqual([]);
  });
});

describe("de quem é este celular", () => {
  it("o resumo do dia de cada pessoa tem id próprio e volta igual para o celular", async () => {
    const { toStoredId, toPhoneId } = await import("@/lib/health-link");
    const lia = "0a1b2c3d-0000-4000-8000-000000000000";
    expect(toStoredId("dia:passos:2026-12-27", null)).toBe("dia:passos:2026-12-27");
    expect(toStoredId("dia:passos:2026-12-27", lia)).not.toBe("dia:passos:2026-12-27");
    expect(toPhoneId(toStoredId("dia:passos:2026-12-27", lia))).toBe("dia:passos:2026-12-27");
    expect(toPhoneId("bp1")).toBe("bp1");
  });
  it("celular que mudou de pessoa não leva as medições de antes", async () => {
    const w = world({
      samples: [
        {
          dataType: "weight",
          value: 70,
          startDate: at(20, 8),
          endDate: at(20, 8),
          platformId: "a",
          sourceId: S,
          unit: "kilogram",
        },
        {
          dataType: "weight",
          value: 71,
          startDate: at(24, 8),
          endDate: at(24, 8),
          platformId: "b",
          sourceId: S,
          unit: "kilogram",
        },
      ] as HealthSample[],
    });
    const r = await w.go({ from: at(24, 0) });
    expect(r.got.peso).toBe(1);
    expect(w.rows.map((x) => x.valor)).toEqual([71]);
  });
});
