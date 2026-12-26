import { useState, type CSSProperties } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Plus } from "lucide-react";
import { BigButton, ErrorBox } from "@/components/big-ui";
import { MODS } from "@/lib/modules";
import { usePeople } from "@/lib/person-data";
import { MAX_EXTRA_PEOPLE } from "@/lib/person";
import { shortNames } from "@/lib/person-day";
import { profileQuery } from "@/lib/profile";
import { ALL_MODS, visibleFor, type ModId } from "@/lib/visible-mods";
import { useSaveVisibleMods, useVisibleMap } from "@/lib/visible-mods-data";

const SHORT: Partial<Record<ModId, string>> = {
  remedios: "Remédios",
  como: "Como estou",
  consultas: "Consultas",
  exames: "Exames",
  familia: "Rede de Apoio",
  atividades: "Exercício",
};
const FACE = [
  "bg-blue-100 text-blue-800",
  "bg-green-100 text-green-800",
  "bg-amber-100 text-amber-900",
  "bg-purple-100 text-purple-800",
];

/** Quem usa a conta (colunas) e o que cada um vê no app (linhas). Cada toque já salva. */
export function PeopleMatrix({ onOpen }: { onOpen: (who: string) => void }) {
  const { q, list } = usePeople();
  const { data: me } = useQuery(profileQuery);
  const { data: map } = useVisibleMap();
  const save = useSaveVisibleMods();
  const [err, setErr] = useState<string | null>(null);
  const names = shortNames(list.map((p) => p.name));
  const people = [
    { id: null as string | null, name: "Eu", full: me?.full_name ?? "Eu" },
    ...list.map((p, i) => ({ id: p.id as string | null, name: names[i] ?? p.name, full: p.name })),
  ];

  const many = people.length > 2;

  const flip = (id: string | null, k: ModId) => {
    setErr(null);
    const now = visibleFor(map ?? {}, id);
    const on = now.includes(k);
    if (on && now.length === 1) return setErr("Deixe pelo menos uma parte ligada.");
    const next = on
      ? now.filter((x) => x !== k)
      : ALL_MODS.filter((x) => x === k || now.includes(x));
    save(id, next).catch(() =>
      setErr("Não consegui salvar. Verifique a internet e tente de novo."),
    );
  };

  return (
    <section className="space-y-2 rounded-3xl border-2 bg-card p-3" aria-labelledby="matriz">
      <div className="px-1">
        <h2 id="matriz" className="text-xl font-bold leading-tight">
          O que cada pessoa vê
        </h2>
        <p className="text-base leading-snug text-muted-foreground">
          Toque para ligar ou desligar. No nome, abre o cadastro.
        </p>
      </div>
      <div
        className={`grid items-center gap-1 [grid-template-columns:var(--normal)] ${many ? "letrao:[grid-template-columns:var(--grande)]" : ""}`}
        style={
          {
            "--normal": `minmax(min-content, ${many ? 1.5 : 1.2}fr) repeat(${people.length}, minmax(0, 1fr))`,
            // Letra grande com 3 ou 4 pessoas: o nome da parte fica em cima dos botões dela.
            "--grande": `repeat(${people.length}, minmax(0, 1fr))`,
          } as CSSProperties
        }
      >
        <span className={many ? "letrao:hidden" : ""} />
        {people.map((p, i) => (
          <button
            key={p.id ?? "eu"}
            type="button"
            onClick={() => onOpen(p.id ?? "eu")}
            aria-label={`Abrir o cadastro de ${p.full}`}
            className="press flex min-w-0 flex-col items-center gap-0.5 rounded-xl py-1 text-base font-bold leading-tight"
          >
            <span
              aria-hidden
              className={`flex size-11 items-center justify-center rounded-full text-xl ${FACE[i % FACE.length]}`}
            >
              {p.full.trim().charAt(0).toUpperCase()}
            </span>
            <span className="max-w-full truncate text-primary underline underline-offset-2">
              {p.name}
            </span>
          </button>
        ))}
        {MODS.map((m) => (
          <div key={m.key} className="contents">
            <span
              className={`pl-1 text-base font-bold leading-tight ${many ? "letrao:col-span-full letrao:pt-2" : ""}`}
            >
              {SHORT[m.key] ?? m.title}
            </span>
            {people.map((p) => {
              const on = visibleFor(map ?? {}, p.id).includes(m.key);
              return (
                <button
                  key={p.id ?? "eu"}
                  type="button"
                  aria-pressed={on}
                  aria-label={`${SHORT[m.key] ?? m.title}: ${p.full}`}
                  onClick={() => flip(p.id, m.key)}
                  className={`press mod-${m.key} flex h-12 min-w-0 items-center justify-center rounded-xl border-2 ${on ? "mod-solid mod-edge" : "border-input bg-card"}`}
                >
                  {on ? <Check className="size-7" strokeWidth={3} aria-hidden /> : null}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {err ? <ErrorBox>{err}</ErrorBox> : null}
      {!q.error && q.isSuccess && list.length < MAX_EXTRA_PEOPLE ? (
        <BigButton className="min-h-14" onClick={() => onOpen("nova")}>
          <Plus aria-hidden /> Cadastrar pessoa
        </BigButton>
      ) : null}
    </section>
  );
}
