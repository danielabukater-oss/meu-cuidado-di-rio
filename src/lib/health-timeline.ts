// Gráfico da Evolução: uma faixa por sintoma ou medição, ao longo do tempo. Função pura.
import { assessEntry, assessVital, VITAL_NAMES, type Tone } from "@/lib/health-history";
import { dayKey } from "@/lib/med-schedule";
import { periodSpans } from "@/lib/med-timeline";
import type { VitalReading } from "@/lib/native-health";
import type { SymRow } from "@/lib/symptom-report";

/** up/down = acima ou abaixo do normal; ok = normal; número = força do sintoma; dot = só anotado. */
export type HealthMark = "ok" | "up" | "down" | "dot" | number;
export type HealthCell = {
  from: string;
  to: string;
  /** Quantas anotações; 0 = nenhuma. */
  n: number;
  tone: Tone | null;
  mark: HealthMark | null;
  text: string;
};
export type HealthRow = { key: string; cells: HealthCell[] };

type Sym = Pick<SymRow, "symptom" | "intensity" | "logged_at">;
type Vit = Pick<VitalReading, "tipo" | "valor" | "valor2" | "unidade" | "medido_em">;
type Point = { day: string; tone: Tone | null; mark: HealthMark; text: string; rank: number };

const RANK: Record<Tone, number> = { ok: 1, warn: 2, bad: 3 };

export function symPoint(r: Sym): Point {
  const day = dayKey(new Date(r.logged_at));
  if (r.intensity == null)
    return {
      day,
      tone: r.symptom === "Estou bem" ? "ok" : null,
      mark: r.symptom === "Estou bem" ? "ok" : "dot",
      text: "anotado",
      rank: 0,
    };
  const a = assessEntry({ max: r.intensity, symptoms: [r.symptom] });
  return { day, tone: a.tone, mark: r.intensity, text: a.eval, rank: r.intensity };
}

export function vitPoint(r: Vit, height?: number | null): Point {
  const a = assessVital(r, height);
  const mark: HealthMark =
    a.tone == null
      ? "dot"
      : a.tone === "ok"
        ? "ok"
        : /baix|abaixo/.test(a.eval) || r.tipo === "saturacao"
          ? "down"
          : "up";
  return {
    day: dayKey(new Date(r.medido_em)),
    tone: a.tone,
    mark,
    text: [a.value, a.eval].filter(Boolean).join(", "),
    rank: a.tone ? RANK[a.tone] : 0,
  };
}

/** O que vale para o dia (ou a semana): sempre o mais forte ou o mais fora do normal. */
export function worst(points: Point[]): Point | undefined {
  return points.slice().sort((a, b) => b.rank - a.rank)[0];
}

export function healthTimeline(
  sym: Sym[],
  vit: Vit[],
  from: string,
  to: string,
  height?: number | null,
): { step: 1 | 7 | 30; rows: Map<string, HealthRow> } {
  const { step, spans } = periodSpans(from, to);
  const points = new Map<string, Point[]>();
  const add = (k: string, p: Point) => points.set(k, [...(points.get(k) ?? []), p]);
  for (const r of sym) add(r.symptom, symPoint(r));
  for (const r of vit) add(r.tipo in VITAL_NAMES ? r.tipo : String(r.tipo), vitPoint(r, height));
  const rows = new Map<string, HealthRow>();
  for (const [key, list] of points)
    rows.set(key, {
      key,
      cells: spans.map((s) => {
        const l = list.filter((p) => p.day >= s.from && p.day <= s.to);
        const w = worst(l);
        return {
          ...s,
          n: l.length,
          tone: w?.tone ?? null,
          mark: w?.mark ?? null,
          text: w?.text ?? "sem anotação",
        };
      }),
    });
  return { step, rows };
}
