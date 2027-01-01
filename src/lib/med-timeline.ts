// Gráfico do histórico de remédios: uma faixa por remédio, ao longo do tempo. Função pura.
import type { DoseEntry } from "@/lib/med-doses";
import { addDays } from "@/lib/med-schedule";

/** all = tomou tudo; part = parte; none = não tomou ou não respondeu; open = hoje, falta responder. */
export type CellKind = "all" | "part" | "none" | "open" | "empty";
export type TimeCell = { from: string; to: string; taken: number; total: number; kind: CellKind };
export type TimeRow = {
  medId: string;
  name: string;
  dosage: string;
  taken: number;
  total: number;
  /** "Só quando precisar": não há previsto; vale quantas vezes tomou. */
  asNeeded: boolean;
  /** Vezes "só quando precisar" de um remédio que também tem horário. */
  extra: number;
  cells: TimeCell[];
};
export type Timeline = {
  /** Dias em cada pedaço: 1 (dia), 7 (semana) ou 30 (mês). */
  step: 1 | 7 | 30;
  rows: TimeRow[];
};

/** Até 31 dias, um pedaço por dia; até uns 6 meses, por semana; mais que isso, por mês. */
export function periodSpans(
  from: string,
  to: string,
): { step: 1 | 7 | 30; spans: { from: string; to: string }[] } {
  const days: string[] = [];
  for (let d = from; d <= to && days.length < 3700; d = addDays(d, 1)) days.push(d);
  const step = days.length <= 31 ? 1 : days.length <= 184 ? 7 : 30;
  // Os pedaços terminam no último dia: o mais recente está sempre completo.
  const spans: { from: string; to: string }[] = [];
  for (let end = days.length; end > 0; end -= step)
    spans.unshift({ from: days[Math.max(0, end - step)]!, to: days[end - 1]! });
  return { step, spans };
}

export function timeline(doses: DoseEntry[], from: string, to: string): Timeline {
  const { step, spans } = periodSpans(from, to);

  const byMed = new Map<string, DoseEntry[]>();
  for (const d of doses) {
    if (d.future || (d.asNeeded && d.state !== "taken")) continue;
    byMed.set(d.medId, [...(byMed.get(d.medId) ?? []), d]);
  }
  const rows = [...byMed.values()].map((every) => {
    // Só conta o que já tem resultado: a dose de hoje ainda aberta não é falta.
    const list = every.filter((d) => d.state !== "pending");
    const open = new Set(every.filter((d) => d.state === "pending").map((d) => d.date));
    const cells = spans.map((s) => {
      const l = list.filter((d) => d.date >= s.from && d.date <= s.to);
      const taken = l.filter((d) => d.state === "taken").length;
      const kind: CellKind =
        step === 1 && open.has(s.from)
          ? "open"
          : !l.length
            ? "empty"
            : taken === l.length
              ? "all"
              : taken
                ? "part"
                : "none";
      return { ...s, taken, total: l.length, kind };
    });
    const asNeeded = every.every((d) => d.asNeeded);
    const planned = asNeeded ? list : list.filter((d) => !d.asNeeded);
    return {
      medId: every[0]!.medId,
      name: every[0]!.name,
      dosage: every[0]!.dosage,
      taken: planned.filter((d) => d.state === "taken").length,
      total: planned.length,
      asNeeded,
      extra: list.length - planned.length,
      cells,
    };
  });
  return { step, rows: rows.sort((a, b) => a.name.localeCompare(b.name, "pt-BR")) };
}
