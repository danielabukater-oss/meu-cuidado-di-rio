import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { z } from "zod";
import {
  CalendarDays,
  Plus,
  MapPin,
  CalendarPlus,
  FileText,
  Trash2,
  Printer,
  Share2,
  Mic,
} from "lucide-react";
import { BigButton, ErrorBox, Field, Screen, bigBtn } from "@/components/big-ui";
import { DataState } from "@/components/data-state";
import { VoiceWizard, type WizardStep, type WizardValue } from "@/components/voice-wizard";
import { parseDate } from "@/lib/voice-tools";
import { useList, useSave } from "@/lib/db";
import { logEvent } from "@/lib/logger";
import { buildIcs, downloadIcs } from "@/lib/phone-links";
import { profileQuery } from "@/lib/profile";
import { groupsForDay } from "@/lib/med-schedule";
import { useMeds } from "@/lib/meds-data";
import { VITAL_LABEL, type VitalReading } from "@/lib/native-health";

export const Route = createFileRoute("/_authenticated/consultas")({
  validateSearch: z.object({
    v: z.enum(["lista", "nova", "resumo"]).optional(),
    id: z.string().optional(),
    /** 1 = abrir já com o assistente guiado por voz. */
    voz: z.number().optional(),
  }),
  head: () => ({ meta: [{ title: "Minhas consultas — Cuidar+" }] }),
  component: Consultas,
});

type Appt = {
  id: string;
  doctor: string;
  specialty: string | null;
  place: string | null;
  starts_at: string;
  questions: string[];
  notes: string | null;
};
type SymptomRow = { id: string; symptom: string; intensity: number | null; logged_at: string };

const fmt = (d: string) =>
  new Date(d).toLocaleString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });

function Consultas() {
  const s = Route.useSearch();
  if (s.v === "nova") return <Nova voz={s.voz === 1} />;
  if (s.v === "resumo" && s.id) return <Resumo id={s.id} />;
  return <Lista />;
}

function Lista() {
  const q = useList<Appt>("appointments", { order: "starts_at", ascending: true });
  const { remove } = useSave("appointments");
  const now = Date.now();
  const next = (q.data ?? []).filter((a) => new Date(a.starts_at).getTime() >= now - 3 * 3600000);
  const past = (q.data ?? [])
    .filter((a) => new Date(a.starts_at).getTime() < now - 3 * 3600000)
    .reverse();
  const card = (a: Appt, future: boolean) => (
    <li key={a.id} className="space-y-2 rounded-2xl border-2 bg-card p-4">
      <p className="text-2xl font-bold">
        {a.doctor}
        {a.specialty ? ` — ${a.specialty}` : ""}
      </p>
      <p className="text-xl first-letter:uppercase">{fmt(a.starts_at)}</p>
      {a.place ? (
        <a
          className="text-lg underline"
          href={`https://maps.google.com/?q=${encodeURIComponent(a.place)}`}
          target="_blank"
          rel="noreferrer"
        >
          <MapPin className="mr-1 inline size-5" aria-hidden />
          {a.place}
        </a>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        {future ? (
          <BigButton
            variant="outline"
            onClick={() =>
              downloadIcs(
                "consulta",
                buildIcs([
                  {
                    uid: `consulta-${a.id}`,
                    title: `Consulta: ${a.doctor}`,
                    ...(a.place ? { location: a.place } : {}),
                    start: new Date(a.starts_at),
                    durationMin: 60,
                    alarmsMin: [1440, 120],
                  },
                ]),
              )
            }
          >
            <CalendarPlus aria-hidden /> No celular
          </BigButton>
        ) : null}
        <Link to="/consultas" search={{ v: "resumo", id: a.id }} className={bigBtn("secondary")}>
          <FileText aria-hidden /> Resumo
        </Link>
        <BigButton
          variant="outline"
          onClick={() => confirm("Apagar esta consulta?") && void remove.mutateAsync(a.id)}
        >
          <Trash2 aria-hidden /> Apagar
        </BigButton>
      </div>
    </li>
  );
  return (
    <Screen title="Minhas consultas" back mod="consultas" icon={CalendarDays}>
      <DataState q={q}>
        <div className="space-y-5">
          {next.length ? (
            <ul className="space-y-3">{next.map((a) => card(a, true))}</ul>
          ) : (
            <p className="text-xl">Nenhuma consulta marcada.</p>
          )}
          <Link to="/consultas" search={{ v: "nova" }} className={bigBtn("primary")}>
            <Plus aria-hidden /> Marcar consulta
          </Link>
          {past.length ? (
            <>
              <h2 className="text-2xl font-bold">Consultas que já passaram</h2>
              <ul className="space-y-3">{past.slice(0, 10).map((a) => card(a, false))}</ul>
            </>
          ) : null}
        </div>
      </DataState>
    </Screen>
  );
}

const QUESTIONS = [
  "Posso parar algum remédio?",
  "Esse remédio tem efeito colateral?",
  "Preciso fazer algum exame?",
  "Posso fazer exercício?",
  "O que posso comer?",
  "Quando volto aqui?",
];

const QUESTION_ALIASES: Record<string, string[]> = {
  "Posso parar algum remédio?": ["parar remedio", "parar o remedio", "tirar remedio"],
  "Esse remédio tem efeito colateral?": ["efeito colateral", "efeitos colaterais"],
  "Preciso fazer algum exame?": ["exame", "exames"],
  "Posso fazer exercício?": ["exercicio", "caminhar", "atividade fisica"],
  "O que posso comer?": ["comer", "comida", "dieta", "alimentacao"],
  "Quando volto aqui?": ["voltar", "retorno", "quando volto"],
};

const fmtDay = (k: string) =>
  new Date(`${k}T12:00`).toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

/**
 * Marcar consulta: tocando, digitando ou pelo assistente guiado por voz
 * (mesmo padrão do cadastro de remédio).
 */
function Nova({ voz }: { voz: boolean }) {
  const { save } = useSave("appointments");
  const nav = Route.useNavigate();
  const [doctor, setDoctor] = useState("");
  const [specialty, setSpecialty] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [place, setPlace] = useState("");
  const [qs, setQs] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [wizard, setWizard] = useState(voz);
  useEffect(() => {
    if (voz) setWizard(true);
  }, [voz]);

  const salvar = async () => {
    const d = doctor.trim();
    if (!d || !date || !time) return setErr("Preencha médico, dia e horário.");
    setErr(null);
    try {
      await save.mutateAsync({
        doctor: d,
        specialty: specialty.trim() || null,
        place: place.trim() || null,
        starts_at: new Date(`${date}T${time}`).toISOString(),
        questions: qs,
      });
      void logEvent("info", "Ação: consulta marcada");
      void nav({ search: { v: "lista" } });
    } catch {
      setErr("Não consegui salvar. Tente de novo.");
    }
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void salvar();
  };

  const steps: WizardStep[] = [
    { id: "doctor", kind: "text", ask: "Qual é o nome do médico ou da clínica?" },
    {
      id: "specialty",
      kind: "text",
      optional: true,
      ask: "Qual é a especialidade? Por exemplo: cardiologista. Se não souber, diga pular.",
    },
    {
      id: "date",
      kind: "text",
      ask: "Que dia é a consulta? Por exemplo: amanhã, segunda-feira ou dia quinze.",
      check: (v) => (parseDate(String(v)) ? undefined : "Não entendi o dia."),
      show: (v) => {
        const k = parseDate(String(v));
        return k ? fmtDay(k) : String(v);
      },
    },
    {
      id: "time",
      kind: "times",
      ask: "Que horas? Por exemplo: duas da tarde.",
      show: (v) => (Array.isArray(v) ? (v[0] ?? "").replace(":", "h") : String(v)),
    },
    {
      id: "place",
      kind: "text",
      optional: true,
      ask: "Qual é o endereço? Se não souber, diga pular.",
    },
    {
      id: "questions",
      kind: "multi",
      optional: true,
      ask: "Quer levar alguma pergunta para o médico? Por exemplo: exames ou efeito colateral. Se não, diga pular.",
      options: QUESTIONS.map((q) => ({ value: q, label: q, aliases: QUESTION_ALIASES[q] ?? [] })),
    },
  ];
  const onValue = (id: string, v: WizardValue) => {
    if (id === "doctor") setDoctor(String(v));
    if (id === "specialty") setSpecialty(String(v));
    if (id === "date") setDate(parseDate(String(v)) ?? "");
    if (id === "time" && Array.isArray(v) && v[0]) setTime(v[0]);
    if (id === "place") setPlace(String(v));
    if (id === "questions" && Array.isArray(v)) setQs(v.map(String));
  };

  return (
    <Screen title="Marcar consulta" back mod="consultas" icon={CalendarDays} voice={!wizard}>
      {wizard ? (
        <VoiceWizard
          title="Marcar consulta"
          steps={steps}
          finishAsk={`Vou salvar a consulta${doctor ? ` com ${doctor}` : ""}. Posso salvar?`}
          onValue={onValue}
          onFinish={salvar}
          onClose={() => setWizard(false)}
        />
      ) : (
        <BigButton
          variant="primary"
          className="mb-5 min-h-16 text-xl"
          onClick={() => setWizard(true)}
        >
          <Mic aria-hidden /> Marcar falando
        </BigButton>
      )}
      <p className="mb-4 text-lg">Para o familiar preencher.</p>
      <form onSubmit={submit} className="space-y-5" noValidate>
        <Field
          id="doctor"
          name="doctor"
          label="Médico ou clínica"
          value={doctor}
          onChange={(e) => setDoctor(e.target.value)}
        />
        <Field
          id="specialty"
          name="specialty"
          label="Especialidade (opcional)"
          value={specialty}
          onChange={(e) => setSpecialty(e.target.value)}
        />
        <div className="grid grid-cols-2 gap-3">
          <Field
            id="date"
            name="date"
            type="date"
            label="Dia"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          <Field
            id="time"
            name="time"
            type="time"
            label="Horário"
            value={time}
            onChange={(e) => setTime(e.target.value)}
          />
        </div>
        <Field
          id="place"
          name="place"
          label="Endereço (opcional)"
          value={place}
          onChange={(e) => setPlace(e.target.value)}
        />
        <fieldset className="space-y-2">
          <legend className="text-lg font-bold">Perguntas para o médico</legend>
          {QUESTIONS.map((q) => (
            <button
              type="button"
              key={q}
              aria-pressed={qs.includes(q)}
              onClick={() => setQs(qs.includes(q) ? qs.filter((x) => x !== q) : [...qs, q])}
              className={`press min-h-14 w-full rounded-xl border-2 px-3 text-left text-lg font-bold ${qs.includes(q) ? "mod-solid mod-edge" : "bg-card"}`}
            >
              {q}
            </button>
          ))}
        </fieldset>
        {err ? <ErrorBox>{err}</ErrorBox> : null}
        <BigButton type="submit" loading={save.isPending}>
          Salvar consulta
        </BigButton>
      </form>
    </Screen>
  );
}

/** Resumo para levar ao médico: imprimir ou salvar em PDF pelo celular, ou compartilhar. */
function Resumo({ id }: { id: string }) {
  const appts = useList<Appt>("appointments", {});
  const sym = useList<SymptomRow>("symptom_logs", { order: "logged_at", limit: 200 });
  const vit = useList<VitalReading & { id: string }>("vital_signs", {
    order: "medido_em",
    limit: 200,
  });
  const { medications, logs, meds } = useMeds(30);
  const { data: p } = useQuery(profileQuery);
  const a = appts.data?.find((x) => x.id === id);
  const since = Date.now() - 30 * 86400000;
  const s30 = (sym.data ?? []).filter(
    (s) => new Date(s.logged_at).getTime() > since && s.symptom !== "Estou bem",
  );
  const counts = s30.reduce<Record<string, { n: number; max: number }>>((acc, s) => {
    const c = acc[s.symptom] ?? { n: 0, max: 0 };
    return { ...acc, [s.symptom]: { n: c.n + 1, max: Math.max(c.max, s.intensity ?? 0) } };
  }, {});
  const days = [...Array(30)].map((_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - i);
    return d;
  });
  const items = days.flatMap((d) => groupsForDay(medications, d, logs).flatMap((g) => g.items));
  const adesao = items.length
    ? Math.round((items.filter((i) => i.status === "taken").length / items.length) * 100)
    : null;
  const lastVitals = Object.values(
    (vit.data ?? []).reduce<Record<string, VitalReading>>(
      (acc, r) => (acc[r.tipo] ? acc : { ...acc, [r.tipo]: r }),
      {},
    ),
  );
  const text = [
    `Resumo para consulta — ${p?.full_name ?? ""}`,
    a ? `Consulta: ${a.doctor}${a.specialty ? ` (${a.specialty})` : ""}, ${fmt(a.starts_at)}` : "",
    "",
    "Remédios em uso:",
    ...medications.map(
      (m) => `- ${m.name} ${m.dosage}, ${m.pills} por vez (${m.times.join(", ")})`,
    ),
    adesao != null ? `Tomou ${adesao}% das doses nos últimos 30 dias.` : "",
    "",
    "Sintomas nos últimos 30 dias:",
    ...(Object.entries(counts).length
      ? Object.entries(counts).map(([k, v]) => `- ${k}: ${v.n} vez(es), mais forte ${v.max}/10`)
      : ["- nenhum anotado"]),
    "",
    "Últimas medições:",
    ...lastVitals.map(
      (r) =>
        `- ${VITAL_LABEL[r.tipo]}: ${r.valor}${r.valor2 != null ? `/${r.valor2}` : ""} ${r.unidade}`,
    ),
    "",
    "Perguntas:",
    ...(a?.questions ?? []).map((q) => `- ${q}`),
  ]
    .filter((l) => l !== undefined)
    .join("\n");

  return (
    <Screen title="Resumo para o médico" back mod="consultas" icon={FileText}>
      <DataState
        q={{ isLoading: appts.isLoading || meds.isLoading, error: appts.error ?? meds.error }}
      >
        <pre className="whitespace-pre-wrap rounded-2xl border-2 bg-card p-4 font-sans text-lg leading-relaxed print:border-0">
          {text}
        </pre>
        <div className="mt-4 grid gap-3 print:hidden">
          <BigButton onClick={() => window.print()}>
            <Printer aria-hidden /> Imprimir ou salvar em PDF
          </BigButton>
          {"share" in navigator ? (
            <BigButton
              variant="outline"
              onClick={() =>
                void navigator.share({ title: "Resumo para consulta", text }).catch(() => undefined)
              }
            >
              <Share2 aria-hidden /> Compartilhar
            </BigButton>
          ) : null}
        </div>
      </DataState>
    </Screen>
  );
}
