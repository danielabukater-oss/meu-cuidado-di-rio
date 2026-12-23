// Médicos cadastrados: aparecem para escolher na hora de agendar. Funções puras.
import { doctorKey, type Appt } from "@/lib/appointments";
import type { Values } from "@/lib/voice-review";

export type Doctor = {
  id: string;
  name: string;
  specialty: string | null;
  place: string | null;
  phone: string | null;
};
/** `id` vazio: veio de uma consulta antiga e ainda não está no cadastro. */
export type DoctorOption = Doctor;

/** Cadastro + médicos das consultas já feitas, sem repetir, em ordem de nome. */
export function doctorOptions(saved: Doctor[], appts: Appt[]): DoctorOption[] {
  const m = new Map<string, DoctorOption>();
  for (const d of saved) m.set(doctorKey(d.name) || d.name, d);
  // Da mais nova para a mais antiga: vale o endereço mais recente.
  for (const a of [...appts].sort((x, y) => y.starts_at.localeCompare(x.starts_at))) {
    const k = doctorKey(a.doctor);
    if (!k) continue;
    const had = m.get(k);
    if (!had)
      m.set(k, {
        id: "",
        name: a.doctor,
        specialty: a.specialty ?? null,
        place: a.place ?? null,
        phone: null,
      });
    else if (!had.id && (!had.specialty || !had.place))
      m.set(k, {
        ...had,
        specialty: had.specialty ?? a.specialty ?? null,
        place: had.place ?? a.place ?? null,
      });
  }
  return [...m.values()].sort((a, b) =>
    doctorKey(a.name).localeCompare(doctorKey(b.name), "pt-BR"),
  );
}

/** "doutor Carlos" encontra "Dr. Carlos Silva", quando só há um Carlos. */
export function findDoctor(name: string, list: DoctorOption[]): DoctorOption | undefined {
  const k = doctorKey(name);
  if (!k) return undefined;
  const exact = list.find((d) => doctorKey(d.name) === k);
  if (exact) return exact;
  const near = list.filter((d) => {
    const w = doctorKey(d.name).split(" ");
    return k.split(" ").every((x) => w.includes(x));
  });
  return near.length === 1 ? near[0] : undefined;
}

/** Completa o que a voz entendeu com o cadastro ("marcar o cardiologista" → Dr. Carlos). */
export function withDoctor(v: Values, list: DoctorOption[]): Values {
  const name = typeof v["doctor"] === "string" ? v["doctor"] : "";
  const spec = typeof v["specialty"] === "string" ? v["specialty"] : "";
  let d = name ? findDoctor(name, list) : undefined;
  if (!d && spec && (!name || name === spec)) {
    const same = list.filter((x) => doctorKey(x.specialty ?? "") === doctorKey(spec));
    if (same.length === 1) d = same[0];
  }
  if (!d) return v;
  return {
    ...(d.specialty ? { specialty: d.specialty } : {}),
    ...(d.place ? { place: d.place } : {}),
    ...v,
    doctor: d.name,
  };
}
