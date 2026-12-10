import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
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
  Pencil,
  NotebookPen,
  Lightbulb,
  Stethoscope,
  CalendarClock,
  History,
} from "lucide-react";
import { BigButton, ErrorBox, Field, Screen, Success, bigBtn } from "@/components/big-ui";
import { DataState } from "@/components/data-state";
import { EasyTime } from "@/components/easy-time";
import { ModuleTabs, ReportTabLabel, tabCls } from "@/components/module-tabs";
import { AreaReport } from "@/components/area-report";
import { VoiceWizard, type WizardStep, type WizardValue } from "@/components/voice-wizard";
import { parseDate } from "@/lib/voice-tools";
import { useList, useSave } from "@/lib/db";
import { logEvent } from "@/lib/logger";
import { buildIcs, downloadIcs } from "@/lib/phone-links";
import { profileQuery } from "@/lib/profile";
import { groupsForDay } from "@/lib/med-schedule";
import { useMeds } from "@/lib/meds-data";
import { VITAL_LABEL, type VitalReading } from "@/lib/native-health";
import {
  OBS_TAGS,
  RETURN_OPTIONS,
  byDoctor,
  dayKeyOf,
  gaps,
  isPast,
  notesText,
  parseNotes,
  returnDateFrom,
  serializeNotes,
  spanText,
  suggestions,
  type Appt,
  type Suggestion,
} from "@/lib/appointments";

export const Route = createFileRoute("/_authenticated/consultas")({
  validateSearch: z.object({
    v: z.enum(["lista", "nova", "resumo", "anotar"]).optional(),
    tab: z.enum(["proximas", "historico", "medicos", "relatorio"]).optional(),
    id: z.string().optional(),
    /** 1 = abrir já com o assistente guiado por voz. */
    voz: z.number().optional(),
    // Para "marcar retorno" / "marcar com este médico": formulário já preenchido.
    doctor: z.string().optional(),
    specialty: z.string().optional(),
    place: z.string().optional(),
    date: z.string().optional(),
  }),
  head: () => ({ meta: [{ title: "Minhas consultas — Cuidar+" }] }),
  component: Consultas,
});

type SymptomRow = { id: string; symptom: string; intensity: number | null; logged_at: string };

const fmt = (d: string) =>
  new Date(d).toLocaleString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
const fmtShort = (d: string) =>
  new Date(d.length === 10 ? `${d}T12:00` : d).toLocaleDateString("pt-BR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

/** Dados para abrir "Marcar consulta" já preenchido (retorno ou mesmo médico). */
const prefillOf = (a: Appt, date?: string) => ({
  v: "nova" as const,
  doctor: a.doctor,
  ...(a.specialty ? { specialty: a.specialty } : {}),
  ...(a.place ? { place: a.place } : {}),
  ...(date && date >= dayKeyOf(new Date()) ? { date } : {}),
});

function Consultas() {
  const s = Route.useSearch();
  if (s.v === "nova")
    return (
      <Nova
        voz={s.voz === 1}
        editId={s.id}
        prefill={{ doctor: s.doctor, specialty: s.specialty, place: s.place, date: s.date }}
      />
    );
  if (s.v === "resumo" && s.id) return <Resumo id={s.id} />;
  if (s.v === "anotar" && s.id) return <Anotar id={s.id} voz={s.voz === 1} />;
  return <Lista tab={s.tab ?? "proximas"} />;
}

// ---------- Lista: Próximas / Histórico / Por médico ----------

function Lista({ tab }: { tab: "proximas" | "historico" | "medicos" | "relatorio" }) {
  const q = useList<Appt>("appointments", { order: "starts_at", ascending: true });
  const sym = useList<SymptomRow>("symptom_logs", { order: "logged_at", limit: 300 });
  const now = new Date();
  const all = q.data ?? [];
  const next = all.filter((a) => !isPast(a, now));
  const past = all.filter((a) => isPast(a, now)).reverse();
  const g = gaps(all);
  const tabs = [
    {
      k: "proximas" as const,
      t: q.data ? `Próximas (${next.length})` : "Próximas",
      i: CalendarClock,
    },
    { k: "historico" as const, t: q.data ? `Histórico (${past.length})` : "Histórico", i: History },
    { k: "medicos" as const, t: "Por médico", i: Stethoscope },
    { k: "relatorio" as const, t: "", i: null },
  ];
  const bar = (
    <ModuleTabs label="Partes de Minhas consultas">
      {tabs.map((t) => (
        <Link
          key={t.k}
          to="/consultas"
          search={{ tab: t.k }}
          aria-current={tab === t.k ? "page" : undefined}
          className={tabCls(tab === t.k)}
        >
          {t.i ? (
            <>
              <t.i aria-hidden /> {t.t}
            </>
          ) : (
            <ReportTabLabel />
          )}
        </Link>
      ))}
    </ModuleTabs>
  );
  if (tab === "relatorio")
    return (
      <Screen title="Minhas consultas" back mod="consultas" icon={CalendarDays} tabs={bar}>
        <AreaReport area="consultas" />
      </Screen>
    );
  return (
    <Screen title="Minhas consultas" back mod="consultas" icon={CalendarDays} tabs={bar}>
      <DataState q={q}>
        <div className="space-y-5">
          <Sugestoes list={suggestions(all, sym.data ?? [], now)} />

          {tab === "proximas" ? (
            next.length ? (
              <ul className="space-y-3">
                {next.map((a) => (
                  <ApptCard key={a.id} a={a} future gap={g[a.id]} />
                ))}
              </ul>
            ) : (
              <p className="text-xl">Nenhuma consulta marcada.</p>
            )
          ) : null}

          {tab === "historico" ? (
            past.length ? (
              <ul className="space-y-3">
                {past.slice(0, 50).map((a) => (
                  <ApptCard key={a.id} a={a} future={false} gap={g[a.id]} />
                ))}
              </ul>
            ) : (
              <p className="text-xl">Nenhuma consulta no histórico ainda.</p>
            )
          ) : null}

          {tab === "medicos" ? <PorMedico list={all} /> : null}

          <Link to="/consultas" search={{ v: "nova" }} className={bigBtn("primary")}>
            <Plus aria-hidden /> Marcar consulta
          </Link>
        </div>
      </DataState>
    </Screen>
  );
}

function ApptCard({
  a,
  future,
  gap,
}: {
  a: Appt;
  future: boolean;
  gap?: { any?: number; sameDoctor?: number } | undefined;
}) {
  const { remove } = useSave("appointments");
  const n = parseNotes(a.notes);
  const obs = notesText(n);
  const after = n.after;
  return (
    <li className="space-y-2 rounded-2xl border-2 bg-card p-4">
      <p className="text-2xl font-bold">
        {a.doctor}
        {a.specialty ? ` — ${a.specialty}` : ""}
      </p>
      <p className="text-xl first-letter:uppercase">{fmt(a.starts_at)}</p>
      {gap?.sameDoctor != null ? (
        <p className="text-base text-muted-foreground">
          {spanText(gap.sameDoctor)} depois da consulta anterior com este médico
        </p>
      ) : gap?.any != null ? (
        <p className="text-base text-muted-foreground">
          {spanText(gap.any)} depois da consulta anterior
        </p>
      ) : null}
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
      {obs ? <p className="mod-tint rounded-xl p-2 text-lg">📝 {obs}</p> : null}
      {after ? (
        <div className="space-y-1 rounded-xl border-2 p-3 text-lg">
          <p className="font-bold">Depois da consulta</p>
          {after.said ? <p>O médico disse: {after.said}</p> : null}
          {after.exams ? <p>Exames: {after.exams}</p> : null}
          {after.meds ? <p>Remédios: {after.meds}</p> : null}
          {after.returnDate ? (
            <p>
              Voltar: <b>{fmtShort(after.returnDate)}</b>
              {after.returnIn ? ` (${after.returnIn})` : ""}
            </p>
          ) : null}
        </div>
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
                    ...(obs ? { description: obs } : {}),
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
        ) : (
          <Link
            to="/consultas"
            search={{ v: "anotar", id: a.id }}
            className={bigBtn(after ? "outline" : "secondary")}
          >
            <NotebookPen aria-hidden /> {after ? "Editar anotação" : "Anotar como foi"}
          </Link>
        )}
        <Link to="/consultas" search={{ v: "resumo", id: a.id }} className={bigBtn("secondary")}>
          <FileText aria-hidden /> Resumo
        </Link>
        {!future && after?.returnDate ? (
          <Link
            to="/consultas"
            search={prefillOf(a, after.returnDate)}
            className={`${bigBtn("primary")} col-span-2`}
          >
            <CalendarPlus aria-hidden /> Marcar o retorno
          </Link>
        ) : null}
        {future ? (
          <Link to="/consultas" search={{ v: "nova", id: a.id }} className={bigBtn("outline")}>
            <Pencil aria-hidden /> Editar
          </Link>
        ) : null}
        <BigButton
          variant="outline"
          onClick={() => confirm("Apagar esta consulta?") && void remove.mutateAsync(a.id)}
        >
          <Trash2 aria-hidden /> Apagar
        </BigButton>
      </div>
    </li>
  );
}

function PorMedico({ list }: { list: Appt[] }) {
  const docs = byDoctor(list, new Date());
  if (!docs.length) return <p className="text-xl">Nenhum médico ainda.</p>;
  return (
    <ul className="space-y-3">
      {docs.map((d) => (
        <li key={d.key} className="space-y-2 rounded-2xl border-2 bg-card p-4 text-lg">
          <p className="flex items-center gap-2 text-2xl font-bold">
            <Stethoscope className="size-7 shrink-0" aria-hidden />
            {d.doctor}
          </p>
          {d.specialty ? <p className="text-muted-foreground">{d.specialty}</p> : null}
          <p>
            <b>{d.total}</b> consulta(s)
            {d.avgDays != null ? (
              <>
                {" "}
                · em média a cada <b>{spanText(d.avgDays)}</b>
              </>
            ) : null}
          </p>
          {d.last ? <p>Última: {fmtShort(d.last.starts_at)}</p> : null}
          {d.next ? <p>Próxima: {fmtShort(d.next.starts_at)}</p> : null}
          {d.intervals.length > 1 ? (
            <p className="text-base text-muted-foreground">
              Tempo entre as consultas: {d.intervals.map((n) => spanText(n)).join(" · ")}
            </p>
          ) : null}
          {!d.next && d.last ? (
            <Link to="/consultas" search={prefillOf(d.last)} className={bigBtn("outline")}>
              <CalendarPlus aria-hidden /> Marcar com este médico
            </Link>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

// ---------- Sugestões automáticas ----------

function Sugestoes({ list }: { list: Suggestion[] }) {
  const { save } = useSave("appointments");
  const [added, setAdded] = useState<string[]>([]);
  const items = list.filter((s) => !(s.kind === "question" && added.includes(s.question)));
  if (!items.length) return null;
  const action = (s: Suggestion): ReactNode => {
    if (s.kind === "prepare")
      return (
        <Link
          to="/consultas"
          search={{ v: "resumo", id: s.appt.id }}
          className={bigBtn("secondary")}
        >
          <FileText aria-hidden /> Ver o resumo
        </Link>
      );
    if (s.kind === "annotate")
      return (
        <Link
          to="/consultas"
          search={{ v: "anotar", id: s.appt.id }}
          className={bigBtn("secondary")}
        >
          <NotebookPen aria-hidden /> Anotar agora
        </Link>
      );
    if (s.kind === "return_due" || s.kind === "long_time")
      return (
        <Link
          to="/consultas"
          search={prefillOf(s.appt, s.kind === "return_due" ? s.date : undefined)}
          className={bigBtn("secondary")}
        >
          <CalendarPlus aria-hidden /> Marcar consulta
        </Link>
      );
    if (s.target) {
      const t = s.target;
      return (
        <BigButton
          variant="secondary"
          loading={save.isPending}
          onClick={() =>
            void save
              .mutateAsync({ id: t.id, questions: [...t.questions, s.question] })
              .then(() => setAdded([...added, s.question]))
          }
        >
          <Plus aria-hidden /> Levar esta pergunta
        </BigButton>
      );
    }
    return null;
  };
  return (
    <section
      aria-label="Sugestões"
      className="mod-tint space-y-3 rounded-2xl border-2 mod-edge p-4"
    >
      <h2 className="flex items-center gap-2 text-xl font-bold">
        <Lightbulb className="size-7" aria-hidden /> Sugestões para você
      </h2>
      <ul className="space-y-3">
        {items.slice(0, 5).map((s, i) => (
          <li key={i} className="space-y-2 rounded-xl bg-card p-3">
            <p className="text-lg">{s.text}</p>
            {s.kind === "question" ? <p className="text-base italic">“{s.question}”</p> : null}
            {action(s)}
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------- Anotar depois da consulta ----------

function Anotar({ id, voz }: { id: string; voz: boolean }) {
  const q = useList<Appt>("appointments", {});
  const a = q.data?.find((x) => x.id === id);
  return (
    <Screen title="Como foi a consulta?" back mod="consultas" icon={NotebookPen} voice={false}>
      <DataState q={q}>
        {a ? (
          <AnotarForm key={a.id} a={a} voz={voz} />
        ) : (
          <p className="text-xl">Consulta não encontrada.</p>
        )}
      </DataState>
    </Screen>
  );
}

function AnotarForm({ a, voz }: { a: Appt; voz: boolean }) {
  const { save } = useSave("appointments");
  const nav = Route.useNavigate();
  const n = parseNotes(a.notes);
  const [said, setSaid] = useState(n.after?.said ?? "");
  const [exams, setExams] = useState(n.after?.exams ?? "");
  const [meds, setMeds] = useState(n.after?.meds ?? "");
  const [returnIn, setReturnIn] = useState(n.after?.returnIn ?? "");
  const [returnDate, setReturnDate] = useState(n.after?.returnDate ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [savedDate, setSavedDate] = useState<string | null>(null);
  const [wizard, setWizard] = useState(voz);

  const pickReturn = (label: string) => {
    setReturnIn(label);
    setReturnDate(returnDateFrom(a.starts_at, label) ?? "");
  };

  const salvar = async () => {
    if (!said.trim() && !exams.trim() && !meds.trim() && !returnDate)
      return setErr("Escreva pelo menos uma coisa sobre a consulta.");
    setErr(null);
    try {
      await save.mutateAsync({
        id: a.id,
        notes: serializeNotes({
          ...n,
          after: {
            ...(said.trim() ? { said: said.trim() } : {}),
            ...(exams.trim() ? { exams: exams.trim() } : {}),
            ...(meds.trim() ? { meds: meds.trim() } : {}),
            ...(returnIn ? { returnIn } : {}),
            ...(returnDate ? { returnDate } : {}),
            at: new Date().toISOString(),
          },
        }),
      });
      void logEvent("info", "Ação: consulta anotada");
      if (returnDate) setSavedDate(returnDate);
      else void nav({ search: { tab: "historico" } });
    } catch {
      setErr("Não consegui salvar. Tente de novo.");
    }
  };

  const steps: WizardStep[] = [
    {
      id: "said",
      kind: "text",
      optional: true,
      ask: "O que o médico disse? Se não quiser, diga pular.",
    },
    {
      id: "exams",
      kind: "text",
      optional: true,
      ask: "Pediu algum exame? Qual? Se não, diga pular.",
    },
    {
      id: "meds",
      kind: "text",
      optional: true,
      ask: "Mudou algum remédio? Fale o que mudou. Se não mudou, diga pular.",
    },
    {
      id: "ret",
      kind: "choice",
      optional: true,
      ask: "Quando voltar? Quinze dias, trinta dias, dois, três ou seis meses, ou um ano?",
      options: RETURN_OPTIONS.map((r) => ({
        value: r.label,
        label: r.label,
        aliases: [
          r.label
            .replace("15", "quinze")
            .replace("30", "trinta")
            .replace("2 ", "dois ")
            .replace("3 ", "tres ")
            .replace("6 ", "seis ")
            .replace("1 ", "um "),
        ],
      })),
    },
  ];
  const onValue = (k: string, v: WizardValue) => {
    if (k === "said") setSaid(String(v));
    if (k === "exams") setExams(String(v));
    if (k === "meds") setMeds(String(v));
    if (k === "ret") pickReturn(String(v));
  };
  const area = "min-h-24 w-full rounded-xl border-2 border-input bg-card p-3 text-lg";
  const chip = (on: boolean) =>
    `press min-h-14 rounded-xl border-2 text-lg font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;

  if (savedDate)
    return (
      <div className="space-y-4">
        <Success>Anotação salva!</Success>
        <p className="text-xl">
          O retorno é por volta de <b>{fmtShort(savedDate)}</b>. Quer marcar agora?
        </p>
        <Link to="/consultas" search={prefillOf(a, savedDate)} className={bigBtn("primary")}>
          <CalendarPlus aria-hidden /> Marcar o retorno
        </Link>
        <Link to="/consultas" search={{ tab: "historico" }} className={bigBtn("outline")}>
          Depois
        </Link>
      </div>
    );

  return (
    <div className="space-y-5">
      <p className="text-xl">
        <b>{a.doctor}</b> — {fmt(a.starts_at)}
      </p>
      {wizard ? (
        <VoiceWizard
          title="Anotar a consulta"
          steps={steps}
          finishAsk="Pronto. Posso salvar a anotação?"
          onValue={onValue}
          onFinish={salvar}
          onClose={() => setWizard(false)}
        />
      ) : (
        <BigButton variant="primary" className="min-h-16 text-xl" onClick={() => setWizard(true)}>
          <Mic aria-hidden /> Anotar falando
        </BigButton>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void salvar();
        }}
        className="space-y-5"
        noValidate
      >
        <label className="block space-y-2 text-lg font-bold">
          O que o médico disse
          <textarea className={area} value={said} onChange={(e) => setSaid(e.target.value)} />
        </label>
        <label className="block space-y-2 text-lg font-bold">
          Exames pedidos
          <textarea className={area} value={exams} onChange={(e) => setExams(e.target.value)} />
        </label>
        <label className="block space-y-2 text-lg font-bold">
          Mudança de remédio
          <textarea className={area} value={meds} onChange={(e) => setMeds(e.target.value)} />
        </label>
        <fieldset className="space-y-2">
          <legend className="text-lg font-bold">Quando voltar</legend>
          <div className="grid grid-cols-3 gap-2">
            {RETURN_OPTIONS.map((r) => (
              <button
                type="button"
                key={r.label}
                aria-pressed={returnIn === r.label}
                className={chip(returnIn === r.label)}
                onClick={() => pickReturn(r.label)}
              >
                {r.label}
              </button>
            ))}
          </div>
          <Field
            id="returnDate"
            type="date"
            label="Ou escolha o dia"
            value={returnDate}
            onChange={(e) => {
              setReturnDate(e.target.value);
              setReturnIn("");
            }}
          />
          {returnDate ? (
            <p className="text-lg">
              Retorno: <b>{fmtShort(returnDate)}</b>
            </p>
          ) : null}
        </fieldset>
        {err ? <ErrorBox>{err}</ErrorBox> : null}
        <BigButton type="submit" loading={save.isPending}>
          Salvar anotação
        </BigButton>
      </form>
    </div>
  );
}

// ---------- Marcar (ou editar) consulta ----------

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

const TAG_ALIASES: Record<string, string[]> = {
  "Levar exames": ["exames", "exame"],
  "Ir em jejum": ["jejum"],
  "Levar a lista de remédios": ["lista de remedios", "remedios"],
  "Levar documento e carteirinha": ["documento", "carteirinha", "convenio"],
  "Ir acompanhado": ["acompanhado", "acompanhada", "companhia"],
  "Chegar 15 minutos antes": ["chegar antes", "quinze minutos"],
};

const fmtDay = (k: string) =>
  new Date(`${k}T12:00`).toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

/**
 * Marcar consulta: tocando, digitando ou pelo assistente guiado por voz.
 * `editId` edita uma consulta; `prefill` vem de "Marcar o retorno" / "Marcar com este médico".
 */
function Nova({
  voz,
  editId,
  prefill,
}: {
  voz: boolean;
  editId?: string | undefined;
  prefill: {
    doctor?: string | undefined;
    specialty?: string | undefined;
    place?: string | undefined;
    date?: string | undefined;
  };
}) {
  const list = useList<Appt>("appointments", {});
  const r = editId ? list.data?.find((x) => x.id === editId) : undefined;
  if (editId && list.isLoading)
    return (
      <Screen title="Editar consulta" back mod="consultas" icon={CalendarDays}>
        <DataState q={list}>{null}</DataState>
      </Screen>
    );
  return <NovaForm key={r?.id ?? "nova"} voz={voz} r={r} prefill={prefill} />;
}

function NovaForm({
  voz,
  r,
  prefill,
}: {
  voz: boolean;
  r?: Appt | undefined;
  prefill: {
    doctor?: string | undefined;
    specialty?: string | undefined;
    place?: string | undefined;
    date?: string | undefined;
  };
}) {
  const { save } = useSave("appointments");
  const nav = Route.useNavigate();
  const start = r ? new Date(r.starts_at) : null;
  const pad = (n: number) => String(n).padStart(2, "0");
  const n0 = parseNotes(r?.notes);
  const [doctor, setDoctor] = useState(r?.doctor ?? prefill.doctor ?? "");
  const [specialty, setSpecialty] = useState(r?.specialty ?? prefill.specialty ?? "");
  const [date, setDate] = useState(start ? dayKeyOf(start) : (prefill.date ?? ""));
  const [time, setTime] = useState(
    start ? `${pad(start.getHours())}:${pad(start.getMinutes())}` : "",
  );
  const [place, setPlace] = useState(r?.place ?? prefill.place ?? "");
  const [qs, setQs] = useState<string[]>(r?.questions ?? []);
  const [tags, setTags] = useState<string[]>(n0.tags);
  const [obs, setObs] = useState(n0.obs);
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
        ...(r ? { id: r.id } : {}),
        doctor: d,
        specialty: specialty.trim() || null,
        place: place.trim() || null,
        starts_at: new Date(`${date}T${time}`).toISOString(),
        questions: qs,
        notes: serializeNotes({ ...n0, obs, tags }),
      });
      void logEvent("info", r ? "Ação: consulta editada" : "Ação: consulta marcada");
      void nav({ search: { tab: "proximas" } });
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
      id: "tags",
      kind: "multi",
      optional: true,
      ask: "Precisa lembrar de algo? Por exemplo: levar exames ou ir em jejum. Se não, diga pular.",
      options: OBS_TAGS.map((t) => ({ value: t, label: t, aliases: TAG_ALIASES[t] ?? [] })),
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
    if (id === "tags" && Array.isArray(v)) setTags(v.map(String));
    if (id === "questions" && Array.isArray(v)) setQs([...new Set([...qs, ...v.map(String)])]);
  };
  const chip = (on: boolean) =>
    `press min-h-14 w-full rounded-xl border-2 px-3 text-left text-lg font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;
  const extraQs = qs.filter((q) => !QUESTIONS.includes(q));

  return (
    <Screen
      title={r ? "Editar consulta" : "Marcar consulta"}
      back
      mod="consultas"
      icon={CalendarDays}
      voice={!wizard}
    >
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
        <Field
          id="date"
          name="date"
          type="date"
          label="Dia"
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
        {date ? <p className="-mt-3 text-lg first-letter:uppercase">{fmtDay(date)}</p> : null}
        <EasyTime value={time} onChange={setTime} />
        <Field
          id="place"
          name="place"
          label="Endereço (opcional)"
          value={place}
          onChange={(e) => setPlace(e.target.value)}
        />
        <fieldset className="space-y-2">
          <legend className="text-lg font-bold">Observação (lembretes)</legend>
          <div className="grid grid-cols-2 gap-2">
            {OBS_TAGS.map((t) => (
              <button
                type="button"
                key={t}
                aria-pressed={tags.includes(t)}
                onClick={() =>
                  setTags(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t])
                }
                className={`${chip(tags.includes(t))} text-base`}
              >
                {t}
              </button>
            ))}
          </div>
          <label htmlFor="obs" className="sr-only">
            Outra observação
          </label>
          <textarea
            id="obs"
            placeholder="Outra observação (ex.: levar o raio-X de 2025)"
            className="min-h-20 w-full rounded-xl border-2 border-input bg-card p-3 text-lg"
            value={obs}
            onChange={(e) => setObs(e.target.value)}
          />
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="text-lg font-bold">Perguntas para o médico</legend>
          {[...QUESTIONS, ...extraQs].map((q) => (
            <button
              type="button"
              key={q}
              aria-pressed={qs.includes(q)}
              onClick={() => setQs(qs.includes(q) ? qs.filter((x) => x !== q) : [...qs, q])}
              className={chip(qs.includes(q))}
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
    ...(a && notesText(parseNotes(a.notes))
      ? ["", `Observação: ${notesText(parseNotes(a.notes))}`]
      : []),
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
