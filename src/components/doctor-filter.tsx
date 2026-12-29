import { useState } from "react";
import { ArrowDownAZ, Check, ListFilter, X } from "lucide-react";
import {
  BY_LABEL,
  NO_PICKS,
  sectionsBy,
  type By,
  type Organize,
  type Picks,
} from "@/lib/doctor-place";
import type { DoctorOption } from "@/lib/doctors";

const KEY = "cuidar-medicos-organizar";
const BYS: By[] = ["especialidade", "cidade", "uf"];
const ORGANIZE: Record<Organize, string> = {
  nome: "Nome",
  especialidade: "Especialidade",
  cidade: "Cidade",
  uf: "Estado",
};

/** Como a lista está organizada; o aparelho lembra. */
export function useOrganize(): [Organize, (o: Organize) => void] {
  const [by, setBy] = useState<Organize>(() => {
    try {
      const v = localStorage.getItem(KEY);
      return v && v in ORGANIZE ? (v as Organize) : "nome";
    } catch {
      return "nome";
    }
  });
  return [
    by,
    (o) => {
      setBy(o);
      try {
        localStorage.setItem(KEY, o);
      } catch {
        /* sem memória no aparelho: só não lembra */
      }
    },
  ];
}

const tool = (on: boolean) =>
  `press flex min-h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-full border-2 px-3 text-base font-bold leading-tight ${on ? "mod-tint mod-edge" : "bg-card"}`;
const chip = (on: boolean) =>
  `press flex min-h-12 items-center gap-1 rounded-full border-2 px-3 text-left text-base font-bold leading-tight ${on ? "mod-solid mod-edge" : "bg-card"}`;

/** Dois botões lado a lado: Filtrar (várias opções) e Organizar. Um painel aberto por vez. */
export function DoctorFilter({
  list,
  picks,
  onPicks,
  by,
  onBy,
}: {
  list: DoctorOption[];
  picks: Picks;
  onPicks: (p: Picks) => void;
  by: Organize;
  onBy: (o: Organize) => void;
}) {
  const [open, setOpen] = useState<"filtrar" | "organizar" | null>(null);
  const n = BYS.reduce((t, b) => t + picks[b].length, 0);
  // Só o que existe no cadastro vira opção.
  const groups = BYS.map((b) => ({ b, options: sectionsBy(list, b) })).filter((g) =>
    g.options.some((o) => o.key),
  );
  const noCity = !groups.some((g) => g.b !== "especialidade");
  const flip = (b: By, key: string) =>
    onPicks({
      ...picks,
      [b]: picks[b].includes(key) ? picks[b].filter((x) => x !== key) : [...picks[b], key],
    });
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <button
          type="button"
          aria-expanded={open === "filtrar"}
          className={tool(n > 0 || open === "filtrar")}
          onClick={() => setOpen(open === "filtrar" ? null : "filtrar")}
        >
          <ListFilter className="size-5 shrink-0" aria-hidden /> Filtrar{n ? ` (${n})` : ""}
        </button>
        <button
          type="button"
          aria-expanded={open === "organizar"}
          className={tool(by !== "nome" || open === "organizar")}
          onClick={() => setOpen(open === "organizar" ? null : "organizar")}
        >
          <ArrowDownAZ className="size-5 shrink-0" aria-hidden /> Organizar
        </button>
      </div>
      {open ? (
        <div className="space-y-3 rounded-2xl border-2 bg-card p-3">
          {open === "filtrar" ? (
            <>
              {groups.map((g) => (
                <div key={g.b} role="group" aria-label={BY_LABEL[g.b]} className="space-y-2">
                  <p className="text-base font-bold">{BY_LABEL[g.b]}</p>
                  <div className="flex flex-wrap gap-2">
                    {g.options.map((o) => {
                      const on = picks[g.b].includes(o.key);
                      return (
                        <button
                          key={o.key}
                          type="button"
                          aria-pressed={on}
                          className={chip(on)}
                          onClick={() => flip(g.b, o.key)}
                        >
                          {on ? <Check className="size-5 shrink-0" aria-hidden /> : null}
                          <span className="min-w-0 break-words">
                            {o.label} ({o.doctors.length})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              {n ? (
                <button
                  type="button"
                  className="press flex min-h-12 w-full items-center justify-center gap-2 text-base font-bold underline"
                  onClick={() => onPicks(NO_PICKS)}
                >
                  <X className="size-5" aria-hidden /> Limpar filtros
                </button>
              ) : null}
            </>
          ) : (
            <div role="group" aria-label="Organizar por" className="space-y-2">
              <p className="text-base font-bold">Organizar por</p>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(ORGANIZE) as Organize[]).map((o) => (
                  <button
                    key={o}
                    type="button"
                    aria-pressed={by === o}
                    className={chip(by === o)}
                    onClick={() => onBy(by === o ? "nome" : o)}
                  >
                    {by === o ? <Check className="size-5 shrink-0" aria-hidden /> : null}
                    {ORGANIZE[o]}
                  </button>
                ))}
              </div>
            </div>
          )}
          {noCity ? (
            <p className="text-base">
              Para usar cidade e estado, toque no lápis do médico e coloque a cidade.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
