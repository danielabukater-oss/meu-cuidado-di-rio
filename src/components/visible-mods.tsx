import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, LayoutGrid, UserRound } from "lucide-react";
import { BigButton, ErrorBox, Success } from "@/components/big-ui";
import { MODS } from "@/lib/modules";
import { usePeople } from "@/lib/person-data";
import { personLabel, peopleOn, usePersonKey } from "@/lib/person";
import { profileQuery } from "@/lib/profile";
import { ALL_MODS, visibleFor, type ModId } from "@/lib/visible-mods";
import { useSaveVisibleMods, useVisibleMap } from "@/lib/visible-mods-data";

/** Botões grandes para ligar/desligar cada parte do app (pelo menos uma fica ligada). */
export function ModsPicker({
  value,
  onChange,
}: {
  value: ModId[];
  onChange: (v: ModId[]) => void;
}) {
  return (
    <div role="group" aria-label="Partes que aparecem" className="grid grid-cols-2 gap-2">
      {MODS.map((m) => {
        const on = value.includes(m.key);
        const Icon = m.icon;
        return (
          <button
            key={m.key}
            type="button"
            aria-pressed={on}
            onClick={() => {
              if (on && value.length === 1) return; // não deixa ficar sem nenhuma
              onChange(
                on
                  ? value.filter((k) => k !== m.key)
                  : ALL_MODS.filter((k) => k === m.key || value.includes(k)),
              );
            }}
            className={`press mod-${m.key} flex min-h-20 items-center gap-2 rounded-2xl border-2 p-2 text-left text-lg font-bold leading-tight ${on ? "mod-solid mod-edge mod-icon" : "bg-card text-muted-foreground"}`}
          >
            <span
              aria-hidden
              className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${on ? "" : "mod-tint"}`}
            >
              {on ? <Check className="size-7" /> : <Icon className="mod-text size-7" />}
            </span>
            <span className="min-w-0">{m.title}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Perfil → App e conta: escolher, para cada pessoa da conta, as partes que aparecem. */
export function VisibleModsSettings() {
  usePersonKey();
  const { list } = usePeople();
  const { data: me } = useQuery(profileQuery);
  const map = useVisibleMap();
  const save = useSaveVisibleMods();
  const people = peopleOn() ? list : [];
  const [who, setWho] = useState<string | null>(null);
  const [value, setValue] = useState<ModId[]>(() => visibleFor(map.data ?? {}, null));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  // Ao trocar a pessoa (ou chegar o que está salvo), mostra a escolha dela.
  useEffect(() => {
    setValue(visibleFor(map.data ?? {}, who));
  }, [who, map.data]);

  const whoName =
    who === null
      ? personLabel(null, me?.full_name)
      : (people.find((p) => p.id === who)?.name ?? "");

  const salvar = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await save(who, value);
      setMsg({
        ok: true,
        t:
          value.length === ALL_MODS.length
            ? `Pronto! ${whoName} vê todas as partes do app.`
            : `Pronto! ${whoName} vê só: ${MODS.filter((m) => value.includes(m.key))
                .map((m) => m.title)
                .join(", ")}.`,
      });
    } catch {
      setMsg({ ok: false, t: "Não consegui salvar. Verifique a internet e tente de novo." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-4 rounded-2xl border-2 bg-card p-4">
      <h2 className="flex items-center gap-2 text-2xl font-bold [&_svg]:size-8">
        <LayoutGrid aria-hidden /> Partes que aparecem
      </h2>
      <p className="text-lg">
        Escolha o que cada pessoa vê no app. O que ficar desligado some da tela inicial, da barra de
        baixo e dos relatórios dela.
      </p>
      {people.length ? (
        <fieldset className="space-y-2">
          <legend className="text-lg font-bold">Para quem?</legend>
          <div className="flex flex-wrap gap-2">
            {[{ id: null as string | null, name: personLabel(null, me?.full_name) }, ...people].map(
              (p) => {
                const on = p.id === who;
                return (
                  <button
                    key={p.id ?? "eu"}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      setMsg(null);
                      setWho(p.id);
                    }}
                    className={`press flex min-h-12 items-center gap-2 rounded-full border-2 px-4 text-lg font-bold ${on ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`}
                  >
                    {on ? (
                      <Check className="size-5" aria-hidden />
                    ) : (
                      <UserRound className="size-5" aria-hidden />
                    )}
                    {p.name}
                  </button>
                );
              },
            )}
          </div>
        </fieldset>
      ) : null}
      <ModsPicker
        value={value}
        onChange={(v) => {
          setMsg(null);
          setValue(v);
        }}
      />
      <BigButton
        type="button"
        variant="outline"
        onClick={() => {
          setMsg(null);
          setValue([...ALL_MODS]);
        }}
        disabled={value.length === ALL_MODS.length}
      >
        Mostrar todas
      </BigButton>
      {msg ? msg.ok ? <Success>{msg.t}</Success> : <ErrorBox>{msg.t}</ErrorBox> : null}
      <BigButton type="button" loading={busy} onClick={() => void salvar()}>
        <Check aria-hidden /> Salvar para {whoName}
      </BigButton>
    </section>
  );
}
