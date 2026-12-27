import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, Plus, Trash2, UserRound, X } from "lucide-react";
import { BigButton, ErrorBox, Field, Loading, Screen } from "@/components/big-ui";
import { EasyDate } from "@/components/easy-date";
import { useList, useSave } from "@/lib/db";
import { assessVital, bmi, saveHeight } from "@/lib/health-history";
import { syncSoon } from "@/lib/health-link";
import { heightOf, useHealthProfile } from "@/lib/health-profile";
import { logEvent } from "@/lib/logger";
import type { VitalReading } from "@/lib/native-health";
import { activePersonId, setActivePerson, type Person } from "@/lib/person";
import { sharedAccount } from "@/lib/shared-account";
import { usePeople } from "@/lib/person-data";
import { saveProfile, titularQuery } from "@/lib/profile";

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
const BLOOD = (["+", "-"] as const).flatMap((rh) =>
  (["A", "B", "AB", "O"] as const).map((t) => ({ t, rh })),
);
const ALLERGIES = [
  "Dipirona",
  "Penicilina",
  "Anti-inflamatório",
  "AAS",
  "Sulfa",
  "Iodo / contraste",
  "Látex",
  "Frutos do mar",
  "Amendoim",
  "Lactose",
  "Glúten",
];
const CONDITIONS = [
  "Pressão alta",
  "Diabetes",
  "Problema do coração",
  "Marca-passo",
  "Asma / bronquite",
  "Alzheimer / memória",
  "Parkinson",
  "AVC (derrame) antes",
  "Problema nos rins",
  "Usa anticoagulante",
  "Usa insulina",
  "Osteoporose",
];

function Chips({
  options,
  value,
  onChange,
}: {
  options: string[];
  value: string[];
  onChange: (v: string[]) => void;
}) {
  const [other, setOther] = useState("");
  const extra = value.filter((v) => !options.includes(v));
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        {[...options, ...extra].map((o) => {
          const on = value.includes(o);
          return (
            <button
              type="button"
              key={o}
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((x) => x !== o) : [...value, o])}
              className={`press min-h-14 rounded-xl border-2 px-2 text-base font-bold ${on ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`}
            >
              {o}
            </button>
          );
        })}
      </div>
      <div className="flex gap-2">
        <input
          value={other}
          onChange={(e) => setOther(e.target.value)}
          placeholder="Outro (o familiar digita)"
          className="min-h-14 flex-1 rounded-xl border-2 bg-card px-3 text-lg"
        />
        <button
          type="button"
          aria-label="Adicionar"
          className="press min-h-14 min-w-14 rounded-xl border-2"
          onClick={() => {
            const v = other.trim();
            if (v && !value.includes(v)) onChange([...value, v]);
            setOther("");
          }}
        >
          <Plus className="mx-auto size-6" aria-hidden />
        </button>
      </div>
    </div>
  );
}

const chip = (on: boolean) =>
  `press min-h-12 rounded-xl border-2 px-1 text-base font-bold ${on ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`;
const num = (s: string) => Number(s.replace(",", ".").replace(/[^\d.]/g, "")) || 0;
const br = (n: number, d = 1) => String(Math.round(n * 10 ** d) / 10 ** d).replace(".", ",");

type Draft = {
  name: string;
  relation: string | null;
  birth: string;
  phone: string;
  address: string;
  height: string;
  weight: string;
  blood_type: Person["blood_type"];
  rh: Person["rh"];
  allergies: string[];
  conditions: string[];
  plan: string;
  planNumber: string;
  notes: string;
};
type Weight = VitalReading & { id: string; person_id: string | null };

/** Cadastro único: o mesmo para a titular ("eu"), para outra pessoa da conta e para uma nova. */
export function PersonEditor({ who, onClose }: { who: string; onClose: (msg?: string) => void }) {
  const { data: p, isFetchedAfterMount: fresh } = useQuery(titularQuery());
  const health = useHealthProfile();
  const { q, list } = usePeople();
  const weights = useList<Weight>("vital_signs", {
    order: "medido_em",
    limit: 200,
    everyone: true,
    filters: [{ col: "tipo", op: "eq", val: "peso" }],
  });
  const person = list.find((x) => x.id === who);
  const me = who === "eu";
  // O cadastro parte sempre do que está no banco, não do guardado no celular.
  if (!p || !fresh || !q.isFetchedAfterMount || health.q.isLoading || weights.isLoading)
    return <Loading />;
  if (health.q.isError && me)
    return (
      <Screen title="Cadastro" back mod="neutro" icon={UserRound} voice={false}>
        <ErrorBox>Não consegui abrir o cadastro. Verifique a internet.</ErrorBox>
        <BigButton className="mt-4" onClick={() => void health.q.refetch()}>
          Tentar de novo
        </BigButton>
      </Screen>
    );
  const h = health.data;
  const cm = me ? heightOf(h) : (person?.height_cm ?? null);
  const src = me ? h : person;
  const start: Draft = {
    name: (me ? p.full_name : person?.name) ?? "",
    relation: person?.relation ?? null,
    birth: (me ? p.birth_date : person?.birth_date) ?? "",
    phone: h.phone ?? "",
    address: h.address ?? "",
    height: cm ? br(cm / 100, 2) : "",
    weight: "",
    blood_type: src?.blood_type ?? null,
    rh: src?.rh ?? null,
    allergies: src?.allergies ?? [],
    conditions: src?.conditions ?? [],
    plan: h.health_plan ?? "",
    planNumber: h.health_plan_number ?? "",
    notes: h.emergency_notes ?? "",
  };
  const last = weights.data?.find((w) => (w.person_id ?? null) === (person?.id ?? null));
  return (
    <Form
      me={me}
      person={person}
      position={list.length + 1}
      start={start}
      last={who === "nova" ? undefined : last}
      onClose={onClose}
    />
  );
}

function Form({
  me,
  person,
  position,
  start,
  last,
  onClose,
}: {
  me: boolean;
  person: Person | undefined;
  position: number;
  start: Draft;
  last: Weight | undefined;
  onClose: (msg?: string) => void;
}) {
  const qc = useQueryClient();
  const health = useHealthProfile();
  const shared = me && sharedAccount() !== null;
  const people = useSave("people");
  const vitals = useSave("vital_signs");
  const [d, setD] = useState(start);
  const [open, setOpen] = useState<null | "alergias" | "doencas" | "sos">(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const set = (x: Partial<Draft>) => setD((c) => ({ ...c, ...x }));

  const salvar = async () => {
    setErr(null);
    const name = d.name.trim();
    if (name.length < 2) return setErr("Escreva o nome.");
    const a = num(d.height);
    const cm = a ? Math.round(a < 3 ? a * 100 : a) : null;
    if (d.height.trim() && (!cm || cm < (me ? 100 : 40) || cm > 230))
      return setErr("Escreva a altura em metros. Ex.: 1,65");
    const kg = num(d.weight);
    if (d.weight.trim() && (kg < 2 || kg > 300))
      return setErr("Escreva o peso em quilos. Ex.: 72,5");
    setBusy(true);
    try {
      const body = {
        blood_type: d.blood_type,
        rh: d.rh,
        allergies: d.allergies,
        conditions: d.conditions,
        height_cm: cm,
      };
      let id = person?.id ?? null;
      if (me) {
        // Cuidar junto: o nome e o nascimento da titular só ela muda, na conta dela.
        if (!shared) await saveProfile({ full_name: name, birth_date: d.birth || null });
        await health.save({
          ...body,
          phone: d.phone.replace(/\D/g, "") || null,
          address: d.address.trim() || null,
          health_plan: d.plan.trim() || null,
          health_plan_number: d.planNumber.trim() || null,
          emergency_notes: d.notes.trim() || null,
        });
        if (!shared) saveHeight(cm);
        await qc.invalidateQueries({ queryKey: ["profile"] });
      } else {
        const row = { ...body, name, relation: d.relation, birth_date: d.birth || null };
        if (id) await people.save.mutateAsync({ id, ...row });
        else {
          id = crypto.randomUUID();
          await people.upsert.mutateAsync({ onConflict: "id", rows: [{ id, position, ...row }] });
        }
      }
      if (kg) {
        await vitals.save.mutateAsync({
          person_id: id,
          tipo: "peso",
          valor: Math.round(kg * 10) / 10,
          unidade: "kg",
          medido_em: new Date().toISOString(),
          origem: "manual",
        });
        syncSoon();
      }
      void logEvent("info", "Ação: cadastro de pessoa salvo");
      onClose(
        me || person
          ? "Pronto, salvo!"
          : `Cadastro de ${name} feito! Escolha abaixo o que aparece.`,
      );
    } catch {
      setErr("Não consegui salvar. Verifique a internet e tente de novo.");
    } finally {
      setBusy(false);
    }
  };
  const tirar = async () => {
    if (!person) return;
    try {
      await people.remove.mutateAsync(person.id);
      if (activePersonId() === person.id) setActivePerson(null);
      void logEvent("info", "Ação: pessoa apagada");
      onClose(`${person.name} saiu da conta.`);
    } catch {
      setErr("Não consegui apagar. Tente de novo.");
    }
  };

  const cmNow = num(start.height) * 100;
  const mais = (k: NonNullable<typeof open>, title: string, value: string, body: ReactNode) => (
    <div className="rounded-2xl border-2 bg-card">
      <button
        type="button"
        aria-expanded={open === k}
        onClick={() => setOpen(open === k ? null : k)}
        className="press flex min-h-16 w-full items-center gap-2 px-3 py-2 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-bold leading-tight">{title}</span>
          <span className="block break-words text-base leading-tight text-muted-foreground">
            {value}
          </span>
        </span>
        <ChevronDown
          className={`size-6 shrink-0 text-primary ${open === k ? "rotate-180" : ""}`}
          aria-hidden
        />
      </button>
      {open === k ? <div className="space-y-4 border-t-2 p-3">{body}</div> : null}
    </div>
  );
  const two = "grid grid-cols-2 gap-3 letrao:grid-cols-1";

  return (
    <Screen
      title={
        me ? (shared ? start.name || "Cadastro" : "Meu cadastro") : (person?.name ?? "Nova pessoa")
      }
      back
      mod="neutro"
      icon={UserRound}
      voice={false}
    >
      <form
        className="space-y-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void salvar();
        }}
      >
        <Field
          id="p-name"
          label="Nome"
          readOnly={shared}
          hint={shared ? "Só quem é dono da conta muda o nome e o nascimento." : undefined}
          value={d.name}
          onChange={(e) => set({ name: e.target.value })}
        />
        {!me ? (
          <fieldset className="space-y-2">
            <legend className="text-lg font-bold">Quem é para você?</legend>
            <div className="grid grid-cols-4 gap-1.5 letrao:grid-cols-3">
              {RELATIONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={d.relation === r}
                  className={chip(d.relation === r)}
                  onClick={() => set({ relation: d.relation === r ? null : r })}
                >
                  {r}
                </button>
              ))}
            </div>
          </fieldset>
        ) : null}
        <div className="space-y-4">
          <EasyDate
            id="p-birth"
            label="Nascimento"
            side="past"
            readOnly={shared}
            value={d.birth}
            onChange={(birth) => set({ birth })}
          />
          {me ? (
            <Field
              id="p-phone"
              type="tel"
              inputMode="numeric"
              label="Celular (DDD)"
              value={d.phone}
              onChange={(e) => set({ phone: e.target.value })}
            />
          ) : null}
        </div>
        <div className={two}>
          <Field
            id="p-height"
            inputMode="decimal"
            label="Altura (m)"
            placeholder="1,65"
            value={d.height}
            onChange={(e) => set({ height: e.target.value })}
          />
          <Field
            id="p-weight"
            inputMode="decimal"
            label="Peso hoje (kg)"
            placeholder={last ? br(last.valor) : ""}
            value={d.weight}
            onChange={(e) => set({ weight: e.target.value })}
          />
        </div>
        {last ? (
          <p className="text-base">
            Último peso: <b>{br(last.valor)} kg</b> em{" "}
            {new Date(last.medido_em).toLocaleDateString("pt-BR")}.
            {me && cmNow ? (
              <>
                {" "}
                IMC <b>{br(bmi(last.valor, cmNow))}</b>
                {assessVital(last, cmNow).eval.replace(/^IMC [\d,]+/, "")}.
              </>
            ) : null}
          </p>
        ) : null}
        <fieldset className="space-y-2">
          <legend className="text-lg font-bold">
            Tipo sanguíneo{d.blood_type && !d.rh ? `: ${d.blood_type}, falta + ou −` : ""}
          </legend>
          <div className="grid grid-cols-4 gap-2">
            {BLOOD.map(({ t, rh }) => {
              const on = d.blood_type === t && d.rh === rh;
              return (
                <button
                  key={t + rh}
                  type="button"
                  aria-pressed={on}
                  className={chip(on)}
                  onClick={() => set(on ? { blood_type: null, rh: null } : { blood_type: t, rh })}
                >
                  {t}
                  {rh === "+" ? "+" : "−"}
                </button>
              );
            })}
          </div>
        </fieldset>
        {mais(
          "alergias",
          "Alergias",
          d.allergies.join(", ") || "Nenhuma marcada",
          <Chips
            options={ALLERGIES}
            value={d.allergies}
            onChange={(allergies) => set({ allergies })}
          />,
        )}
        {mais(
          "doencas",
          "Doenças",
          d.conditions.join(", ") || "Nenhuma marcada",
          <Chips
            options={CONDITIONS}
            value={d.conditions}
            onChange={(conditions) => set({ conditions })}
          />,
        )}
        {me
          ? mais(
              "sos",
              "Para o SOS",
              "Endereço, plano de saúde e recado",
              <>
                <Field
                  id="p-address"
                  label="Endereço"
                  value={d.address}
                  onChange={(e) => set({ address: e.target.value })}
                />
                <Field
                  id="p-plan"
                  label="Plano de saúde"
                  value={d.plan}
                  onChange={(e) => set({ plan: e.target.value })}
                />
                <Field
                  id="p-planno"
                  label="Número da carteirinha"
                  value={d.planNumber}
                  onChange={(e) => set({ planNumber: e.target.value })}
                />
                <Field
                  id="p-notes"
                  label="Recado (ex.: usa aparelho auditivo)"
                  value={d.notes}
                  onChange={(e) => set({ notes: e.target.value })}
                />
              </>,
            )
          : null}
        {err ? <ErrorBox>{err}</ErrorBox> : null}
        <BigButton type="submit" loading={busy}>
          <Check aria-hidden /> Salvar
        </BigButton>
        <BigButton type="button" variant="outline" onClick={() => onClose()}>
          <X aria-hidden /> Voltar sem salvar
        </BigButton>
        {person ? (
          removing ? (
            <div className="space-y-2 rounded-2xl border-2 border-destructive p-3" role="alert">
              <p className="text-lg font-bold">
                Tirar {person.name}? Os registros dessa pessoa também serão apagados. Não dá para
                desfazer.
              </p>
              <BigButton
                type="button"
                variant="danger"
                loading={people.remove.isPending}
                onClick={() => void tirar()}
              >
                <Trash2 aria-hidden /> Sim, tirar
              </BigButton>
              <BigButton type="button" variant="outline" onClick={() => setRemoving(false)}>
                Cancelar
              </BigButton>
            </div>
          ) : (
            <BigButton type="button" variant="outline" onClick={() => setRemoving(true)}>
              <Trash2 aria-hidden /> Tirar {person.name} da conta
            </BigButton>
          )
        ) : null}
      </form>
    </Screen>
  );
}
