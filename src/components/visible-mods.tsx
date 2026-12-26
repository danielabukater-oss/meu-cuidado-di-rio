import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, UserRound } from "lucide-react";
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
    <div
      role="group"
      aria-label="Partes que aparecem"
      className="grid grid-cols-2 gap-2 letrao:grid-cols-1"
    >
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
            className={`press mod-${m.key} flex min-h-16 items-center gap-1.5 rounded-2xl border-2 p-2 text-left text-base font-bold leading-tight ${on ? "mod-solid mod-edge mod-icon" : "bg-card text-muted-foreground"}`}
          >
            <span
              aria-hidden
              className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${on ? "" : "mod-tint"}`}
            >
              {on ? <Check className="size-6" /> : <Icon className="mod-text size-6" />}
            </span>
            <span className="min-w-0 break-words">{m.title}</span>
          </button>
        );
      })}
    </div>
  );
}
