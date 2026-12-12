import { describe, expect, it } from "vitest";
import {
  activitiesReport,
  apptsReport,
  familyReport,
  healthReport,
  medsReport,
  reportPdf,
  reportXlsx,
  whatsappText,
} from "@/lib/reports";
import { buildXlsx, crc32 } from "@/lib/report-files";
import { PERIOD_HOURS, periodOf } from "@/lib/easy-time";
import type { Medication } from "@/lib/med-schedule";

const NOW = new Date(2026, 11, 10, 21, 0);

// Lê o ZIP "stored" (sem compressão) gerado pelo app, conferindo o CRC de cada arquivo.
function unzipSync(zip: Uint8Array): Record<string, Uint8Array> {
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const out: Record<string, Uint8Array> = {};
  let o = 0;
  while (v.getUint32(o, true) === 0x04034b50) {
    const crc = v.getUint32(o + 14, true);
    const size = v.getUint32(o + 18, true);
    const nameLen = v.getUint16(o + 26, true);
    const extra = v.getUint16(o + 28, true);
    const name = new TextDecoder().decode(zip.slice(o + 30, o + 30 + nameLen));
    const data = zip.slice(o + 30 + nameLen + extra, o + 30 + nameLen + extra + size);
    if (crc32(data) !== crc) throw new Error(`CRC errado em ${name}`);
    out[name] = data;
    o += 30 + nameLen + extra + size;
  }
  return out;
}
const strFromU8 = (b: Uint8Array) => new TextDecoder().decode(b);
const med: Medication = {
  id: "m1",
  name: "Losartana",
  dosage: "50 mg",
  pills: 1,
  purpose: null,
  photoUrl: null,
  times: ["08:00", "20:00"],
  frequency: { type: "daily" },
  startDate: "2026-12-01",
  endDate: null,
  stock: null,
  active: true,
};

describe("relatórios", () => {
  it("remédios: adesão só com doses que já passaram", () => {
    const logs = [
      { medicationId: "m1", scheduledFor: "2026-12-10T08:00", status: "taken" as const },
      { medicationId: "m1", scheduledFor: "2026-12-10T20:00", status: "skipped" as const },
      { medicationId: "m1", scheduledFor: "2026-12-09T08:00", status: "taken" as const },
    ];
    const r = medsReport([med], logs, 2, NOW);
    expect(r.summary.join(" ")).toContain("Tomou 2 de 4 doses (50%)");
    expect(r.sheets[0]?.rows.length).toBe(5);
    expect(r.charts[0]?.items).toHaveLength(2);
  });
  it("como estou, consultas, atividades e família geram resumo e abas", () => {
    const h = healthReport(
      [
        { symptom: "Tontura", intensity: 3, logged_at: "2026-12-09T10:00:00" },
        { symptom: "Tontura", intensity: 1, logged_at: "2026-12-08T10:00:00" },
      ],
      [
        {
          tipo: "pressao",
          valor: 130,
          valor2: 80,
          unidade: "mmHg",
          medido_em: "2026-12-09T10:00:00",
        },
      ],
      7,
      NOW,
    );
    // healthReport recebe a escala da tela (0 a 5).
    expect(h.summary.join(" ")).toContain("Tontura: 2 vez(es), mais forte 3/5");
    expect(h.summary.join(" ")).toContain("130/80");
    const c = apptsReport(
      [
        {
          id: "1",
          doctor: "Dra Ana",
          specialty: null,
          place: null,
          starts_at: "2026-12-01T10:00:00",
          questions: [],
          notes: null,
        },
      ],
      30,
      NOW,
    );
    expect(c.sheets.map((s) => s.name)).toEqual(["Consultas", "Por médico"]);
    const a = activitiesReport(
      [
        {
          kind: "caminhada",
          starts_at: "2026-12-05T08:00:00",
          friend_name: "Zé",
          place: JSON.stringify({ v: 1, place: "", after: { done: true, minutes: 30, at: "x" } }),
        },
        { kind: "academia", starts_at: "2026-12-06T08:00:00" },
      ],
      30,
      NOW,
    );
    expect(a.summary.join(" ")).toContain("1 feita, 1 sem dizer como foi");
    expect(a.summary.join(" ")).toContain("30 minutos no total");
    expect(a.summary.join(" ")).toContain("Caminhada (1)");
    expect(a.sheets[0]?.rows[0]).toContain("Minutos");
    const f = familyReport(
      [{ name: "Lia", relation: "Filha", phone: "15999998888", priority: 1 }],
      [],
      NOW,
    );
    expect(f.sheets[0]?.rows[1]).toEqual([1, "Lia", "Filha", "(15) 99999-8888"]);
    expect(whatsappText(f, "Maria")).toContain("*Relatório da família — Maria*");
  });
  it("arquivos: PDF válido e Excel com as abas", () => {
    const r = familyReport(
      [{ name: "Lia", relation: "Filha", phone: "15999998888", priority: 1 }],
      [],
      NOW,
    );
    const pdf = reportPdf(r, "Maria José", NOW);
    const head = String.fromCharCode(...pdf.slice(0, 8));
    expect(head).toBe("%PDF-1.4");
    expect(String.fromCharCode(...pdf.slice(-6))).toBe("%%EOF\n");
    const files = unzipSync(reportXlsx(r, "Maria"));
    expect(Object.keys(files)).toContain("xl/worksheets/sheet3.xml");
    expect(strFromU8(files["xl/workbook.xml"] ?? new Uint8Array())).toContain(
      'name="Contatos do SOS"',
    );
  });
  it("Excel escapa texto e o CRC confere", () => {
    const files = unzipSync(buildXlsx([{ name: "A/B", rows: [['<x> & "y"']] }]));
    expect(strFromU8(files["xl/worksheets/sheet1.xml"] ?? new Uint8Array())).toContain(
      "&lt;x&gt; &amp; &quot;y&quot;",
    );
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });
});

describe("horário fácil", () => {
  it("partes do dia", () => {
    expect(periodOf(7)).toBe("manha");
    expect(periodOf(14)).toBe("tarde");
    expect(periodOf(2)).toBe("noite");
    expect(PERIOD_HOURS.noite).toContain(0);
  });
});
