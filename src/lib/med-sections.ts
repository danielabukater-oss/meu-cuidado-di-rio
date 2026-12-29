// Cadastro de remédios em seções, montadas sozinhas pelas datas: Só quando precisar, Uso contínuo,
// uma por período (mesmo começo e mesmo fim) e, por último, Antigos (o fim já passou).
// Funções puras, testadas em src/test/med-sections.test.ts.

import { addDays } from "@/lib/med-schedule";

type Med = {
  name: string;
  frequency: { type: string } | null;
  start_date: string;
  end_date: string | null;
  active: boolean;
};
export type MedSection<T> = {
  key: string;
  kind: "precisar" | "continuo" | "periodo" | "antigos";
  title: string;
  /** Situação do período: "termina amanhã". */
  note: string;
  meds: T[];
};

/** "28/12 a 30/12"; com o ano quando não é o de hoje. */
export function periodText(start: string, end: string, today: string): string {
  const far = [start, end].some((d) => d.slice(0, 4) !== today.slice(0, 4));
  const br = (d: string) => {
    const [y, m, day] = d.split("-");
    return `${day}/${m}${far ? `/${y?.slice(2)}` : ""}`;
  };
  return start === end ? br(end) : `${br(start)} a ${br(end)}`;
}

const daysTo = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T12:00Z`) - Date.parse(`${from}T12:00Z`)) / 86400000);

function noteOf(start: string, end: string, today: string): string {
  if (start > today)
    return start === addDays(today, 1) ? "começa amanhã" : `começa em ${daysTo(today, start)} dias`;
  const n = daysTo(today, end);
  return n === 0 ? "termina hoje" : n === 1 ? "termina amanhã" : `faltam ${n} dias`;
}

export function medSections<T extends Med>(rows: T[], today: string): MedSection<T>[] {
  const need: T[] = [];
  const always: T[] = [];
  const old: T[] = [];
  const periods = new Map<string, T[]>();
  for (const r of rows) {
    if (!r.active || (r.end_date && r.end_date < today)) old.push(r);
    else if (r.frequency?.type === "as_needed") need.push(r);
    else if (!r.end_date) always.push(r);
    else {
      const k = `${r.end_date}|${r.start_date}`;
      periods.set(k, [...(periods.get(k) ?? []), r]);
    }
  }
  // O período que termina antes vem primeiro; nos antigos, o que terminou por último.
  const running = [...periods.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, meds]) => {
      const [end = "", start = ""] = k.split("|");
      return {
        key: k,
        kind: "periodo" as const,
        title: `De ${periodText(start, end, today)}`,
        note: noteOf(start, end, today),
        meds,
      };
    });
  old.sort((a, b) => (b.end_date ?? "").localeCompare(a.end_date ?? ""));
  return [
    {
      key: "precisar",
      kind: "precisar" as const,
      title: "Só quando precisar",
      note: "",
      meds: need,
    },
    { key: "continuo", kind: "continuo" as const, title: "Uso contínuo", note: "", meds: always },
    ...running,
    { key: "antigos", kind: "antigos" as const, title: "Antigos", note: "", meds: old },
  ].filter((s) => s.meds.length);
}
