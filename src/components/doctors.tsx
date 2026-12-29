import { Fragment, useRef, useState } from "react";
import { Check, Pencil, Plus, Stethoscope, Trash2 } from "lucide-react";
import { More, useFirst } from "@/components/compact";
import { DoctorFilter, useOrganize } from "@/components/doctor-filter";
import { BigButton, ErrorBox, Field } from "@/components/big-ui";
import { VoiceWizard, type Values, type WizardStep } from "@/components/voice-wizard";
import { useList, useSave } from "@/lib/db";
import { doctorKey, type Appt } from "@/lib/appointments";
import {
  doctorOptions,
  groupDoctors,
  specialtyLabel,
  type Doctor,
  type DoctorOption,
} from "@/lib/doctors";
import {
  NO_PICKS,
  UFS,
  citiesOf,
  filterDoctors,
  joinPlace,
  sectionsBy,
  splitPlace,
  type Picks,
} from "@/lib/doctor-place";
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
  next = "Salvar e marcar consulta",
  register = false,
}: {
  appts: Appt[];
  value: string;
  onPick: (d: DoctorOption) => void;
  /** Abrir já o cadastro de médico por voz. */
  voz?: boolean;
  /** Botão que salva o médico e segue com ele. */
  next?: string;
  /** Aba "Cadastro médico": salvar volta para a lista, em vez de seguir com o médico. */
  register?: boolean;
}) {
  const { list: every } = useDoctors(appts);
  // No cadastro, só os que a pessoa cadastrou (sem os que só aparecem em consultas antigas).
  const list = register ? every.filter((d) => d.id) : every;
  const [form, setForm] = useState<DoctorOption | "novo" | null>(voz ? "novo" : null);
  const [talk, setTalk] = useState(voz);
  const [msg, setMsg] = useState<string | null>(null);
  useVoiceHere(
    register && !form
      ? {
          to: "/consultas",
          v: "medico",
          open: () => {
            setTalk(true);
            setForm("novo");
          },
        }
      : null,
  );
  const [changing, setChanging] = useState(!value);
  const [picks, setPicks] = useState<Picks>(NO_PICKS);
  const [by, setBy] = useOrganize();
  const known = citiesOf(list);
  const found = filterDoctors(list, picks);
  const rows =
    by === "nome"
      ? found.map((d) => ({ d, head: "" }))
      : sectionsBy(found, by).flatMap((g) =>
          g.doctors.map((d, n) => ({ d, head: n ? "" : `${g.label} (${g.doctors.length})` })),
        );
  const [first, more] = useFirst(rows, 8);
  const k = doctorKey(value);
  if (form)
    return (
      <DoctorForm
        d={form === "novo" ? undefined : form}
        voz={talk && form === "novo"}
        list={every}
        next={register ? "Salvar médico" : next}
        register={register}
        onDone={(d, text) => {
          setForm(null);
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
          setTalk(false);
          setForm("novo");
        }}
      >
        <Plus aria-hidden /> Cadastrar médico
      </BigButton>
      <h2 className="text-xl font-bold">{register ? "Médicos cadastrados" : "Com qual médico?"}</h2>
      {register && list.length ? (
        <p className="text-base">Toque no nome para marcar consulta. No lápis, corrija.</p>
      ) : null}
      {msg ? (
        <p role="status" className="text-lg font-bold text-success">
          ✓ {msg}
        </p>
      ) : null}
      {list.length ? null : (
        <p className="text-lg">
          Nenhum médico ainda. Toque em Cadastrar médico: é só o nome e a especialidade.
        </p>
      )}
      {list.length > (register ? 1 : 4) ? (
        <DoctorFilter list={list} picks={picks} onPicks={setPicks} by={by} onBy={setBy} />
      ) : null}
      {list.length && !found.length ? (
        <p className="text-lg">Nenhum médico com esses filtros.</p>
      ) : null}
      <ul className="grid gap-2">
        {first.map(({ d, head }) => {
          const on = !!k && doctorKey(d.name) === k;
          const { city, uf } = splitPlace(d.place, known);
          const info = [specialtyLabel(d.specialty), [city, uf].filter(Boolean).join(" - ")].filter(
            Boolean,
          );
          return (
            <Fragment key={d.id || d.name}>
              {head ? (
                <li className="mod-text pt-2 text-lg font-bold leading-tight">{head}</li>
              ) : null}
              <li
                className={`flex items-stretch overflow-hidden rounded-2xl border-2 ${on ? "mod-solid mod-edge" : "bg-card"}`}
              >
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    onPick(d);
                    setMsg(null);
                    setChanging(false);
                  }}
                  className="press flex min-h-16 min-w-0 flex-1 items-center gap-3 px-3 py-1 text-left"
                >
                  {on ? (
                    <Check className="size-7 shrink-0" aria-hidden />
                  ) : (
                    <Stethoscope className="size-7 shrink-0 letrao:hidden" aria-hidden />
                  )}
                  <span className="min-w-0">
                    <span className="block text-lg font-bold leading-tight">{d.name}</span>
                    {info.length ? (
                      <span className="block text-base leading-tight">{info.join(" · ")}</span>
                    ) : null}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`Corrigir ${d.name}`}
                  onClick={() => {
                    setMsg(null);
                    setForm(d);
                  }}
                  className="press flex w-14 shrink-0 items-center justify-center border-l-2"
                >
                  <Pencil className="size-6" aria-hidden />
                </button>
              </li>
            </Fragment>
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
  next,
  register = false,
  onDone,
  onCancel,
}: {
  d?: DoctorOption | undefined;
  list: DoctorOption[];
  voz: boolean;
  next: string;
  register?: boolean;
  onDone: (d: DoctorOption | null, msg: string) => void;
  onCancel: () => void;
}) {
  const { save, upsert, remove } = useSave("doctors");
  const [name, setName] = useState(d?.name ?? "");
  const [specialty, setSpecialty] = useState(d?.specialty ?? "");
  const cities = citiesOf(list);
  const at0 = splitPlace(d?.place ?? null, cities);
  const [street, setStreet] = useState(at0.street);
  const [city, setCity] = useState(at0.city);
  const [uf, setUf] = useState(at0.uf);
  // Cidade já usada traz o estado; cidade nova sem estado: vale o mais comum do cadastro.
  const state =
    uf ||
    (city.trim()
      ? (cities.find((c) => doctorKey(c.city) === doctorKey(city)) ?? cities[0])?.uf || ""
      : "");
  const place = joinPlace({ street, city, uf: state });
  const putPlace = (t: string) => {
    const p = splitPlace(t, cities);
    setStreet(p.street);
    setCity(p.city);
    setUf(p.uf);
  };
  const [phone, setPhone] = useState(d?.phone ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [wizard, setWizard] = useState(voz);
  // Cadastrados agora, em sequência, sem sair desta tela.
  const [done, setDone] = useState<DoctorOption[]>([]);
  const top = useRef<HTMLElement>(null);
  useVoiceHere({ to: "/consultas", v: "medico", open: () => setWizard(true) });

  const fail = (t: string) => {
    setErr(t);
    return t;
  };
  /** `then`: seguir com este médico, cadastrar outro ou só voltar para a lista. */
  const salvar = async (then: "usar" | "outro" | "lista"): Promise<string | undefined> => {
    const n = name.trim();
    if (!n) return fail("Escreva o nome do médico.");
    if (
      done.some((x) => doctorKey(x.name) === doctorKey(n)) ||
      list.some((x) => x.id && x.id !== d?.id && doctorKey(x.name) === doctorKey(n))
    )
      return fail("Este médico já está cadastrado.");
    if (city.trim() && !state) return fail("Escolha o estado (UF) da cidade.");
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
    if (then === "outro") {
      setDone([...done, { id, ...row }]);
      setName("");
      setSpecialty("");
      putPlace("");
      setPhone("");
      setErr(null);
      setWizard(false);
      top.current?.scrollIntoView({ block: "center" });
    } else if (then === "usar") onDone({ id, ...row }, "Médico cadastrado!");
    else
      onDone(
        null,
        d ? "Médico corrigido!" : register ? "Médico cadastrado!" : "Médicos cadastrados!",
      );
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

  const busy = save.isPending || upsert.isPending;
  // Fixo enquanto a tela está aberta: os botões não mudam de lugar entre um médico e outro.
  const [specialties] = useState(() =>
    [
      ...new Set([
        ...groupDoctors(list).flatMap((g) => (g.key ? [g.label] : [])),
        ...COMMON_SPECIALTIES,
      ]),
    ].slice(0, 6),
  );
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
      ref={top}
      data-only
      aria-label="Cadastro do médico"
      className="mb-3 space-y-3 rounded-2xl border-2 mod-edge p-3"
    >
      <h2 className="text-xl font-bold">
        {d ? "Corrigir médico" : done.length ? "Cadastrar outro médico" : "Cadastrar médico"}
      </h2>
      {done.length ? (
        <p role="status" className="text-lg font-bold text-success">
          ✓ {done.at(-1)?.name} cadastrado{done.length > 1 ? ` (já são ${done.length})` : ""}
        </p>
      ) : null}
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
            if (id === "place") putPlace(t);
            if (id === "phone") setPhone(t);
          }}
          onFinish={() => salvar(d ? "lista" : "outro")}
          onClose={() => setWizard(false)}
        />
      ) : null}
      <Field
        id="doc-name"
        label="Nome do médico ou clínica"
        value={name}
        onChange={(e) => {
          setErr(null);
          setName(e.target.value);
        }}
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
        title="Cidade, endereço e telefone"
        sub={[place, phone].filter(Boolean).join(" · ") || "Se quiser"}
      >
        <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-2">
          <Field
            id="doc-city"
            label="Cidade"
            value={city}
            maxLength={60}
            autoComplete="off"
            onChange={(e) => setCity(e.target.value)}
          />
          <label className="block space-y-2 text-lg font-bold">
            <span className="block">UF</span>
            <select
              value={state}
              className="min-h-14 w-full rounded-xl border-2 border-input bg-card px-2 text-lg"
              onChange={(e) => setUf(e.target.value)}
            >
              <option value="">—</option>
              {UFS.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        </div>
        {/* Cidades já usadas: tocar em vez de digitar. */}
        {cities.length ? (
          <div role="group" aria-label="Cidades já usadas" className="flex flex-wrap gap-2">
            {cities.slice(0, 4).map((c) => {
              const on = doctorKey(c.city) === doctorKey(city) && c.uf === state;
              return (
                <button
                  key={`${c.city}${c.uf}`}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    setCity(on ? "" : c.city);
                    setUf(on ? "" : c.uf);
                  }}
                  className={`press min-h-12 rounded-full border-2 px-3 text-base font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`}
                >
                  {c.city} - {c.uf}
                </button>
              );
            })}
          </div>
        ) : null}
        <Field
          id="doc-place"
          label="Endereço (rua e número)"
          value={street}
          onChange={(e) => setStreet(e.target.value)}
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
      {/* Nada digitado e já cadastrou algum: só falta terminar. */}
      {done.length && !name.trim() ? (
        <BigButton type="button" onClick={() => onDone(null, "Médicos cadastrados!")}>
          <Check aria-hidden /> Pronto, terminei
        </BigButton>
      ) : (
        <>
          <BigButton
            type="button"
            loading={busy}
            onClick={() => void salvar(d || register ? "lista" : "usar")}
          >
            <Check aria-hidden /> {d ? "Salvar médico" : next}
          </BigButton>
          {d ? null : (
            <BigButton
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => void salvar("outro")}
            >
              <Plus aria-hidden /> Salvar e cadastrar outro
            </BigButton>
          )}
          <BigButton type="button" variant="outline" onClick={onCancel}>
            Cancelar
          </BigButton>
        </>
      )}
      {d?.id ? (
        <BigButton type="button" variant="outline" onClick={() => void apagar()}>
          <Trash2 aria-hidden /> Apagar do cadastro
        </BigButton>
      ) : null}
    </section>
  );
}
