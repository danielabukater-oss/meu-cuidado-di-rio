import { describe, expect, it } from "vitest";
import { healthTimeline } from "@/lib/health-timeline";
import type { VitalReading } from "@/lib/native-health";

const sym = (day: string, intensity: number | null, symptom = "Tontura") => ({
  symptom,
  intensity,
  logged_at: new Date(`${day}T10:00`).toISOString(),
});
const vit = (day: string, tipo: string, valor: number, valor2?: number) =>
  ({
    tipo,
    valor,
    ...(valor2 ? { valor2 } : {}),
    unidade: "",
    medido_em: new Date(`${day}T10:00`).toISOString(),
  }) as unknown as VitalReading;

describe("gráfico da Evolução", () => {
  it("um dia por quadradinho, com o mais forte do dia", () => {
    const t = healthTimeline(
      [sym("2026-12-01", 1), sym("2026-12-01", 4), sym("2026-12-03", 3)],
      [vit("2026-12-02", "pressao", 120, 75), vit("2026-12-03", "pressao", 85, 55)],
      "2026-12-01",
      "2026-12-03",
    );
    expect(t.rows.get("Tontura")!.cells.map((c) => [c.mark, c.tone])).toEqual([
      [4, "bad"],
      [null, null],
      [3, "warn"],
    ]);
    // A seta diz se está acima ou abaixo do normal.
    expect(t.rows.get("pressao")!.cells.map((c) => c.mark)).toEqual([null, "ok", "down"]);
  });
  it("período longo vira semana", () => {
    const t = healthTimeline([sym("2026-12-23", 2)], [], "2026-09-25", "2026-12-23");
    expect([t.step, t.rows.get("Tontura")!.cells.length]).toEqual([7, 13]);
  });
});
