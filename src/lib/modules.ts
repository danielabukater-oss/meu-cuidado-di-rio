import {
  Pill,
  HeartPulse,
  CalendarDays,
  FileSearch,
  Users,
  Footprints,
  Siren,
  Sunrise,
  type LucideIcon,
} from "lucide-react";

export type ModKey =
  | "remedios"
  | "como"
  | "consultas"
  | "exames"
  | "familia"
  | "atividades"
  | "rotina"
  | "sos"
  | "neutro";

export type Mod = {
  key: Exclude<ModKey, "neutro">;
  title: string;
  /** Frase curta que diz o que a pessoa encontra lá. */
  hint: string;
  icon: LucideIcon;
  /** Rota pronta; quando ausente, abre "Em breve". */
  to?: "/sos" | "/atividades" | "/remedios" | "/como-estou" | "/consultas" | "/familia" | "/exames";
};

// Mesma ordem, cor e ícone em todo o app.
export const MODS: Mod[] = [
  {
    key: "remedios",
    title: "Meus remédios",
    hint: "O que tomar e a que horas",
    icon: Pill,
    to: "/remedios",
  },
  {
    key: "como",
    title: "Como estou",
    hint: "Anotar dor, sono e pressão",
    icon: HeartPulse,
    to: "/como-estou",
  },
  {
    key: "consultas",
    title: "Minhas consultas",
    hint: "Datas, médicos e perguntas",
    icon: CalendarDays,
    to: "/consultas",
  },
  {
    key: "exames",
    title: "Entender meus exames",
    hint: "Foto ou PDF, explicado simples",
    icon: FileSearch,
    to: "/exames",
  },
  {
    key: "familia",
    title: "Rede de Apoio",
    hint: "Família, médicos e emergência",
    icon: Users,
    to: "/familia",
  },
  {
    key: "atividades",
    title: "Exercício e amigos",
    hint: "Caminhada, ginástica e encontros",
    icon: Footprints,
    to: "/atividades",
  },
  {
    key: "rotina",
    title: "Minha rotina",
    hint: "Água, sono e lembretes",
    icon: Sunrise,
  },
];

export const SOS_MOD: Mod = {
  key: "sos",
  title: "SOS",
  hint: "Pedir ajuda agora",
  icon: Siren,
  to: "/sos",
};

export function modByTitle(t?: string): Mod | undefined {
  if (!t) return undefined;
  const n = t.toLowerCase();
  return MODS.find(
    (m) =>
      m.title.toLowerCase() === n ||
      m.title.toLowerCase().includes(n) ||
      n.includes(m.title.toLowerCase().replace(/^(meus|minhas|minha) /, "")),
  );
}
