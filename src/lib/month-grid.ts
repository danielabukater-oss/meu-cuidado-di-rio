// Calendário do mês para os PDFs: uma linha por remédio (ou sintoma, medição) e uma coluna por dia.
// Funções puras; o desenho fica em report-files.ts (bloco "grid").
import { summarize, type DoseEntry } from "@/lib/med-doses";
import { VITAL_NAMES } from "@/lib/health-history";
import { symPoint, vitPoint, worst, type HealthMark } from "@/lib/health-timeline";
import type { GridCell, PdfBlock } from "@/lib/report-files";
import type { VitalReading } from "@/lib/native-health";
import type { SymRow } from "@/lib/symptom-report";

type Grid = Extract<PdfBlock, { kind: "grid" }>;
const pad = (n: number) => String(n).padStart(2, "0");
const MONTHS =
  "Janeiro Fevereiro Março Abril Maio Junho Julho Agosto Setembro Outubro Novembro Dezembro".split(
    " ",
  );

/** Meses entre dois dias, do mais antigo ao mais novo ("2026-11", "2026-12"). */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let [y = 2000, m = 1] = from.split("-").map(Number);
  while (`${y}-${pad(m)}` <= to.slice(0, 7) && out.length < 120) {
    out.push(`${y}-${pad(m)}`);
    if (++m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}
export const monthTitle = (ym: string) =>
  `${MONTHS[Number(ym.slice(5, 7)) - 1] ?? ym} de ${ym.slice(0, 4)}`;

/** Dias do mês com a inicial do dia da semana. */
function daysOf(ym: string): { key: string; n: number; week: string }[] {
  const [y = 2000, m = 1] = ym.split("-").map(Number);
  const total = new Date(y, m, 0).getDate();
  return Array.from({ length: total }, (_, i) => ({
    key: `${ym}-${pad(i + 1)}`,
    n: i + 1,
    week: "DSTQQSS"[new Date(y, m - 1, i + 1).getDay()] ?? "",
  }));
}

function medCell(l: DoseEntry[]): GridCell {
  if (!l.length) return { c: "gray" };
  if (l.some((d) => d.state === "pending")) return { c: "open" };
  const taken = l.filter((d) => d.state === "taken").length;
  if (taken === l.length) return { c: "green", mark: "check" };
  if (taken) return { c: "yellow", mark: "minus" };
  return l.some((d) => d.state === "skipped") ? { c: "red", mark: "x" } : { c: "white", text: "?" };
}

export const MED_LEGEND: [GridCell, string][] = [
  [{ c: "green", mark: "check" }, "Tomou tudo"],
  [{ c: "yellow", mark: "minus" }, "Tomou parte"],
  [{ c: "red", mark: "x" }, "Não tomou"],
  [{ c: "white", text: "?" }, "Sem registro (ninguém respondeu)"],
  [{ c: "gray" }, "Sem dose no dia"],
  [{ c: "open" }, "Hoje, falta responder"],
];

/** Um mês dos remédios. Dias fora do período escolhido ficam em branco. */
export function medMonth(doses: DoseEntry[], ym: string, from: string, to: string): Grid {
  const days = daysOf(ym);
  const inMonth = doses.filter((d) => d.date.startsWith(ym) && !d.future);
  const byMed = new Map<string, DoseEntry[]>();
  for (const d of inMonth) byMed.set(d.medId, [...(byMed.get(d.medId) ?? []), d]);
  return {
    kind: "grid",
    days: days.map((d) => ({ n: d.n, week: d.week })),
    right: "Tomou",
    rows: [...byMed.values()]
      .sort((a, b) => a[0]!.name.localeCompare(b[0]!.name, "pt-BR"))
      .map((l) => {
        const s = summarize(l);
        const first = l[0]!;
        const asNeeded = l.every((d) => d.asNeeded);
        return {
          label: `${first.name} ${asNeeded ? "(se precisar)" : first.dosage}`,
          right: asNeeded
            ? `${l.filter((d) => d.state === "taken").length}x`
            : `${s.taken} de ${s.expected}${s.extra ? ` +${s.extra}` : ""}`,
          cells: days.map((d) =>
            d.key < from || d.key > to ? null : medCell(l.filter((x) => x.date === d.key)),
          ),
        };
      }),
  };
}

type Sym = Pick<SymRow, "symptom" | "intensity" | "logged_at">;
type Vit = Pick<VitalReading, "tipo" | "valor" | "valor2" | "unidade" | "medido_em">;
const markOf = (m: HealthMark): Pick<GridCell, "mark" | "text"> =>
  typeof m === "number"
    ? { text: String(m) }
    : m === "ok"
      ? { mark: "check" }
      : m === "dot"
        ? { text: "•" }
        : { mark: m };
const TONE = { ok: "green", warn: "yellow", bad: "red" } as const;

export const HEALTH_LEGEND: [GridCell, string][] = [
  [{ c: "green", mark: "check" }, "Normal ou fraco"],
  [{ c: "yellow", mark: "up" }, "Atenção"],
  [{ c: "red", mark: "up" }, "Fora do normal ou forte"],
  [{ c: "blue", text: "•" }, "Só anotado"],
  [{ c: "gray" }, "Sem registro"],
];
export const HEALTH_NOTE =
  "Nos sintomas, o número é a força (0 a 5). Nas medições, a seta diz se ficou acima ou abaixo do normal. Vale o pior do dia.";
export const BLANK_NOTE = "Dias sem quadradinho estão fora do período escolhido.";

/** Um mês de sintomas e medições. */
export function healthMonth(sym: Sym[], vit: Vit[], ym: string, from: string, to: string): Grid {
  const days = daysOf(ym);
  const rows = new Map<string, { label: string; points: ReturnType<typeof symPoint>[] }>();
  const add = (k: string, label: string, p: ReturnType<typeof symPoint>) => {
    if (!p.day.startsWith(ym) || p.day < from || p.day > to) return;
    rows.set(k, { label, points: [...(rows.get(k)?.points ?? []), p] });
  };
  for (const r of sym) add(`s:${r.symptom}`, r.symptom, symPoint(r));
  for (const r of vit)
    add(`v:${r.tipo}`, (VITAL_NAMES as Record<string, string>)[r.tipo] ?? r.tipo, vitPoint(r));
  return {
    kind: "grid",
    days: days.map((d) => ({ n: d.n, week: d.week })),
    right: "Dias",
    rows: [...rows.values()].map((r) => ({
      label: r.label,
      right: String(new Set(r.points.map((p) => p.day)).size),
      cells: days.map((d): GridCell | null => {
        if (d.key < from || d.key > to) return null;
        const w = worst(r.points.filter((p) => p.day === d.key));
        return w ? { c: w.tone ? TONE[w.tone] : "blue", ...markOf(w.mark) } : { c: "gray" };
      }),
    })),
  };
}

/** Resumo por mês de cada medição: quantas, média, menor e maior. */
export function vitalMonths(vit: Vit[], months: string[]): (string | number)[][] {
  const br = (n: number, d: number) => n.toFixed(d).replace(".", ",").replace(/,0$/, "");
  return months.flatMap((ym) => {
    const l = vit.filter((v) => {
      const d = new Date(v.medido_em);
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}` === ym;
    });
    return [...new Set(l.map((v) => v.tipo))].map((k) => {
      const x = l.filter((v) => v.tipo === k).sort((a, b) => a.valor - b.valor);
      const dec = k === "peso" || k === "temperatura" ? 1 : 0;
      const two = x.every((v) => v.valor2 != null);
      const show = (v: Vit) =>
        two ? `${br(v.valor, 0)}/${br(v.valor2 ?? 0, 0)}` : br(v.valor, dec);
      const avg = (f: (v: Vit) => number) => x.reduce((a, v) => a + f(v), 0) / x.length;
      return [
        monthTitle(ym),
        `${(VITAL_NAMES as Record<string, string>)[k] ?? k} (${x[0]!.unidade})`,
        x.length,
        two
          ? `${br(
              avg((v) => v.valor),
              0,
            )}/${br(
              avg((v) => v.valor2 ?? 0),
              0,
            )}`
          : br(
              avg((v) => v.valor),
              dec,
            ),
        show(x[0]!),
        show(x[x.length - 1]!),
      ];
    });
  });
}
