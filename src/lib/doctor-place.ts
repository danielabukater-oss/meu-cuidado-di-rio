// Cidade e estado do médico ficam no fim do endereço ("Rua das Flores, 10, Sorocaba - SP"): o
// endereço da consulta e do mapa sai completo e o banco não muda.
// Filtrar (várias opções) e organizar a lista. Funções puras, testadas em doctor-place.test.ts.

import { doctorKey } from "@/lib/appointments";
import { specialtyLabel, type DoctorOption } from "@/lib/doctors";

export const UFS =
  "AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO".split(" ");

export type Place = { street: string; city: string; uf: string };
const NOT_CITY =
  /\d|^(r|rua|av|avenida|al|alameda|travessa|praca|rodovia|estrada|hospital|clinica|posto|sala|bairro|centro)\b/;

/** `known`: cidades já usadas, para reconhecer "Rua X, Sorocaba" sem o estado. */
export function splitPlace(place: string | null, known: Pick<Place, "city" | "uf">[] = []): Place {
  const t = (place ?? "").trim();
  const m = /^(.*?)(?:\s*[-–/,]\s*|^)([A-Za-z]{2})$/.exec(t);
  const uf = m?.[2]?.toUpperCase() ?? "";
  if (m && UFS.includes(uf)) {
    const left = (m[1] ?? "").trim();
    const at = left.lastIndexOf(",");
    const last = left.slice(at + 1).trim();
    // "Rua das Flores - SP": rua não é cidade.
    if (!last || NOT_CITY.test(doctorKey(last))) return { street: left, city: "", uf };
    return { street: at < 0 ? "" : left.slice(0, at).trim(), city: last, uf };
  }
  const at = t.lastIndexOf(",");
  const last = doctorKey(t.slice(at + 1));
  const hit = last ? known.find((k) => k.city && doctorKey(k.city) === last) : undefined;
  return hit
    ? { street: at < 0 ? "" : t.slice(0, at).trim(), city: hit.city, uf: hit.uf }
    : { street: t, city: "", uf: "" };
}

export function joinPlace(p: Place): string {
  const end = [p.city.trim(), p.uf].filter(Boolean).join(" - ");
  return [p.street.trim().replace(/,$/, ""), end].filter(Boolean).join(", ");
}

/** Cidades já cadastradas, da mais usada para a menos usada. */
export function citiesOf(list: Pick<DoctorOption, "place">[]): { city: string; uf: string }[] {
  const m = new Map<string, { city: string; uf: string; n: number }>();
  for (const d of list) {
    const { city, uf } = splitPlace(d.place);
    if (!city) continue;
    const k = `${doctorKey(city)}|${uf}`;
    const had = m.get(k);
    if (had) had.n++;
    else m.set(k, { city, uf, n: 1 });
  }
  return [...m.values()].sort((a, b) => b.n - a.n || a.city.localeCompare(b.city, "pt-BR"));
}

export type By = "especialidade" | "cidade" | "uf";
export type Organize = "nome" | By;
export const BY_LABEL: Record<By, string> = {
  especialidade: "Especialidade",
  cidade: "Cidade",
  uf: "Estado (UF)",
};
const NONE: Record<By, string> = {
  especialidade: "Sem especialidade",
  cidade: "Sem cidade",
  uf: "Sem estado",
};
export type Picks = Record<By, string[]>;
export const NO_PICKS: Picks = { especialidade: [], cidade: [], uf: [] };

type Known = Pick<Place, "city" | "uf">[];
function valueOf(d: DoctorOption, by: By, known: Known): { key: string; label: string } {
  const p = splitPlace(d.place, known);
  const label =
    by === "especialidade"
      ? specialtyLabel(d.specialty)
      : by === "uf"
        ? p.uf
        : [p.city, p.city && p.uf].filter(Boolean).join(" - ");
  return { key: doctorKey(label), label: label || NONE[by] };
}

export type DoctorSection = { key: string; label: string; doctors: DoctorOption[] };

/** Grupos por especialidade, cidade ou estado; quem não tem fica no fim. */
export function sectionsBy(list: DoctorOption[], by: By): DoctorSection[] {
  const known = citiesOf(list);
  const m = new Map<string, DoctorSection>();
  for (const d of list) {
    const v = valueOf(d, by, known);
    const g = m.get(v.key) ?? { ...v, doctors: [] };
    g.doctors.push(d);
    m.set(v.key, g);
  }
  return [...m.values()].sort(
    (a, b) => Number(!a.key) - Number(!b.key) || a.label.localeCompare(b.label, "pt-BR"),
  );
}

/** Dentro do mesmo filtro soma (cardiologista OU pediatra); entre filtros, cruza (E em Sorocaba). */
export function filterDoctors(list: DoctorOption[], picks: Picks): DoctorOption[] {
  const known = citiesOf(list);
  return list.filter((d) =>
    (Object.keys(picks) as By[]).every(
      (by) => !picks[by].length || picks[by].includes(valueOf(d, by, known).key),
    ),
  );
}
