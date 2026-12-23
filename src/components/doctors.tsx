import { useState } from "react";
import { Check, Pencil, Plus, Stethoscope, Trash2 } from "lucide-react";
import { More, useFirst } from "@/components/compact";
import { BigButton, ErrorBox, Field, Success } from "@/components/big-ui";
import { VoiceWizard, type Values, type WizardStep } from "@/components/voice-wizard";
import { useList, useSave } from "@/lib/db";
import { doctorKey, type Appt } from "@/lib/appointments";
import { doctorOptions, groupDoctors, type Doctor, type DoctorOption } from "@/lib/doctors";
import { logEvent } from "@/lib/logger";
import { useVoiceHere } from "@/lib/voice-here";
import { cleanText, doctorText, fillAppointment, parseSpecialty } from "@/lib/voice-fill";
import { parsePhone, phoneDigits } from "@/lib/voice-tools";

/** Médicos para escolher: os cadastrados e os de consultas antigas. */
export function useDoctors(appts: Appt[]) {
  const q = useList<Doctor>("doctors", { order: "name", ascending: true });
  return { q, saved: q.data ?? [], list: doctorOptions(q.data ?? [], appts) };
}

/** "Com qual médico?": toca no nome e o app preenche médico, especialidade e endereço. */
export function DoctorPicker({
  appts,
  value,
  onPick,
  voz = false,
}: {
  appts: Appt[];
  value: string;
  onPick: (d: DoctorOption) => void;
  /** Abrir já o cadastro de médico por voz. */
  voz?: boolean;
}) {
  const { list } = useDoctors(appts);
  const [form, setForm] = useState<DoctorOption | "novo" | null>(voz ? "novo" : null);
  const [editing, setEditing] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [changing, setChanging] = useState(!value);
  // Agrupados por especialidade; o filtro é opcional (null = todas).
  const [spec, setSpec] = useState<string | null>(null);
  const groups = groupDoctors(list);
  const picked = groups.find((g) => g.key === spec);
  const [first, more] = useFirst(
    (picked ? [picked] : groups).flatMap((g) => g.doctors.map((d) => ({ d, g }))),
    4,
  );
  const k = doctorKey(value);
  if (form)
    return (
      <DoctorForm
        d={form === "novo" ? undefined : form}
        voz={voz}
        list={list}
        onDone={(d, text) => {
          setForm(null);
          setEditing(false);
          setMsg(text);
          if (d) {
            onPick(d);
            setChanging(false);
          }
        }}
        onCancel={() => setForm(null)}
      />
    );
  // `data-only`: enquanto escolhe ou cadastra o médico, o formulário de baixo espera.
  // Já escolhido: uma linha só, com "Trocar".
  if (k && !changing)
    return (
      <section aria-label="Médicos cadastrados" className="mb-3 space-y-2">
        {msg ? <p className="text-lg font-bold text-success">✓ {msg}</p> : null}
        <div className="mod-solid mod-edge flex min-h-14 items-center gap-3 rounded-2xl border-2 px-3 py-2">
          <Check className="size-7 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block text-lg font-bold leading-tight">{value}</span>
            {list.find((d) => doctorKey(d.name) === k)?.specialty ? (
              <span className="block text-base">
                {list.find((d) => doctorKey(d.name) === k)?.specialty}
              </span>
            ) : null}
          </span>
          <button
            type="button"
            onClick={() => {
              setMsg(null);
              setChanging(true);
            }}
            className="press min-h-12 shrink-0 rounded-xl border-2 bg-card px-3 text-base font-bold text-foreground"
          >
            Trocar
          </button>
        </div>
      </section>
    );
  return (
    <section data-only aria-label="Médicos cadastrados" className="mb-3 space-y-2">
      {/* Logo abaixo do "Pedir por voz". */}
      <BigButton
        type="button"
        variant="secondary"
        onClick={() => {
          setMsg(null);
          setForm("novo");
        }}
      >
        <Plus aria-hidden /> Cadastrar médico
      </BigButton>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xl font-bold">Com qual médico?</h2>
        {list.length ? (
          <button
            type="button"
            aria-pressed={editing}
            onClick={() => setEditing(!editing)}
            className="press flex min-h-12 items-center gap-1 rounded-xl border-2 px-3 text-base font-bold"
          >
            <Pencil className="size-5" aria-hidden /> {editing ? "Pronto" : "Editar"}
          </button>
        ) : null}
      </div>
      {msg ? <Success>{msg}</Success> : null}
      {editing ? <p className="text-lg">Toque no médico que quer corrigir.</p> : null}
      {list.length ? null : (
        <p className="text-lg">
          Nenhum médico ainda. Toque em Cadastrar médico: é só o nome e a especialidade.
        </p>
      )}
      {groups.length > 1 ? (
        // Uma linha só: abre a lista do próprio celular.
        <label className="flex min-h-14 items-center gap-2 rounded-2xl border-2 bg-card pl-3 text-base font-bold">
          Especialidade
          <select
            value={picked?.key ?? "*"}
            onChange={(e) => setSpec(e.target.value === "*" ? null : e.target.value)}
            className="min-h-12 min-w-0 flex-1 rounded-2xl bg-card px-2 text-lg font-bold"
          >
            <option value="*">Todas ({list.length})</option>
            {groups.map((g) => (
              <option key={g.key} value={g.key}>
                {g.label} ({g.doctors.length})
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <ul className="grid gap-2">
        {first.map(({ d, g }, i) => {
          const on = !!k && doctorKey(d.name) === k;
          return (
            <li key={d.id || d.name}>
              {/* Título só na troca de grupo. */}
              {groups.length > 1 && !picked && first[i - 1]?.g !== g ? (
                <h3 className="mb-1 mt-1 text-lg font-bold">{g.label}</h3>
              ) : null}
              <button
                type="button"
                aria-pressed={on}
                onClick={() => {
                  if (editing) return setForm(d);
                  onPick(d);
                  setChanging(false);
                }}
                className={`press flex min-h-14 w-full items-center gap-3 rounded-2xl border-2 px-3 py-1 text-left ${on ? "mod-solid mod-edge" : "bg-card"}`}
              >
                {editing ? (
                  <Pencil className="size-7 shrink-0" aria-hidden />
                ) : on ? (
                  <Check className="size-7 shrink-0" aria-hidden />
                ) : (
                  <Stethoscope className="size-7 shrink-0" aria-hidden />
                )}
                <span className="min-w-0">
                  <span className="block text-lg font-bold leading-tight">{d.name}</span>
                  {groups.length === 1 && d.specialty ? (
                    <span className="block text-base">{d.specialty}</span>
                  ) : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {more}
    </section>
  );
}

const COMMON_SPECIALTIES = [
  "Cardiologista",
  "Clínico geral",
  "Geriatra",
  "Oftalmologista",
  "Dentista",
  "Ortopedista",
];

function DoctorForm({
  d,
  list,
  voz,
  onDone,
  onCancel,
}: {
  d?: DoctorOption | undefined;
  list: DoctorOption[];
  voz: boolean;
  onDone: (d: DoctorOption | null, msg: string) => void;
  onCancel: () => void;
}) {
  const { save, upsert, remove } = useSave("doctors");
  const [name, setName] = useState(d?.name ?? "");
  const [specialty, setSpecialty] = useState(d?.specialty ?? "");
  const [place, setPlace] = useState(d?.place ?? "");
  const [phone, setPhone] = useState(d?.phone ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [wizard, setWizard] = useState(voz);
  useVoiceHere({ to: "/consultas", v: "medico", open: () => setWizard(true) });

  const fail = (t: string) => {
    setErr(t);
    return t;
  };
  const salvar = async (): Promise<string | undefined> => {
    const n = name.trim();
    if (!n) return fail("Escreva o nome do médico.");
    if (list.some((x) => x.id && x.id !== d?.id && doctorKey(x.name) === doctorKey(n)))
      return fail("Este médico já está cadastrado.");
    const row = {
      name: n,
      specialty: specialty.trim() || null,
      place: place.trim() || null,
      phone: phone.replace(/\D/g, "") || null,
    };
    const id = d?.id || crypto.randomUUID();
    try {
      if (d?.id) await save.mutateAsync({ id, ...row });
      else await upsert.mutateAsync({ onConflict: "id", rows: [{ id, ...row }] });
    } catch {
      return fail("Não consegui salvar. Confira a internet e tente de novo.");
    }
    void logEvent("info", "Ação: médico salvo");
    onDone({ id, ...row }, d ? "Médico corrigido!" : "Médico cadastrado!");
    return undefined;
  };
  const apagar = async () => {
    if (!d?.id || !confirm(`Apagar ${d.name} do cadastro? As consultas continuam salvas.`)) return;
    try {
      await remove.mutateAsync(d.id);
      onDone(null, "Médico apagado do cadastro.");
    } catch {
      setErr("Não consegui apagar. Tente de novo.");
    }
  };

  const specialties = [
    ...new Set([
      ...groupDoctors(list).flatMap((g) => (g.key ? [g.label] : [])),
      ...COMMON_SPECIALTIES,
    ]),
  ].slice(0, 6);
  const steps: WizardStep[] = [
    {
      id: "doctor",
      label: "Médico",
      words: ["nome", "doutor", "doutora", "medica"],
      kind: "text",
      initial: name,
      ask: "Qual é o nome do médico?",
      parse: doctorText,
    },
    {
      id: "specialty",
      label: "Especialidade",
      kind: "text",
      optional: true,
      initial: specialty,
      ask: "Qual é a especialidade?",
      parse: (t) => parseSpecialty(t) ?? (cleanText(t) || undefined),
    },
    {
      id: "place",
      label: "Onde atende",
      words: ["endereco", "local", "lugar"],
      kind: "text",
      optional: true,
      initial: place,
      ask: "Qual é o endereço?",
    },
    {
      id: "phone",
      label: "Telefone",
      words: ["celular", "numero"],
      kind: "text",
      optional: true,
      initial: phone,
      ask: "Qual é o telefone, com DDD?",
      parse: (t) => parsePhone(t),
    },
  ];
  const extract = (t: string): Values => {
    const { doctor, specialty: sp, place: pl } = fillAppointment(t, new Date(), [], []) as Values;
    const ph = phoneDigits(t).length >= 10 ? parsePhone(t) : undefined;
    return {
      // Só a especialidade não é nome de médico: o assistente pergunta.
      ...(doctor && doctor !== sp ? { doctor } : {}),
      ...(sp ? { specialty: sp } : {}),
      ...(pl ? { place: pl } : {}),
      ...(ph ? { phone: ph } : {}),
    };
  };

  return (
    <section
      data-only
      aria-label="Cadastro do médico"
      className="mb-3 space-y-3 rounded-2xl border-2 mod-edge p-3"
    >
      <h2 className="text-xl font-bold">{d ? "Corrigir médico" : "Cadastrar médico"}</h2>
      {wizard ? (
        <VoiceWizard
          title="Cadastrar médico"
          example="doutor Carlos Silva, cardiologista."
          steps={steps}
          extract={extract}
          onValue={(id, v) => {
            const t = String(v);
            if (id === "doctor") setName(t);
            if (id === "specialty") setSpecialty(t);
            if (id === "place") setPlace(t);
            if (id === "phone") setPhone(t);
          }}
          onFinish={salvar}
          onClose={() => setWizard(false)}
        />
      ) : null}
      <Field
        id="doc-name"
        label="Nome do médico ou clínica"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <Field
        id="doc-specialty"
        label="Especialidade"
        value={specialty}
        onChange={(e) => setSpecialty(e.target.value)}
      />
      {/* Tocar em vez de digitar, e sempre escrito igual (para agrupar certo). */}
      <div role="group" aria-label="Escolher a especialidade" className="flex flex-wrap gap-2">
        {specialties.map((x) => {
          const on = doctorKey(specialty) === doctorKey(x);
          return (
            <button
              key={x}
              type="button"
              aria-pressed={on}
              onClick={() => setSpecialty(on ? "" : x)}
              className={`press min-h-12 rounded-full border-2 px-3 text-base font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`}
            >
              {x}
            </button>
          );
        })}
      </div>
      <More
        title="Endereço e telefone"
        sub={[place, phone].filter(Boolean).join(" · ") || "Se quiser"}
      >
        <Field
          id="doc-place"
          label="Onde atende (opcional)"
          value={place}
          onChange={(e) => setPlace(e.target.value)}
        />
        <Field
          id="doc-phone"
          label="Telefone (opcional)"
          inputMode="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
      </More>
      {err ? <ErrorBox>{err}</ErrorBox> : null}
      <BigButton
        type="button"
        loading={save.isPending || upsert.isPending}
        onClick={() => void salvar()}
      >
        <Check aria-hidden /> Salvar médico
      </BigButton>
      <BigButton type="button" variant="outline" onClick={onCancel}>
        Cancelar
      </BigButton>
      {d?.id ? (
        <BigButton type="button" variant="outline" onClick={() => void apagar()}>
          <Trash2 aria-hidden /> Apagar do cadastro
        </BigButton>
      ) : null}
    </section>
  );
}
