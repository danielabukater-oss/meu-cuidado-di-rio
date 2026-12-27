import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Pencil, Plus, Trash2, UserRound, Users, X } from "lucide-react";
import { BigButton, ErrorBox, Field, Success } from "@/components/big-ui";
import { useNow } from "@/components/med-ui";
import { isMissing, useList, useSave } from "@/lib/db";
import { toMedication, useMeds, type MedRow } from "@/lib/meds-data";
import { personDay, shortNames } from "@/lib/person-day";
import { usePeople } from "@/lib/person-data";
import { sharedAccount } from "@/lib/shared-account";
import { logEvent } from "@/lib/logger";
import { titularQuery } from "@/lib/profile";
import {
  MAX_EXTRA_PEOPLE,
  activePersonId,
  personLabel,
  peopleOn,
  setActivePerson,
  setPeopleOn,
  usePersonKey,
  type Person,
} from "@/lib/person";

/**
 * Fica na casca do app: liga o recurso quando o banco já tem a tabela people e volta para a
 * titular se a pessoa escolhida foi apagada.
 */
export function PeopleProbe() {
  const { q } = usePeople();
  useEffect(() => {
    if (q.error) {
      if (isMissing(q.error)) setPeopleOn(false);
      return;
    }
    if (!q.data) return;
    setPeopleOn(true);
    const id = activePersonId();
    if (id && !q.data.some((p) => p.id === id)) setActivePerson(null);
  }, [q.data, q.error]);
  return null;
}

/** "De quem?": todas as pessoas da conta lado a lado, com a situação de hoje; tocar troca. */
export function PersonSwitcher() {
  usePersonKey();
  const { list } = usePeople();
  if (!peopleOn() || !list.length) return null;
  return <PersonCards list={list} />;
}

const DAY_ICON = { late: "⚠️", next: "⏰", done: "✅" } as const;

function PersonCards({ list }: { list: Person[] }) {
  const now = useNow();
  const { data: me } = useQuery(titularQuery());
  const meds = useList<MedRow & { person_id: string | null }>("medications", {
    order: "name",
    ascending: true,
    everyone: true,
  });
  const { logs } = useMeds(1);
  const id = activePersonId();
  const all = [
    { id: null as string | null, name: me?.full_name || "Eu", rel: sharedAccount() ? "" : "Eu" },
    ...list.map((p) => ({ id: p.id as string | null, name: p.name, rel: p.relation ?? "" })),
  ];
  const names = shortNames(all.map((p) => p.name));
  return (
    <div
      role="group"
      aria-label="De quem você quer ver"
      className={`grid gap-2 letrao:grid-cols-2 ${all.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}
    >
      {all.map((p, i) => {
        const on = p.id === (id ?? null);
        const day = personDay(
          (meds.data ?? [])
            .filter((m) => m.active && (m.person_id ?? null) === p.id)
            .map(toMedication),
          logs,
          now,
        );
        return (
          <button
            key={p.id ?? "eu"}
            type="button"
            aria-pressed={on}
            onClick={() => {
              setActivePerson(p.id);
              void logEvent("info", "Ação: trocou a pessoa");
            }}
            className={`press flex min-h-20 min-w-0 flex-col items-center justify-center rounded-2xl border-2 px-1 py-2 text-center leading-tight ${on ? "border-primary bg-primary text-primary-foreground" : day?.kind === "late" ? "border-yellow-500 bg-yellow-50" : "bg-card"}`}
          >
            <span className="flex max-w-full items-center gap-1 text-lg font-bold">
              {on ? <Check className="size-5 shrink-0" aria-hidden /> : null}
              <span className="min-w-0 break-words">{names[i]}</span>
            </span>
            {day ? (
              <span className="text-base">
                <span aria-hidden>{DAY_ICON[day.kind]}</span> {day.text}
              </span>
            ) : p.rel ? (
              <span className="text-base">{p.rel}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
