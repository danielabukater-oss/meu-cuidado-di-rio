import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Pencil, Plus, Trash2, UserRound, Users, X } from "lucide-react";
import { BigButton, ErrorBox, Field, Success } from "@/components/big-ui";
import { useNow } from "@/components/med-ui";
import { isMissing, useList, useSave } from "@/lib/db";
import { toMedication, useMeds, type MedRow } from "@/lib/meds-data";
import { personDay, shortNames } from "@/lib/person-day";
import { usePeople } from "@/lib/person-data";
import { logEvent } from "@/lib/logger";
import { profileQuery } from "@/lib/profile";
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
  const { data: me } = useQuery(profileQuery);
  const meds = useList<MedRow & { person_id: string | null }>("medications", {
    order: "name",
    ascending: true,
    everyone: true,
  });
  const { logs } = useMeds(1);
  const id = activePersonId();
  const all = [
    { id: null as string | null, name: me?.full_name || "Eu", rel: "Eu" },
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

const RELATIONS = [
  "Filho",
  "Filha",
  "Mãe",
  "Pai",
  "Esposa",
  "Marido",
  "Neto",
  "Neta",
  "Irmão",
  "Irmã",
];
const chip = (on: boolean) =>
  `press min-h-12 rounded-xl border-2 px-1 text-base font-bold ${on ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`;

type Draft = {
  name: string;
  relation: string;
  birth_date: string;
  blood_type: Person["blood_type"];
  rh: Person["rh"];
  height: string;
};
const draftOf = (p?: Person): Draft => ({
  name: p?.name ?? "",
  relation: p?.relation ?? "",
  birth_date: p?.birth_date ?? "",
  blood_type: p?.blood_type ?? null,
  rh: p?.rh ?? null,
  height: p?.height_cm ? String(p.height_cm / 100).replace(".", ",") : "",
});
const ageOf = (b: string | null) =>
  b ? Math.floor((Date.now() - new Date(b).getTime()) / 31557600000) : null;

function PersonForm({
  initial,
  onSave,
  onCancel,
  saving,
}: {
  initial?: Person | undefined;
  onSave: (d: Draft) => void;
  onCancel: () => void;
  saving: boolean;
}) {
  const [d, setD] = useState<Draft>(draftOf(initial));
  const set = (p: Partial<Draft>) => setD({ ...d, ...p });
  return (
    <div className="space-y-4">
      <Field
        id="p-name"
        label="Nome"
        value={d.name}
        onChange={(e) => set({ name: e.target.value })}
      />
      <fieldset className="space-y-2">
        <legend className="text-lg font-bold">Quem é para você?</legend>
        <div className="grid grid-cols-5 gap-1.5 letrao:grid-cols-3">
          {RELATIONS.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={d.relation === r}
              className={chip(d.relation === r)}
              onClick={() => set({ relation: d.relation === r ? "" : r })}
            >
              {r}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <Field
          id="p-birth"
          type="date"
          label="Nascimento"
          value={d.birth_date}
          onChange={(e) => set({ birth_date: e.target.value })}
        />
        <Field
          id="p-height"
          inputMode="decimal"
          label="Altura (m)"
          placeholder="Ex.: 1,40"
          value={d.height}
          onChange={(e) => set({ height: e.target.value })}
        />
      </div>
      <fieldset className="space-y-2">
        <legend className="text-lg font-bold">Tipo sanguíneo (se souber)</legend>
        <div className="grid grid-cols-4 gap-2">
          {(["A", "B", "AB", "O"] as const).map((b) => (
            <button
              key={b}
              type="button"
              aria-pressed={d.blood_type === b}
              className={chip(d.blood_type === b)}
              onClick={() => set({ blood_type: d.blood_type === b ? null : b })}
            >
              {b}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {(["+", "-"] as const).map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={d.rh === r}
              className={chip(d.rh === r)}
              onClick={() => set({ rh: d.rh === r ? null : r })}
            >
              {r === "+" ? "Positivo (+)" : "Negativo (−)"}
            </button>
          ))}
        </div>
      </fieldset>
      <BigButton loading={saving} onClick={() => onSave(d)}>
        <Check aria-hidden /> Salvar
      </BigButton>
      <BigButton variant="outline" onClick={onCancel}>
        <X aria-hidden /> Cancelar
      </BigButton>
    </div>
  );
}

/** Perfil → Pessoas: cadastrar até 3 pessoas além da titular (ex.: os filhos). */
export function PeopleManager() {
  usePersonKey();
  const { q, list } = usePeople();
  const { save, remove } = useSave("people");
  const { data: me } = useQuery(profileQuery);
  const [editing, setEditing] = useState<string | "novo" | null>(null);
  const [del, setDel] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const active = activePersonId();

  if (q.error && isMissing(q.error))
    return (
      <p className="rounded-2xl border-2 p-4 text-lg">
        Em breve: cadastrar até 4 pessoas na mesma conta. O app está esperando uma atualização do
        banco de dados.
      </p>
    );

  const salvar = async (d: Draft, id?: string) => {
    const name = d.name.trim();
    if (!name) return setMsg({ ok: false, t: "Escreva o nome." });
    const h = Number(d.height.replace(",", ".").replace(/[^\d.]/g, ""));
    const cm = h ? (h < 3 ? h * 100 : h) : null;
    try {
      await save.mutateAsync({
        ...(id ? { id } : { position: list.length + 1 }),
        name,
        relation: d.relation || null,
        birth_date: d.birth_date || null,
        blood_type: d.blood_type,
        rh: d.rh,
        height_cm: cm && cm >= 40 && cm <= 230 ? Math.round(cm) : null,
      });
      void logEvent("info", id ? "Ação: pessoa alterada" : "Ação: pessoa cadastrada");
      setMsg({
        ok: true,
        t: id ? "Salvo!" : `${name} cadastrado(a)! Toque em "${name}" na tela inicial.`,
      });
      setEditing(null);
    } catch {
      setMsg({ ok: false, t: "Não consegui salvar. Tente de novo." });
    }
  };
  const apagar = async (p: Person) => {
    try {
      await remove.mutateAsync(p.id);
      if (active === p.id) setActivePerson(null);
      void logEvent("info", "Ação: pessoa apagada");
      setMsg({ ok: true, t: `${p.name} foi tirado(a) da conta.` });
      setDel(null);
    } catch {
      setMsg({ ok: false, t: "Não consegui apagar. Tente de novo." });
    }
  };

  const row = (label: string, sub: string, on: boolean) => (
    <span className="min-w-0 flex-1">
      <span className="block text-xl font-bold">
        {label}
        {on ? (
          <span className="ml-2 rounded-full bg-primary px-2 py-0.5 text-sm text-primary-foreground">
            agora
          </span>
        ) : null}
      </span>
      <span className="block text-base text-muted-foreground">{sub}</span>
    </span>
  );

  return (
    <div className="space-y-4">
      <p className="text-lg">
        Até <b>4 pessoas</b> na mesma conta (você + 3). Cada uma tem os seus remédios, sintomas,
        medições, consultas e exercícios. Para trocar, toque no nome na tela inicial.
      </p>
      {msg ? msg.ok ? <Success>{msg.t}</Success> : <ErrorBox>{msg.t}</ErrorBox> : null}
      <ul className="space-y-3">
        <li className="flex items-center gap-3 rounded-3xl border-2 bg-card p-4">
          <UserRound className="size-8 shrink-0" aria-hidden />
          {row(personLabel(null, me?.full_name), "Titular da conta", !active)}
          <BigButton
            variant="outline"
            className="w-auto px-3"
            onClick={() => setActivePerson(null)}
            disabled={!active}
          >
            Usar
          </BigButton>
        </li>
        {list.map((p) => {
          const age = ageOf(p.birth_date);
          return (
            <li key={p.id} className="rounded-3xl border-2 bg-card p-4">
              {editing === p.id ? (
                <PersonForm
                  initial={p}
                  saving={save.isPending}
                  onSave={(d) => void salvar(d, p.id)}
                  onCancel={() => setEditing(null)}
                />
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <Users className="size-8 shrink-0" aria-hidden />
                    {row(
                      p.name,
                      [
                        p.relation,
                        age != null ? `${age} anos` : "",
                        p.blood_type ? `${p.blood_type}${p.rh ?? ""}` : "",
                      ]
                        .filter(Boolean)
                        .join(" · ") || "—",
                      active === p.id,
                    )}
                  </div>
                  {del === p.id ? (
                    <div
                      className="space-y-2 rounded-2xl border-2 border-destructive p-3"
                      role="alert"
                    >
                      <p className="text-lg font-bold">
                        Tirar {p.name}? Os registros dele(a) também serão apagados. Não dá para
                        desfazer.
                      </p>
                      <BigButton
                        variant="danger"
                        loading={remove.isPending}
                        onClick={() => void apagar(p)}
                      >
                        <Trash2 aria-hidden /> Sim, tirar
                      </BigButton>
                      <BigButton variant="outline" onClick={() => setDel(null)}>
                        Cancelar
                      </BigButton>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2">
                      <BigButton
                        variant={active === p.id ? "outline" : "primary"}
                        className="px-2 text-base"
                        disabled={active === p.id}
                        onClick={() => setActivePerson(p.id)}
                      >
                        Usar
                      </BigButton>
                      <BigButton
                        variant="outline"
                        className="px-2 text-base"
                        onClick={() => setEditing(p.id)}
                      >
                        <Pencil aria-hidden /> Editar
                      </BigButton>
                      <BigButton
                        variant="outline"
                        className="px-2 text-base"
                        onClick={() => setDel(p.id)}
                      >
                        <Trash2 aria-hidden /> Tirar
                      </BigButton>
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {editing === "novo" ? (
        <div className="rounded-3xl border-2 border-primary p-4">
          <PersonForm
            saving={save.isPending}
            onSave={(d) => void salvar(d)}
            onCancel={() => setEditing(null)}
          />
        </div>
      ) : list.length < MAX_EXTRA_PEOPLE ? (
        <BigButton
          onClick={() => {
            setMsg(null);
            setEditing("novo");
          }}
        >
          <Plus aria-hidden /> Cadastrar pessoa ({list.length + 2}ª de {MAX_EXTRA_PEOPLE + 1})
        </BigButton>
      ) : (
        <p className="text-lg text-muted-foreground">Já tem 4 pessoas (o máximo).</p>
      )}
    </div>
  );
}
