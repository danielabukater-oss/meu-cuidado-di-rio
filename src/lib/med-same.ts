// O mesmo remédio cadastrado mais de uma vez (ex.: uma com horário e outra "só quando precisar",
// ou com erro de digitação) aparece como um só no Histórico e no PDF. O cadastro não muda.
// Na dúvida, fica separado: juntar dois remédios diferentes é pior que mostrar um repetido.
import type { DoseEntry } from "./med-doses";
import { DRUGS } from "./voice-drugs";
import { distance, sound } from "./voice-fuzzy";

type Med = { id: string; name: string; dosage: string; pills: number; active?: boolean };

const plain = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/(\d),(\d)/g, "$1.$2");

const words = (name: string) =>
  plain(name)
    .replace(/(\d)([a-z])/g, "$1 $2")
    .split(/[^a-z0-9.]+/)
    .filter((w) => w && w !== "." && !["de", "do", "da", "e"].includes(w));

/** Uma letra a mais, a menos, trocada ou fora de ordem. */
function typo(a: string, b: string): boolean {
  if (distance(a, b) <= 1) return true;
  if (a.length !== b.length) return false;
  const diff = [...a].flatMap((c, i) => (c === b[i] ? [] : [i]));
  const [i = 0, j = 0] = diff;
  return diff.length === 2 && j === i + 1 && a[i] === b[j] && a[j] === b[i];
}

function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  // Número e palavra curta ("B", "D3") precisam ser iguais.
  if (Math.min(a.length, b.length) < 5 || /\d/.test(a + b)) return false;
  // Dois remédios que existem nunca são erro de digitação um do outro.
  if (DRUGS.includes(a) && DRUGS.includes(b)) return false;
  return sound(a) === sound(b) || typo(a, b);
}

export function sameName(a: string, b: string): boolean {
  const x = words(a);
  const y = words(b);
  if (!x.length || !y.length) return false;
  if (x.join("") === y.join("")) return true;
  return x.length === y.length && x.every((w, i) => sameWord(w, y[i] ?? ""));
}

const doseKey = (m: Med) =>
  `${plain(m.dosage)
    .replace(/miligramas?/g, "mg")
    .replace(/mililitros?/g, "ml")
    .replace(/\b(?:gotas?|gts?)\b|(?<=\d)(?:gotas?|gts?)\b/g, "gota")
    .replace(/\b(?:comprimidos?|comp|cp)\b/g, "cp")
    .replace(/\s+/g, "")}|${Number(m.pills) || 1}`;

export type MedGroup = { key: string; name: string; dosage: string; ids: string[] };

/** Junta nome igual (ou com erro de digitação) e dose igual. Dose diferente = outro remédio. */
export function groupMeds(meds: Med[]): MedGroup[] {
  const groups: Med[][] = [];
  for (const m of meds) {
    const g = groups.find((l) => doseKey(l[0]!) === doseKey(m) && sameName(l[0]!.name, m.name));
    if (g) g.push(m);
    else groups.push([m]);
  }
  return groups.map((l) => {
    // O nome escrito certo; se o app não conhece nenhum, o do cadastro em uso.
    const best =
      l.find((m) => words(m.name).some((w) => DRUGS.includes(w))) ??
      l.find((m) => m.active) ??
      l[0]!;
    return { key: l[0]!.id, name: best.name, dosage: best.dosage, ids: l.map((m) => m.id) };
  });
}

/** Para gráfico e PDF: as doses do mesmo remédio ficam com um nome e um código só. */
export function mergeDoses(doses: DoseEntry[], groups: MedGroup[]): DoseEntry[] {
  const of = new Map(groups.flatMap((g) => g.ids.map((id) => [id, g] as const)));
  return doses.map((d) => {
    const g = of.get(d.medId);
    return g ? { ...d, medId: g.key, name: g.name } : d;
  });
}
