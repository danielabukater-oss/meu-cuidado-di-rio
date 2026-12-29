import { Blob as NodeBlob } from "node:buffer";
import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import type { VitalReading } from "@/lib/native-health";
import {
  csvRows,
  fileType,
  glucose,
  instant,
  planSamsung,
  readSamsung,
  table,
} from "@/lib/samsung-file";
import { readZip } from "@/lib/zip-read";

const now = new Date("2026-12-28T23:00:00Z");
const H = "com.samsung.health.";
const f = (name: string, text: string) => ({
  name: `${name}.20261228221500.csv`,
  text: async () => `\uFEFF${text}`,
});
const bp = f(
  "com.samsung.shealth.blood_pressure",
  `com.samsung.shealth.blood_pressure,7014003,3
${H}blood_pressure.systolic,${H}blood_pressure.diastolic,${H}blood_pressure.start_time,${H}blood_pressure.time_offset,${H}blood_pressure.comment,${H}blood_pressure.pkg_name,${H}blood_pressure.datauuid
128.0,82.0,2026-12-27 11:15:00.000,UTC-0300,"depois do café, sentado",com.sec.android.app.shealth,bp1,
0.0,82.0,2026-12-27 12:15:00.000,UTC-0300,,com.sec.android.app.shealth,bp2,
121.0,79.0,2026-12-26 11:00:00.000,UTC-0300,,br.com.cuidarmais.app,bp3,
`,
);
const steps = f(
  "com.samsung.shealth.step_daily_trend",
  `com.samsung.shealth.step_daily_trend,7014003,3
day_time,count,source_type,datauuid
2026-12-27 00:00:00.000,5200,-2,a,
2026-12-27 00:00:00.000,4100,0,b,
2026-12-27 00:00:00.000,3900,25,c,
2026-12-28 00:00:00.000,900,-2,d,
`,
);
const copy = (files: { name: string; text: () => Promise<string> }[]) => readSamsung(files, now);
const all = { since: new Date(2010, 0, 1) };

describe("cópia do Samsung Health", () => {
  it("reconhece os arquivos e ignora o resto", () => {
    expect(fileType("com.samsung.shealth.tracker.heart_rate.20261228221500.csv")).toBe(
      "heart_rate",
    );
    expect(fileType("com.samsung.health.weight.20261228 (1).csv")).toBe("weight");
    expect(fileType("com.samsung.health.skin_temperature.2026.csv")).toBeNull();
    expect(fileType("com.samsung.shealth.sleep_goal.2026.csv")).toBeNull();
    expect(fileType("fotos.csv")).toBeNull();
  });
  it("CSV: aspas, vírgula dentro do texto, BOM e linha de descrição", () => {
    expect(csvRows('a,"b, ""c""\nd",e\r\n1,2,3')).toEqual([
      ["a", 'b, "c"\nd', "e"],
      ["1", "2", "3"],
    ]);
    expect(table("x,1,2\ny.start_time,y.weight\n2026,70,\n")).toEqual([
      { start_time: "2026", weight: "70" },
    ]);
    expect(table("qualquer,coisa\n1,2")).toEqual([]);
  });
  it("pressão: hora em UTC, descarta o impossível e não traz o que o Cuidar+ gravou", async () => {
    const c = await copy([bp]);
    expect(planSamsung([], c, all)).toEqual([
      {
        tipo: "pressao",
        valor: 128,
        valor2: 82,
        unidade: "mmHg",
        medido_em: "2026-12-27T11:15:00.000Z",
        origem: "health_connect",
        id_externo: "samsung:bp1",
        fonte: "Samsung Health",
      },
    ]);
    expect(instant("1766920500000")?.getTime()).toBe(1766920500000);
    expect(instant("lixo")).toBeNull();
  });
  it("glicemia em mmol/L vira mg/dL; em mg/dL fica como está", () => {
    expect(glucose(5.5)).toBe(99);
    expect(glucose(104)).toBe(104);
  });
  it("passos: usa o total do dia, sem somar relógio e celular, no dia certo", async () => {
    const c = await copy([steps]);
    expect(planSamsung([], c, all).map((r) => [r.id_externo, r.valor])).toEqual([
      ["dia:passos:2026-12-27", 5200],
      ["dia:passos:2026-12-28", 900],
    ]);
    const d = new Date(planSamsung([], c, all)[0]!.medido_em);
    expect([d.getDate(), d.getHours()]).toEqual([27, 0]);
  });
  it("batimentos: um resumo por dia. Sono: desconta o tempo acordado", async () => {
    const hr = f(
      "com.samsung.shealth.tracker.heart_rate",
      `m,1,2
${H}heart_rate.start_time,${H}heart_rate.heart_rate,${H}heart_rate.min,${H}heart_rate.max,${H}heart_rate.datauuid
2026-12-27 15:00:00.000,70,60,90,h1,
2026-12-27 16:00:00.000,80,,,h2,
2026-12-27 17:00:00.000,0,,,h3,
`,
    );
    const sleep = f(
      "com.samsung.shealth.sleep",
      `m,1,2
sleep_duration,${H}sleep.start_time,${H}sleep.end_time,${H}sleep.datauuid
480,2026-12-27 02:00:00.000,2026-12-27 10:00:00.000,s1,
`,
    );
    const stage = f(
      "com.samsung.health.sleep_stage",
      `m,1,2
start_time,end_time,sleep_id,stage
2026-12-27 02:00:00.000,2026-12-27 06:00:00.000,s1,40002,
2026-12-27 06:00:00.000,2026-12-27 06:30:00.000,s1,40001,
2026-12-27 06:30:00.000,2026-12-27 10:00:00.000,s1,40004,
`,
    );
    const r = planSamsung([], await copy([hr, sleep, stage]), all);
    expect(r.find((x) => x.tipo === "batimentos")).toMatchObject({
      valor: 75,
      detalhe: "média do dia · mín. 60 · máx. 90",
    });
    expect(r.find((x) => x.tipo === "sono")?.valor).toBe(450);
  });
  it("não repete: nem a mesma cópia, nem o que já veio por outro caminho", async () => {
    const c = await copy([bp, bp, steps]);
    const first = planSamsung([], c, all);
    expect(first).toHaveLength(3);
    expect(planSamsung(first, c, all)).toEqual([]);
    const typed = { ...first[0]!, origem: "manual", id_externo: undefined } as unknown;
    expect(planSamsung([typed as VitalReading], c, all).map((r) => r.tipo)).toEqual([
      "passos",
      "passos",
    ]);
    expect(planSamsung([], c, { ...all, ignored: new Set(["samsung:bp1"]) })).toHaveLength(2);
  });
  it("cópia antiga não diminui os passos do dia; a nova completa", async () => {
    const c = await copy([steps]);
    const db = (n: number) => [{ ...planSamsung([], c, all)[1]!, valor: n }];
    const day28 = (n: number) =>
      planSamsung(db(n), c, all).filter((r) => r.id_externo === "dia:passos:2026-12-28").length;
    expect(day28(4000)).toBe(0);
    expect(day28(300)).toBe(1);
  });
  it("respeita o período escolhido", async () => {
    const c = await copy([bp, steps]);
    expect(planSamsung([], c, { since: new Date("2026-12-28T12:00:00Z") })).toEqual([]);
  });
});

// O Blob do ambiente de teste não abre em partes; o do Node funciona como o do celular.
const blob = (x: (string | Buffer)[]) => new NodeBlob(x as never) as unknown as Blob;

/** Monta um .zip de verdade (com e sem compressão). */
function zip(files: { name: string; text: string; store?: boolean; flags?: number }[]): Blob {
  const parts: Buffer[] = [];
  const dir: Buffer[] = [];
  let at = 0;
  for (const x of files) {
    const raw = Buffer.from(x.text);
    const data = x.store ? raw : deflateRawSync(raw);
    const name = Buffer.from(x.name);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0);
    h.writeUInt16LE(name.length, 26);
    h.writeUInt16LE(4, 28); // campo extra só no cabeçalho local, como fazem os celulares
    const d = Buffer.alloc(46);
    d.writeUInt32LE(0x02014b50, 0);
    d.writeUInt16LE(x.flags ?? 0, 8);
    d.writeUInt16LE(x.store ? 0 : 8, 10);
    d.writeUInt32LE(data.length, 20);
    d.writeUInt32LE(raw.length, 24);
    d.writeUInt16LE(name.length, 28);
    d.writeUInt32LE(at, 42);
    parts.push(h, name, Buffer.alloc(4), data);
    dir.push(d, name);
    at += 34 + name.length + data.length;
  }
  const cd = Buffer.concat(dir);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(at, 16);
  return blob([Buffer.concat([...parts, cd, end])]);
}

describe("arquivo .zip", () => {
  const want = (n: string) => n.endsWith(".csv");
  it("abre só os arquivos pedidos, dentro da pasta", async () => {
    const z = zip([
      { name: "samsunghealth_x/jsons/a.json", text: "{}" },
      { name: "samsunghealth_x/b.csv", text: "olá, ção" },
      { name: "samsunghealth_x/c.csv", text: "sem compressão", store: true },
    ]);
    const r = await readZip(z, want);
    expect(r.map((x) => x.name)).toEqual(["b.csv", "c.csv"]);
    expect(await Promise.all(r.map((x) => x.text()))).toEqual(["olá, ção", "sem compressão"]);
  });
  it("explica quando tem senha ou não é zip", async () => {
    await expect(readZip(zip([{ name: "b.csv", text: "x", flags: 1 }]), want)).rejects.toThrow(
      "senha",
    );
    await expect(readZip(blob(["não sou zip"]), want)).rejects.toThrow("não é zip");
  });
});
