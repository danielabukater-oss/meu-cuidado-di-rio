// Situação do dia de cada pessoa da conta, para os cartões do Início. Função pura.
import { shortTime } from "@/lib/med-doses";
import { groupsForDay, nowKey, type DoseLog, type Medication } from "@/lib/med-schedule";

export type PersonDay = { kind: "late" | "next" | "done"; text: string };

/** null = nenhum remédio para hoje. */
export function personDay(meds: Medication[], logs: DoseLog[], now: Date): PersonDay | null {
  const groups = groupsForDay(meds, now, logs);
  if (!groups.length) return null;
  const open = groups.flatMap((g) =>
    g.items
      .filter((i) => i.status !== "taken" && i.status !== "skipped")
      .map(() => ({ at: g.scheduledFor, time: g.time })),
  );
  const late = open.filter((x) => x.at <= nowKey(now)).length;
  if (late) return { kind: "late", text: `${late} para tomar` };
  const next = [...open].sort((a, b) => a.at.localeCompare(b.at))[0];
  if (next) return { kind: "next", text: `Às ${shortTime(next.time)}` };
  return { kind: "done", text: "Em dia" };
}

/** Só o primeiro nome; o nome todo quando dois começam igual. */
export function shortNames(names: string[]): string[] {
  const first = names.map((n) => n.trim().split(/\s+/)[0] ?? n);
  return names.map((n, i) => {
    const f = first[i] ?? n;
    return first.filter((x) => x.toLowerCase() === f.toLowerCase()).length > 1 ? n.trim() : f;
  });
}
