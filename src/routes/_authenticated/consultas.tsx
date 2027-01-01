import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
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
  CalendarClock,
  History,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  MessageSquareText,
  Pill,
  Stethoscope,
  Wallet,
} from "lucide-react";
import { DeleteButton } from "@/components/delete-button";
import { BigButton, ErrorBox, Field, Loading, Screen, Success, bigBtn } from "@/components/big-ui";
import { CalendarButton } from "@/components/calendar-button";
import { DataState } from "@/components/data-state";
import { EasyDate } from "@/components/easy-date";
import { EasyTime } from "@/components/easy-time";
import { SpendCard } from "@/components/spend-card";
import { quickFuture } from "@/lib/easy-date";
import { apptSpend } from "@/lib/spend";
import { More, useFirst, useOpenRows } from "@/components/compact";
import { DayRow, Pick, ROWS } from "@/components/day-rows";
import { useShareScope } from "@/lib/share-scope";
import { ReportCharts } from "@/components/report-charts";
import { spanDays } from "@/lib/report-period";
import { apptsReport } from "@/lib/reports";
import { HistDay, HistRow } from "@/components/hist-row";
import type { Tone } from "@/lib/health-history";
import { dayYearTitle, shortTime } from "@/lib/med-doses";
import { DoctorPicker, useDoctors } from "@/components/doctors";
import { specialtyLabel, withDoctor } from "@/lib/doctors";
import { useVoiceHere } from "@/lib/voice-here";
import {
  VoiceWizard,
  type Values,
  type WizardStep,
  type WizardValue,
} from "@/components/voice-wizard";
import {
  cleanText,
  doctorText,
  fillAppointment,
  fillVisit,
  parseSpecialty,
  parseSpokenMoney,
} from "@/lib/voice-fill";
import { parseDate, parsePastDate } from "@/lib/voice-tools";
import { useList, useSave } from "@/lib/db";
import { logEvent } from "@/lib/logger";
import { apptAlertSpec } from "@/lib/appt-alert";
import { titularQuery } from "@/lib/profile";
import { groupsForDay } from "@/lib/med-schedule";
import { useMeds } from "@/lib/meds-data";
import { VITAL_LABEL, type VitalReading } from "@/lib/native-health";
import {
  KIND_TEXT,
  OBS_TAGS,
  RETURN_OPTIONS,
  STATUS_TEXT,
  dayKeyOf,
  doctorKey,
  defaultKind,
  findSameVisit,
  fmtMoney,
  gaps,
  hasItem,
  history,
  isRegistered,
  kindOf,
  notesText,
  onWeekday,
  paidText,
  parseMoney,
  parseNotes,
  returnDateFrom,
  serializeNotes,
  spanText,
  suggestions,
  toggleItem,
  upcoming,
  visitStatus,
  type AfterVisit,
  type Appt,
  type Suggestion,
  type VisitKind,
  type VisitStatus,
} from "@/lib/appointments";
import {
  apptLine,
  apptSummary,
  apptsOfView,
  apptsByDay,
  doctorChips,
  filterDoctors,
  specialtyGroups,
  type ApptView,
} from "@/lib/appt-history";

export const Route = createFileRoute("/_authenticated/consultas")({
  validateSearch: z.object({
    v: z.enum(["lista", "nova", "medico", "resumo", "anotar", "registrar"]).optional(),
    // "medicos" e "relatorio" são antigos: abrem o Histórico e a tela Compartilhar.
    tab: z.enum(["proximas", "historico", "registrar", "medicos", "relatorio"]).optional(),
    id: z.string().optional(),
    /** 1 = abrir já com o assistente guiado por voz. */
    voz: z.number().optional(),
    // Para "marcar retorno" / "marcar com este médico": formulário já preenchido.
    doctor: z.string().optional(),
    specialty: z.string().optional(),
    place: z.string().optional(),
    date: z.string().optional(),
    kind: z.enum(["primeira", "retorno"]).optional(),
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
  ...(date ? { kind: "retorno" as const } : {}),
});

function Consultas() {
  const s = Route.useSearch();
  if (s.v === "medico") return <Medicos key={s.voz} voz={!!s.voz} />;
  if (s.v === "nova")
    return (
      <Nova
        key={s.voz}
        voz={!!s.voz}
        editId={s.id}
        prefill={{
          doctor: s.doctor,
          specialty: s.specialty,
          place: s.place,
          date: s.date,
          kind: s.kind,
        }}
      />
    );
  if (s.v === "resumo" && s.id) return <Resumo id={s.id} />;
  // "anotar" é o nome antigo de "registrar" (links antigos continuam funcionando).
  if ((s.v === "registrar" || s.v === "anotar") && s.id)
    return <Registrar key={s.voz} id={s.id} voz={!!s.voz} />;
  // Registrar sem consulta escolhida = aba "Registrar consulta".
  if (s.v === "registrar" || s.v === "anotar")
    return <Lista key={s.voz} tab="registrar" voz={!!s.voz} />;
  if (s.tab === "relatorio")
    return <Navigate to="/relatorios" search={{ p: "consultas" }} replace />;
  return <Lista tab={s.tab === "medicos" ? "historico" : (s.tab ?? "proximas")} voz={false} />;
}

// ---------- Cadastro médico ----------

/** Médicos cadastrados: cadastrar, corrigir e, tocando no nome, marcar consulta com ele. */
function Medicos({ voz }: { voz: boolean }) {
  const q = useList<Appt>("appointments", { order: "starts_at", ascending: true });
  const nav = Route.useNavigate();
  return (
    <Screen title="Minhas consultas" back mod="consultas" icon={CalendarDays}>
      <DataState q={q}>
        <DoctorPicker
          register
          appts={q.data ?? []}
          value=""
          voz={voz}
          onPick={(d) =>
            void nav({
              search: {
                v: "nova",
                doctor: d.name,
                ...(d.specialty ? { specialty: d.specialty } : {}),
                ...(d.place ? { place: d.place } : {}),
              },
            })
          }
        />
      </DataState>
    </Screen>
  );
}

// ---------- Lista: Próximas / Histórico / Registrar consulta ----------

type Tab = "proximas" | "historico" | "registrar";

function Lista({ tab, voz }: { tab: Tab; voz: boolean }) {
  const q = useList<Appt>("appointments", { order: "starts_at", ascending: true });
  const sym = useList<SymptomRow>("symptom_logs", { order: "logged_at", limit: 300 });
  const now = new Date();
  const all = q.data ?? [];
  const next = upcoming(all, now);
  const g = gaps(all);
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <Screen title="Minhas consultas" back mod="consultas" icon={CalendarDays}>
      <DataState q={q}>
        {tab === "proximas" ? (
          <div className="space-y-5">
            <Link to="/consultas" search={{ v: "nova" }} className={bigBtn("secondary")}>
              <Plus aria-hidden /> Marcar consulta
            </Link>
            {next.length ? (
              <section className="space-y-2">
                <h2 className="text-xl font-bold">
                  {next.length === 1 ? "1 consulta marcada" : `${next.length} consultas marcadas`}
                </h2>
                <ul className={ROWS} aria-label="Consultas marcadas">
                  {next.map((a, i) => (
                    <ApptCard
                      key={a.id}
                      a={a}
                      now={now}
                      gap={g[a.id]}
                      first={i === 0}
                      open={openId === a.id}
                      onToggle={() => setOpenId(openId === a.id ? null : a.id)}
                    />
                  ))}
                </ul>
              </section>
            ) : (
              <p className="text-xl">Nenhuma consulta marcada.</p>
            )}
            <Sugestoes list={suggestions(all, sym.data ?? [], now)} />
          </div>
        ) : null}

        {tab === "registrar" ? <RegistrarTab all={all} voz={voz} now={now} /> : null}
        {tab === "historico" ? (
          <div className="space-y-5">
            {/* "Registrar consulta" (o que aconteceu numa consulta) agora abre daqui. */}
            <Link to="/consultas" search={{ v: "registrar" }} className={bigBtn("outline")}>
              <NotebookPen aria-hidden /> Registrar consulta
            </Link>
            <HistoricoTab all={all} now={now} />
          </div>
        ) : null}
      </DataState>
    </Screen>
  );
}

const fmtDM = (d: string) =>
  new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
const fmtWeek = (d: string) =>
  new Date(d).toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "");

/** Parte que abre e fecha, com título e um resumo do que tem dentro. */
function Fold({
  title,
  sub,
  open,
  onToggle,
  children,
}: {
  title: ReactNode;
  sub?: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border-2 bg-card">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="press flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-xl font-bold">{title}</span>
          {sub ? <span className="block text-base text-muted-foreground">{sub}</span> : null}
        </span>
        {open ? (
          <ChevronUp className="size-8 shrink-0" aria-hidden />
        ) : (
          <ChevronDown className="size-8 shrink-0" aria-hidden />
        )}
      </button>
      {open ? <div className="space-y-2 px-3 pb-3">{children}</div> : null}
    </section>
  );
}

/** Linha curta de uma consulta para escolher e registrar. */
function PickRow({ a, now }: { a: Appt; now: Date }) {
  const st = visitStatus(a, now);
  return (
    <li>
      <Link
        to="/consultas"
        search={{ v: "registrar", id: a.id }}
        className="press flex min-h-16 items-center gap-3 rounded-xl border-2 bg-card px-3 py-2"
      >
        <span className="w-14 shrink-0 text-center leading-tight">
          <span className="block text-lg font-bold">{fmtDM(a.starts_at)}</span>
          <span className="block text-sm">{fmtWeek(a.starts_at)}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-lg font-bold">{a.doctor}</span>
          <span className="block truncate text-base text-muted-foreground">
            {a.specialty ?? STATUS_TEXT[st]}
          </span>
        </span>
        <NotebookPen className="size-7 shrink-0" aria-hidden />
      </Link>
    </li>
  );
}

// ---------- Aba Registrar consulta: curta e retrátil ----------

function RegistrarTab({ all, voz, now }: { all: Appt[]; voz: boolean; now: Date }) {
  const [mode, setMode] = useState<null | "form" | "voz">(voz ? "voz" : null);
  useVoiceHere(mode ? null : { to: "/consultas", v: "registrar", open: () => setMode("voz") });
  const [openNext, setOpenNext] = useState(false);
  const [openPend, setOpenPend] = useState(false);
  const pend = history(all, now)
    .filter((a) => visitStatus(a, now) === "pendente")
    .reverse();
  const next = upcoming(all, now);
  const btnOn = "mod-solid mod-edge";
  return (
    <div className="space-y-3">
      <button
        type="button"
        aria-expanded={mode === "form"}
        onClick={() => setMode(mode === "form" ? null : "form")}
        className={`press flex min-h-16 w-full items-center justify-center gap-2 rounded-2xl border-2 px-4 text-xl font-bold [&_svg]:size-7 ${mode === "form" ? btnOn : "bg-card"}`}
      >
        <NotebookPen aria-hidden /> Registrar consulta
        {mode === "form" ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
      </button>
      {mode === "form" ? (
        <div className="rounded-2xl border-2 mod-edge p-3">
          <RegistrarForm key="form" all={all} voz={false} />
        </div>
      ) : null}
      {mode === "voz" ? (
        <div className="rounded-2xl border-2 mod-edge p-3">
          <RegistrarForm key="voz" all={all} voz />
        </div>
      ) : null}

      {mode ? null : (
        <>
          <h2 className="pt-2 text-xl font-bold">Ou escolha uma consulta marcada</h2>
          {pend.length ? (
            <Fold
              title={`⏳ Esperando registro (${pend.length})`}
              sub="Já passaram. Toque para contar como foi."
              open={openPend}
              onToggle={() => setOpenPend(!openPend)}
            >
              <ul className="space-y-2">
                {pend.map((a) => (
                  <PickRow key={a.id} a={a} now={now} />
                ))}
              </ul>
            </Fold>
          ) : null}
          <Fold
            title={`📅 Marcadas (${next.length})`}
            sub={next[0] ? `Próxima: ${fmtDM(next[0].starts_at)} — ${next[0].doctor}` : "Nenhuma"}
            open={openNext}
            onToggle={() => setOpenNext(!openNext)}
          >
            {next.length ? (
              <ul className="space-y-2">
                {next.map((a) => (
                  <PickRow key={a.id} a={a} now={now} />
                ))}
              </ul>
            ) : (
              <p className="text-lg">Nenhuma consulta marcada.</p>
            )}
          </Fold>
        </>
      )}
    </div>
  );
}

// ---------- Aba Histórico: Registros ou Agendadas, resumo, médicos e meses ----------

/** Situação de cada consulta do histórico, com a cor da bolinha. */
const DONE_TEXT: Record<VisitStatus, [string, Tone]> = {
  proxima: ["Marcada", "ok"],
  pendente: ["Como foi?", "warn"],
  realizada: ["Feita", "ok"],
  nao_realizada: ["Não foi feita", "bad"],
};

function HistoricoTab({ all, now }: { all: Appt[]; now: Date }) {
  const { saved } = useDoctors(all);
  const [spec, setSpec] = useState("*");
  const [doc, setDoc] = useState("*");
  const hist = useOpenRows();
  const { remove } = useSave("appointments");
  const base = apptsOfView(all, "registros", now);
  // Só entram nos filtros as especialidades e os médicos que têm consulta no histórico.
  const groups = specialtyGroups(base, saved);
  const g = groups.find((x) => x.key === spec);
  const docs = doctorChips(g ? filterDoctors(base, g.doctors) : base);
  const picked = docs.find((d) => d.key === doc);
  const list = picked
    ? filterDoctors(base, [picked.key])
    : g
      ? filterDoctors(base, g.doctors)
      : base;
  useShareScope({
    type: "consultas",
    from: "",
    to: dayKeyOf(now),
    doctors: picked ? [picked.key] : (g?.doctors ?? []),
    filters: picked ? [picked.label] : g ? [g.label] : [],
  });
  const [shown, more] = useFirst(list, 8);
  const [head, ...rest] = apptSummary(list, "registros", now);
  // Da consulta mais antiga da lista até hoje.
  const oldest = list.at(-1);
  const charts = oldest
    ? apptsReport(list, spanDays(dayKeyOf(new Date(oldest.starts_at)), dayKeyOf(now)), now).charts
    : [];

  if (!base.length) return <p className="text-xl">Nenhuma consulta no histórico ainda.</p>;
  return (
    <div className="space-y-4">
      {docs.length > 1 || groups.length > 1 ? (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-2">
          <Pick
            label="Especialidade"
            all="Todas"
            value={g ? spec : "*"}
            options={groups.map((x) => ({ key: x.key, label: `${x.label} (${x.n})` }))}
            onChange={(v) => {
              setSpec(v);
              setDoc("*");
            }}
          />
          <Pick
            label="Médico"
            all="Todos"
            value={picked ? doc : "*"}
            options={docs.map((x) => ({ key: x.key, label: `${x.label} (${x.n})` }))}
            onChange={setDoc}
          />
        </div>
      ) : null}

      {rest.length ? (
        <More title="Resumo" sub={head}>
          <ul className="list-disc space-y-1 pl-6 text-lg">
            {[head, ...rest].map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </More>
      ) : (
        <p className="text-lg">{head}</p>
      )}

      <SpendCard items={apptSpend(list)} by="Por médico" />
      <ReportCharts charts={charts} />

      <div
        role="group"
        className="space-y-3 rounded-2xl border-2 bg-card p-3"
        aria-label="Consultas da mais nova à mais antiga"
      >
        {apptsByDay(shown).map((g) => (
          <HistDay key={g.day} title={dayYearTitle(g.day, dayKeyOf(now))}>
            {g.items.map((a) => {
              const st = visitStatus(a, now);
              const at = new Date(a.starts_at);
              const af = parseNotes(a.notes).after;
              return (
                <HistRow
                  key={a.id}
                  time={shortTime(`${pad2(at.getHours())}:${pad2(at.getMinutes())}`)}
                  title={a.doctor}
                  status={DONE_TEXT[st][0]}
                  tone={DONE_TEXT[st][1]}
                  sub={apptSub(a)}
                  open={hist.isOpen(a.id)}
                  onToggle={() => hist.toggle(a.id)}
                >
                  {a.place ? <p>📍 {a.place}</p> : null}
                  {af?.kind ? <p>{KIND_TEXT[af.kind]}</p> : null}
                  {af?.said ? <p>Orientações: {af.said}</p> : null}
                  {af?.next ? <p>Próximos passos: {af.next}</p> : null}
                  {af?.exams ? <p>Exames: {af.exams}</p> : null}
                  {af?.meds ? <p>Remédios: {af.meds}</p> : null}
                  {af?.returnDate ? (
                    <p>
                      {all.some((x) => x.id === af.returnId)
                        ? "Retorno marcado: "
                        : "Retorno: por volta de "}
                      {fmtShort(af.returnDate)}
                    </p>
                  ) : null}
                  {af && paidText(af) !== "—" ? <p>Valor: {paidText(af)}</p> : null}
                  {af?.notes ? <p>Observação: {af.notes}</p> : null}
                  <div className="grid gap-2">
                    <Link
                      to="/consultas"
                      search={{ v: "registrar", id: a.id }}
                      className={bigBtn(st === "pendente" ? "primary" : "secondary")}
                    >
                      <NotebookPen aria-hidden />
                      {st === "pendente" ? "Contar como foi" : "Editar o registro"}
                    </Link>
                    <Link to="/consultas" search={prefillOf(a)} className={bigBtn("outline")}>
                      <CalendarPlus aria-hidden /> Marcar de novo
                    </Link>
                    <DeleteButton
                      what="esta consulta"
                      note={af ? "O registro do que aconteceu nela também sai." : undefined}
                      onDelete={() => remove.mutateAsync(a.id)}
                    />
                  </div>
                </HistRow>
              );
            })}
          </HistDay>
        ))}
      </div>
      {more}
    </div>
  );
}

/** "Retorno · Cardiologia" */
const apptSub = (a: Appt) =>
  [kindOf(a) === "retorno" ? "Retorno" : "", a.specialty ? specialtyLabel(a.specialty) : ""]
    .filter(Boolean)
    .join(" · ");

/** Linha fechada de uma consulta: dia, médico, especialidade e um aviso à direita. */
function ApptRow({
  a,
  ...rest
}: { a: Appt } & Omit<Parameters<typeof DayRow>[0], "at" | "title" | "sub">) {
  return <DayRow at={new Date(a.starts_at)} title={a.doctor} sub={apptSub(a) || null} {...rest} />;
}

/** "Hoje", "Amanhã", "Em 6 dias". */
const whenText = (d: Date, now: Date) => {
  const day = (x: Date) => Date.UTC(x.getFullYear(), x.getMonth(), x.getDate());
  const n = Math.round((day(d) - day(now)) / 86400000);
  return n <= 0 ? "Hoje" : n === 1 ? "Amanhã" : `Em ${n} dias`;
};

/** Uma linha por consulta (dia, hora, médico); todas fechadas, abre só a que a pessoa tocar. */
function ApptCard({
  a,
  now,
  gap,
  first,
  open,
  onToggle,
}: {
  a: Appt;
  now: Date;
  gap?: { any?: number; sameDoctor?: number } | undefined;
  first: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const { remove } = useSave("appointments");
  const [alert, setAlert] = useState(false);
  const n = parseNotes(a.notes);
  const obs = notesText(n);
  const at = new Date(a.starts_at);
  const started = at.getTime() <= now.getTime();
  return (
    <ApptRow
      a={a}
      strong={first}
      warn={started}
      open={open}
      onToggle={onToggle}
      line={
        <>
          <span className="text-xl font-bold tabular-nums">
            {shortTime(`${pad2(at.getHours())}:${pad2(at.getMinutes())}`)}
          </span>{" "}
          <span className={started ? "text-base font-bold" : "text-base"}>
            {started ? "Como foi?" : whenText(at, now)}
          </span>
        </>
      }
    >
      <p className="first-letter:uppercase">{fmt(a.starts_at)}</p>
      {gap?.sameDoctor != null ? (
        <p className="text-base text-muted-foreground">
          {spanText(gap.sameDoctor)} depois da consulta anterior com este médico
        </p>
      ) : null}
      {a.place ? (
        <a
          className="press flex min-h-12 items-center text-lg underline"
          href={`https://maps.google.com/?q=${encodeURIComponent(a.place)}`}
          target="_blank"
          rel="noreferrer"
        >
          <MapPin className="mr-2 size-6 shrink-0" aria-hidden />
          {a.place}
        </a>
      ) : null}
      {obs ? <p className="mod-tint rounded-xl p-2 text-lg">📝 {obs}</p> : null}
      {a.questions.length ? (
        <p className="text-lg">
          ❓ {a.questions.length === 1 ? "1 pergunta" : `${a.questions.length} perguntas`} para
          levar
        </p>
      ) : null}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-2">
        {started ? (
          <Link
            to="/consultas"
            search={{ v: "registrar", id: a.id }}
            className={`${bigBtn("primary")} col-span-full`}
          >
            <NotebookPen aria-hidden /> Registrar como foi
          </Link>
        ) : null}
        {started ? null : (
          <BigButton
            variant="outline"
            aria-label="Avisar no celular"
            aria-expanded={alert}
            onClick={() => setAlert(!alert)}
          >
            <CalendarPlus aria-hidden /> Avisar
          </BigButton>
        )}
        <Link to="/consultas" search={{ v: "resumo", id: a.id }} className={bigBtn("secondary")}>
          <FileText aria-hidden /> Resumo
        </Link>
        <Link to="/consultas" search={{ v: "nova", id: a.id }} className={bigBtn("outline")}>
          <Pencil aria-hidden /> Editar
        </Link>
        <BigButton
          variant="outline"
          onClick={() => confirm("Apagar esta consulta?") && void remove.mutateAsync(a.id)}
        >
          <Trash2 aria-hidden /> Apagar
        </BigButton>
      </div>
      {alert && !started ? (
        <div className="rounded-xl border-2 mod-edge p-3">
          <CalendarButton spec={apptAlertSpec(a)} when="1 dia e 2 horas antes" />
        </div>
      ) : null}
    </ApptRow>
  );
}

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
          search={{ v: "registrar", id: s.appt.id }}
          className={bigBtn("secondary")}
        >
          <NotebookPen aria-hidden /> Registrar agora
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
    <section aria-label="Sugestões">
      <More
        tone="mod-edge"
        icon={<Lightbulb className="size-7 shrink-0" aria-hidden />}
        title={`Sugestões para você (${Math.min(items.length, 5)})`}
        sub={items[0]?.text}
      >
        <ul className="space-y-3">
          {items.slice(0, 5).map((s, i) => (
            <li key={i} className="space-y-2 rounded-xl bg-card">
              <p className="text-lg">{s.text}</p>
              {s.kind === "question" ? <p className="text-base italic">“{s.question}”</p> : null}
              {action(s)}
            </li>
          ))}
        </ul>
      </More>
    </section>
  );
}

// ---------- Registrar consulta (como foi o atendimento) ----------

/** Registrar uma consulta marcada (aberta pelo Histórico ou pelo cartão da consulta). */
function Registrar({ id, voz }: { id: string; voz: boolean }) {
  const q = useList<Appt>("appointments", { order: "starts_at", ascending: true });
  const all = q.data ?? [];
  const a = all.find((x) => x.id === id);
  return (
    <Screen title="Registrar consulta" back mod="consultas" icon={NotebookPen}>
      <DataState q={q}>
        {!a ? (
          <p className="text-xl">Consulta não encontrada.</p>
        ) : (
          <RegistrarForm key={a.id} a={a} all={all} voz={voz} />
        )}
      </DataState>
    </Screen>
  );
}

const pad2 = (n: number) => String(n).padStart(2, "0");

// Respostas prontas do registro: um toque no lugar de digitar.
const SAID = [
  "Está tudo bem",
  "Continuar o tratamento",
  "Diminuir o sal",
  "Diminuir o açúcar",
  "Beber mais água",
  "Caminhar",
  "Descansar",
  "Emagrecer",
];
const EXAMS = ["Sangue", "Urina", "Raio-X", "Ultrassom", "Coração", "Ressonância", "Tomografia"];
const MED_CHANGES = ["Nada mudou", "Remédio novo", "Mudou a dose", "Parou um remédio"];

function RegistrarForm({ a, all, voz }: { a?: Appt | undefined; all: Appt[]; voz: boolean }) {
  const { upsert, remove } = useSave("appointments");
  const { saved: doctors } = useDoctors(all);
  const nav = Route.useNavigate();
  const n = parseNotes(a?.notes);
  const af = n.after;
  const [doctor, setDoctor] = useState(a?.doctor ?? "");
  const [specialty, setSpecialty] = useState(a?.specialty ?? "");
  const [day, setDay] = useState(a ? dayKeyOf(new Date(a.starts_at)) : dayKeyOf(new Date()));
  const [kind, setKind] = useState<VisitKind | null | undefined>(af?.kind ?? n.kind);
  const [done, setDone] = useState<boolean | undefined>(
    af?.done ?? (a && new Date(a.starts_at) > new Date() ? undefined : true),
  );
  const [said, setSaid] = useState(af?.said ?? "");
  const [next, setNext] = useState(af?.next ?? "");
  const [exams, setExams] = useState(af?.exams ?? "");
  const [meds, setMeds] = useState(af?.meds ?? "");
  // Retorno já posto na agenda por este registro: editar aqui muda o mesmo compromisso.
  const linked = af?.returnId ? all.find((x) => x.id === af.returnId) : undefined;
  const linkedAt = linked ? new Date(linked.starts_at) : null;
  const [returnIn, setReturnIn] = useState(af?.returnIn ?? "");
  const [returnDate, setReturnDate] = useState(
    linkedAt ? dayKeyOf(linkedAt) : (af?.returnDate ?? ""),
  );
  const [returnTime, setReturnTime] = useState(
    linkedAt ? `${pad2(linkedAt.getHours())}:${pad2(linkedAt.getMinutes())}` : "",
  );
  // Os números são criados aqui: tentar salvar de novo nunca duplica.
  const [ids] = useState(() => ({ visit: crypto.randomUUID(), ret: crypto.randomUUID() }));
  const [part, setPart] = useState<string | null>(null);
  const [otherDay, setOtherDay] = useState(false);
  const [price, setPrice] = useState(
    af?.price != null ? af.price.toFixed(2).replace(".", ",") : "",
  );
  const [paid, setPaid] = useState<boolean | undefined>(af?.paid);
  const [obs, setObs] = useState(af?.notes ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ date?: string; appt: Appt; ret?: Appt } | null>(null);
  const [wizard, setWizard] = useState(voz);
  useVoiceHere({ to: "/consultas", v: "registrar", open: () => setWizard(true) });

  /** Dia e hora: mantém a hora da consulta marcada; consulta nova = agora (hoje) ou 9h. */
  const startsAt = (date = day) => {
    if (a) {
      const d0 = new Date(a.starts_at);
      if (dayKeyOf(d0) === date) return a.starts_at;
      return new Date(`${date}T${pad2(d0.getHours())}:${pad2(d0.getMinutes())}`).toISOString();
    }
    const now = new Date();
    if (date === dayKeyOf(now)) return new Date(now.getTime() - 60000).toISOString();
    return new Date(`${date}T09:00`).toISOString();
  };
  const date = day;
  const autoKind = doctor.trim() && date ? defaultKind(all, doctor, startsAt(), a?.id) : undefined;
  // null = a pessoa desmarcou: fica sem tipo.
  const k = kind === null ? undefined : (kind ?? autoKind);

  const pickReturn = (label: string) => {
    if (returnIn === label && returnDate) {
      // Tocar de novo desmarca.
      setReturnIn("");
      setReturnDate("");
      return;
    }
    applyReturn(label, day);
  };
  const applyReturn = (label: string, from: string) => {
    const d = returnDateFrom(startsAt(from || dayKeyOf(new Date())), label);
    setReturnIn(label);
    setReturnDate(d ? onWeekday(d) : "");
  };
  const setDate = (v: string) => {
    setDay(v);
    if (v && returnIn) applyReturn(returnIn, v);
  };

  /** Mostra o erro na tela e devolve para o assistente de voz falar. */
  const fail = (t: string) => {
    setErr(t);
    return t;
  };
  const salvar = async (): Promise<string | undefined> => {
    const d = doctor.trim();
    if (!d || !date) return fail("Preencha o médico e a data.");
    if (done === undefined) return fail("Responda se a consulta foi realizada: Sim ou Não.");
    if (done && date > dayKeyOf(new Date()))
      return fail("Essa data ainda não chegou. Confira a data da consulta.");
    const value = price.trim() ? parseMoney(price) : undefined;
    if (price.trim() && value === undefined) return fail("Não entendi o valor. Ex.: 150,00");
    // Não duplicar: consulta nova no mesmo dia e com o mesmo médico vira o registro dela.
    const same = findSameVisit(all, d, date, a?.id);
    if (a && same) return fail("Já existe outra consulta com este médico neste dia.");
    const target = a ?? same;
    const base = parseNotes(target?.notes);
    const after: AfterVisit = {
      ...(base.after ?? {}),
      done,
      at: new Date().toISOString(),
    };
    const put = <K extends keyof AfterVisit>(key: K, v: AfterVisit[K] | undefined) => {
      if (v === undefined || v === "") delete after[key];
      else after[key] = v;
    };
    put("kind", k);
    put("said", said.trim());
    put("next", next.trim());
    put("exams", exams.trim());
    put("meds", meds.trim());
    put("returnIn", returnIn);
    put("returnDate", returnDate);
    put("price", value);
    put("paid", paid);
    put("notes", obs.trim());
    const starts = target && !a ? target.starts_at : startsAt();
    const visitId = target?.id ?? ids.visit;
    // Com dia e hora, o retorno entra na agenda junto com o registro (os dois ou nenhum).
    let ret: Appt | undefined;
    if (done && returnDate && returnTime && !(linked && isRegistered(linked))) {
      const at = new Date(`${returnDate}T${returnTime}`);
      if (at <= new Date()) return fail("O dia do retorno já passou. Escolha outro dia.");
      const clash = linked ?? findSameVisit(all, d, returnDate, visitId);
      if (returnDate === dayKeyOf(new Date(starts)))
        return fail("O retorno não pode ser no mesmo dia da consulta.");
      ret = {
        id: clash?.id ?? ids.ret,
        doctor: d,
        specialty: specialty.trim() || null,
        place:
          clash?.place ??
          target?.place ??
          doctors.find((x) => doctorKey(x.name) === doctorKey(d))?.place ??
          null,
        starts_at: at.toISOString(),
        questions: clash?.questions ?? [],
        notes: serializeNotes({ ...parseNotes(clash?.notes), kind: "retorno" }),
      };
      put("returnId", ret.id);
    }
    setErr(null);
    try {
      const appt: Appt = {
        id: visitId,
        doctor: d,
        specialty: specialty.trim() || null,
        place: target?.place ?? null,
        starts_at: starts,
        questions: target?.questions ?? [],
        notes: serializeNotes({ ...base, after }),
      };
      await upsert.mutateAsync({ onConflict: "id", rows: ret ? [appt, ret] : [appt] });
      void logEvent("info", "Ação: consulta registrada", {
        extra: { realizada: done, novo: !target, retorno: !!ret },
      });
      if (ret) setSaved({ appt, ret });
      else if (done && returnDate && !linked) setSaved({ date: returnDate, appt });
      else if (!done) setSaved({ appt });
      else void nav({ search: { tab: "historico" } });
    } catch {
      return fail("Não consegui salvar. Tente de novo.");
    }
    return undefined;
  };

  const apagar = async () => {
    if (!a || !confirm("Apagar esta consulta e o registro dela?")) return;
    try {
      await remove.mutateAsync(a.id);
      void nav({ search: { tab: "historico" } });
    } catch {
      setErr("Não consegui apagar. Tente de novo.");
    }
  };

  const returns = RETURN_OPTIONS.map((r) => ({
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
  }));
  const went = (v: Values) => v["done"] !== false;
  const steps: WizardStep[] = [
    ...(a
      ? []
      : ([
          {
            id: "doctor",
            label: "Médico",
            words: ["medica", "doutor", "doutora", "nome", "clinica"],
            kind: "text",
            ask: "Qual é o nome do médico ou da clínica?",
            parse: doctorText,
          },
          {
            id: "specialty",
            label: "Especialidade",
            kind: "text",
            optional: true,
            ask: "Qual é a especialidade?",
            parse: (t) => parseSpecialty(t) ?? (cleanText(t) || undefined),
          },
          {
            id: "date",
            label: "Dia",
            words: ["data"],
            kind: "text",
            ask: "Que dia foi a consulta? Por exemplo: hoje, ontem ou dia quinze.",
            assume: () => dayKeyOf(new Date()),
            parse: (t) => parsePastDate(t),
            show: (v) => fmtDay(String(v)),
          },
        ] satisfies WizardStep[])),
    {
      id: "done",
      label: "Foi realizada",
      words: ["realizada"],
      kind: "yesno",
      initial: af?.done,
      assume: () => true,
      ask: "A consulta foi realizada? Diga sim ou não.",
    },
    {
      id: "kind",
      label: "Tipo",
      kind: "choice",
      optional: true,
      initial: kind ?? undefined,
      ask: "Foi a primeira consulta ou um retorno?",
      options: [
        { value: "primeira", label: "Primeira consulta", aliases: ["primeira", "primeira vez"] },
        { value: "retorno", label: "Retorno", aliases: ["volta", "voltei", "retornei"] },
      ],
    },
    {
      id: "said",
      label: "Orientações",
      words: ["orientacao", "o que o medico disse"],
      kind: "text",
      optional: true,
      initial: said,
      ask: "O que o médico orientou?",
      when: went,
    },
    {
      id: "next",
      label: "Próximos passos",
      words: ["recomendacoes", "recomendacao"],
      kind: "text",
      optional: true,
      initial: next,
      ask: "Quais são os próximos passos?",
      when: went,
    },
    {
      id: "ret",
      label: "Voltar em",
      words: ["voltar", "volta"],
      kind: "choice",
      optional: true,
      initial: returnIn,
      ask: "Quando voltar? Quinze dias, trinta dias, dois, três ou seis meses, ou um ano?",
      when: went,
      options: returns,
    },
    {
      id: "retDate",
      label: "Dia do retorno",
      words: ["data do retorno"],
      kind: "text",
      optional: true,
      ask: "Que dia é o retorno?",
      when: went,
      parse: (t) => parseDate(t),
      show: (v) => fmtDay(String(v)),
    },
    {
      id: "retTime",
      label: "Horário do retorno",
      words: ["hora do retorno"],
      kind: "times",
      single: true,
      optional: true,
      ...(returnTime ? { initial: [returnTime] } : {}),
      ask: "Que horas é o retorno?",
      when: went,
    },
    {
      id: "price",
      label: "Valor",
      words: ["preco"],
      kind: "number",
      optional: true,
      initial: af?.price,
      ask: "Quanto custou a consulta?",
      parse: parseSpokenMoney,
      show: (v) => fmtMoney(Number(v)),
    },
    {
      id: "paid",
      label: "Já foi paga",
      words: ["paga", "pago"],
      kind: "yesno",
      optional: true,
      initial: paid,
      ask: "A consulta já foi paga? Diga sim ou não.",
    },
  ];
  const onValue = (id: string, v: WizardValue) => {
    if (id === "doctor") setDoctor(String(v));
    if (id === "specialty") setSpecialty(String(v));
    if (id === "date" && v) setDate(String(v));
    if (id === "done" && typeof v === "boolean") setDone(v);
    if (id === "kind") setKind(v ? (String(v) === "retorno" ? "retorno" : "primeira") : undefined);
    if (id === "said") setSaid(String(v));
    if (id === "next") setNext(String(v));
    if (id === "ret" && v) applyReturn(String(v), day);
    if (id === "retDate" && v) {
      setReturnIn("");
      setReturnDate(String(v));
    }
    if (id === "retTime") setReturnTime((Array.isArray(v) ? String(v[0] ?? "") : "") || "");
    if (id === "price") setPrice(typeof v === "number" ? v.toFixed(2).replace(".", ",") : "");
    if (id === "paid") setPaid(typeof v === "boolean" ? v : undefined);
  };

  const area = "min-h-16 w-full rounded-xl border-2 border-input bg-card p-3 text-lg";
  const chip = (on: boolean) =>
    `press min-h-14 rounded-xl border-2 px-2 text-lg font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;
  const yesNo = (
    legend: string,
    value: boolean | undefined,
    set: (v: boolean | undefined) => void,
    hint?: string,
  ) => (
    <fieldset className="space-y-2">
      <legend className="text-lg font-bold">{legend}</legend>
      {hint ? <p className="text-base text-muted-foreground">{hint}</p> : null}
      <div className="grid grid-cols-2 gap-2">
        {([true, false] as const).map((b) => (
          <button
            type="button"
            key={String(b)}
            aria-pressed={value === b}
            className={chip(value === b)}
            onClick={() => set(value === b ? undefined : b)}
          >
            {b ? "Sim" : "Não"}
          </button>
        ))}
      </div>
    </fieldset>
  );

  const today = dayKeyOf(new Date());
  const yesterday = dayKeyOf(new Date(Date.now() - 86400000));
  const other = otherDay || (!!date && date !== today && date !== yesterday);
  const outroDia = () => {
    if (other) setDate("");
    setOtherDay(!other);
  };
  const days = [
    { label: "Hoje", key: today },
    { label: "Ontem", key: yesterday },
  ]
    .map((x) => ({
      label: x.label,
      on: !other && date === x.key,
      pick: () => {
        setDate(!other && date === x.key ? "" : x.key);
        setOtherDay(false);
      },
    }))
    .concat([{ label: "Outro dia", on: other, pick: outroDia }]);
  const dateField = (
    <EasyDate id="reg-date" label="Dia da consulta" side="past" value={date} onChange={setDate} />
  );
  /** Respostas prontas (um toque) e, embaixo, espaço para escrever. */
  const quick = (
    label: string,
    options: string[],
    value: string,
    set: (v: string) => void,
    hint: string,
  ) => (
    <>
      <div role="group" aria-label={label} className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            type="button"
            key={o}
            aria-pressed={hasItem(value, o)}
            className={`press min-h-12 rounded-xl border-2 px-3 text-base font-bold ${hasItem(value, o) ? "mod-solid mod-edge" : "bg-card"}`}
            onClick={() => set(toggleItem(value, o))}
          >
            {o}
          </button>
        ))}
      </div>
      <textarea
        aria-label={label}
        placeholder={hint}
        className={area}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </>
  );
  const timeText = returnTime ? ` às ${shortTime(returnTime)}` : "";
  const parts: {
    id: string;
    title: string;
    icon: ReactNode;
    sub: string;
    body: ReactNode;
    /** Aparece mesmo quando a consulta não aconteceu. */
    always?: boolean;
  }[] = [
    {
      id: "said",
      title: "O que o médico disse",
      icon: <MessageSquareText />,
      sub: [said, next].filter(Boolean).join(" · "),
      body: (
        <>
          {quick("O que o médico disse", SAID, said, setSaid, "Ou escreva aqui")}
          {next ? (
            <label className="block space-y-2 text-lg font-bold">
              Próximos passos
              <textarea className={area} value={next} onChange={(e) => setNext(e.target.value)} />
            </label>
          ) : null}
        </>
      ),
    },
    {
      id: "ret",
      title: "Marcar o retorno",
      icon: <CalendarPlus />,
      sub: returnDate ? `${returnDate.slice(8)}/${returnDate.slice(5, 7)}${timeText}` : "",
      body: (
        <>
          <p className="text-lg font-bold">Voltar em quanto tempo?</p>
          <div className="grid grid-cols-3 gap-2 letrao:grid-cols-2">
            {RETURN_OPTIONS.map((r) => (
              <button
                type="button"
                key={r.label}
                aria-pressed={returnIn === r.label}
                className={`${chip(returnIn === r.label)} !min-h-12 !px-1 !text-base`}
                onClick={() => pickReturn(r.label)}
              >
                {r.label}
              </button>
            ))}
          </div>
          <EasyDate
            id="returnDate"
            label="Dia do retorno"
            side="future"
            value={returnDate}
            onChange={(d) => {
              setReturnDate(d);
              setReturnIn("");
            }}
          />
          {returnDate ? (
            <>
              <EasyTime label="Horário do retorno" value={returnTime} onChange={setReturnTime} />
              <p className="mod-tint rounded-xl p-2 text-base">
                <b className="block first-letter:uppercase">
                  {fmtDay(returnDate)}
                  {timeText}
                </b>
                {returnTime
                  ? "Ao salvar, o retorno já entra na agenda."
                  : "Escolha o horário para pôr na agenda. Ainda não sabe? Salve assim e o app lembra você de marcar."}
              </p>
            </>
          ) : null}
        </>
      ),
    },
    {
      id: "exams",
      title: "Exames pedidos",
      icon: <FlaskConical />,
      sub: exams,
      body: quick("Exames pedidos", EXAMS, exams, setExams, "Outro exame"),
    },
    {
      id: "meds",
      title: "Mudança de remédio",
      icon: <Pill />,
      sub: meds,
      body: quick("Mudança de remédio", MED_CHANGES, meds, setMeds, "Qual remédio? O que mudou?"),
    },
    {
      id: "price",
      title: "Valor e pagamento",
      icon: <Wallet />,
      sub: [price && `R$ ${price}`, paid === true ? "Pago" : paid === false ? "Não pago" : ""]
        .filter(Boolean)
        .join(" · "),
      always: true,
      body: (
        <>
          <Field
            id="reg-price"
            label="Valor da consulta"
            inputMode="decimal"
            placeholder="Ex.: 150,00"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
          {yesNo("Foi paga?", paid, setPaid)}
        </>
      ),
    },
    {
      id: "obs",
      title: "Observações",
      icon: <Pencil />,
      sub: obs,
      always: true,
      body: (
        <textarea
          aria-label="Observações"
          placeholder="Escreva aqui"
          className={area}
          value={obs}
          onChange={(e) => setObs(e.target.value)}
        />
      ),
    },
    {
      id: "who",
      title: a ? "Médico, dia e tipo" : "Médico e tipo",
      icon: <Stethoscope />,
      sub: [doctor, k ? KIND_TEXT[k] : ""].filter(Boolean).join(" · "),
      always: true,
      body: (
        <>
          <Field
            id="reg-doctor"
            label="Médico"
            value={doctor}
            onChange={(e) => setDoctor(e.target.value)}
            autoComplete="off"
          />
          <Field
            id="reg-specialty"
            label="Especialidade"
            value={specialty}
            onChange={(e) => setSpecialty(e.target.value)}
            autoComplete="off"
          />
          {a ? dateField : null}
          <fieldset className="space-y-2">
            <legend className="text-lg font-bold">Tipo</legend>
            <div className="grid grid-cols-2 gap-2">
              {(["primeira", "retorno"] as const).map((x) => (
                <button
                  type="button"
                  key={x}
                  aria-pressed={k === x}
                  className={chip(k === x)}
                  onClick={() => setKind(k === x ? null : x)}
                >
                  {KIND_TEXT[x]}
                </button>
              ))}
            </div>
          </fieldset>
        </>
      ),
    },
  ];

  if (saved)
    return (
      <div className="space-y-4">
        <Success>{saved.ret ? "Registro salvo e retorno marcado!" : "Registro salvo!"}</Success>
        {saved.ret ? (
          <>
            <p className="text-xl">
              Retorno com <b>{saved.ret.doctor}</b>
              <br />
              <b className="inline-block first-letter:uppercase">{fmt(saved.ret.starts_at)}</b>
            </p>
            <CalendarButton spec={apptAlertSpec(saved.ret)} when="1 dia e 2 horas antes" />
            <Link to="/consultas" search={{ tab: "proximas" }} className={bigBtn("secondary")}>
              <CalendarDays aria-hidden /> Ver as próximas
            </Link>
          </>
        ) : saved.date ? (
          <>
            <p className="text-xl">
              O retorno é por volta de <b>{fmtShort(saved.date)}</b>. Quer marcar agora?
            </p>
            <Link
              to="/consultas"
              search={prefillOf(saved.appt, saved.date)}
              className={bigBtn("primary")}
            >
              <CalendarPlus aria-hidden /> Marcar o retorno
            </Link>
          </>
        ) : (
          <>
            <p className="text-xl">A consulta não foi realizada. Quer marcar outra data?</p>
            <Link to="/consultas" search={prefillOf(saved.appt)} className={bigBtn("primary")}>
              <CalendarPlus aria-hidden /> Marcar de novo
            </Link>
          </>
        )}
        <Link to="/consultas" search={{ tab: "historico" }} className={bigBtn("outline")}>
          Ver o histórico
        </Link>
      </div>
    );

  return (
    <div className="space-y-5">
      {a ? (
        <p className="text-xl">
          <b>{a.doctor}</b> — {fmt(a.starts_at)}
        </p>
      ) : null}
      {wizard ? (
        <VoiceWizard
          title="Registrar consulta"
          example="fui ontem no cardiologista doutor Paulo, ele disse para diminuir o sal, retorno dia vinte de março às dez horas."
          steps={steps}
          extract={(t) => fillVisit(t, new Date(), returns)}
          onValue={onValue}
          onFinish={salvar}
          onClose={() => setWizard(false)}
        />
      ) : null}
      {!a && !wizard ? (
        <DoctorPicker
          appts={all}
          value={doctor}
          next="Salvar e registrar consulta"
          onPick={(d) => {
            setDoctor(d.name);
            setSpecialty(d.specialty ?? "");
          }}
        />
      ) : null}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void salvar();
        }}
        className={wizard ? "hidden" : "space-y-3 [[data-only]~&]:hidden"}
        noValidate
      >
        {a ? null : (
          <fieldset className="space-y-2">
            <legend className="text-lg font-bold">Que dia foi?</legend>
            <div className="grid grid-cols-3 gap-2">
              {days.map((x) => (
                <button
                  type="button"
                  key={x.label}
                  aria-pressed={x.on}
                  className={`${chip(x.on)} !px-1 !text-base`}
                  onClick={x.pick}
                >
                  {x.label}
                </button>
              ))}
            </div>
            {days[2]?.on ? dateField : null}
          </fieldset>
        )}
        {yesNo("A consulta aconteceu?", done, setDone)}
        {/* Cada parte fica fechada e abre no toque; abrir uma fecha a outra. */}
        <div className="space-y-2">
          <h2 className="text-lg font-bold">
            {done === false ? "Mais detalhes" : "Como foi? Toque no que quiser contar"}
          </h2>
          <ul className={ROWS}>
            {parts
              .filter((p) => done !== false || p.always)
              .map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    aria-expanded={part === p.id}
                    onClick={() => setPart(part === p.id ? null : p.id)}
                    className="press flex min-h-16 w-full items-center gap-3 px-3 py-2 text-left"
                  >
                    <span
                      className={`flex size-11 shrink-0 items-center justify-center rounded-xl [&_svg]:size-6 ${p.sub ? "mod-solid" : "mod-tint"}`}
                      aria-hidden
                    >
                      {p.icon}
                    </span>
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="block text-lg font-bold leading-tight">{p.title}</span>
                      {p.sub ? <span className="block truncate text-base">{p.sub}</span> : null}
                    </span>
                    {part === p.id ? (
                      <ChevronUp className="size-6 shrink-0" aria-hidden />
                    ) : (
                      <ChevronDown className="size-6 shrink-0" aria-hidden />
                    )}
                  </button>
                  {part === p.id ? <div className="space-y-3 px-3 pb-4">{p.body}</div> : null}
                </li>
              ))}
          </ul>
        </div>
        {err ? <ErrorBox>{err}</ErrorBox> : null}
        <BigButton type="submit" loading={upsert.isPending}>
          {done && returnDate && returnTime ? "Salvar e marcar o retorno" : "Salvar registro"}
        </BigButton>
        {a ? (
          <BigButton type="button" variant="outline" onClick={() => void apagar()}>
            <Trash2 aria-hidden /> Apagar consulta
          </BigButton>
        ) : null}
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
    kind?: VisitKind | undefined;
  };
}) {
  const list = useList<Appt>("appointments", { order: "starts_at", ascending: true });
  const r = editId ? list.data?.find((x) => x.id === editId) : undefined;
  // Editar parte sempre do que está no banco, não do guardado no celular.
  if (editId && !list.isFetchedAfterMount)
    return (
      <Screen title="Editar consulta" back mod="consultas" icon={CalendarDays}>
        <Loading />
      </Screen>
    );
  return (
    <NovaForm
      key={r?.id ?? "nova"}
      voz={voz}
      loading={list.isLoading}
      r={r}
      all={list.data ?? []}
      prefill={prefill}
    />
  );
}

function NovaForm({
  voz,
  loading,
  r,
  all,
  prefill,
}: {
  voz: boolean;
  loading: boolean;
  r?: Appt | undefined;
  all: Appt[];
  prefill: {
    doctor?: string | undefined;
    specialty?: string | undefined;
    place?: string | undefined;
    date?: string | undefined;
    kind?: VisitKind | undefined;
  };
}) {
  const { save, upsert } = useSave("appointments");
  // O número nasce aqui: salvar de novo nunca duplica, e o aviso do celular usa o mesmo.
  const [newId] = useState(() => crypto.randomUUID());
  const [saved, setSaved] = useState<Appt | null>(null);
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
  const [kind, setKind] = useState<VisitKind | undefined>(n0.kind ?? prefill.kind);
  const [err, setErr] = useState<string | null>(null);
  const [wizard, setWizard] = useState(voz);
  const doctors = useDoctors(all);
  const saveDoctor = useSave("doctors").upsert;
  useVoiceHere(saved ? null : { to: "/consultas", v: "nova", open: () => setWizard(true) });
  useEffect(() => {
    if (voz) setWizard(true);
  }, [voz]);

  /** Mostra o erro na tela e devolve para o assistente de voz falar. */
  const fail = (t: string) => {
    setErr(t);
    return t;
  };
  const salvar = async (): Promise<string | undefined> => {
    const d = doctor.trim();
    if (!d || !date || !time) return fail("Escolha o médico, o dia e o horário.");
    // Não duplicar: mesmo médico no mesmo dia já está cadastrado.
    if (findSameVisit(all, d, date, r?.id))
      return fail("Já existe uma consulta com este médico neste dia. Abra ela para editar.");
    setErr(null);
    try {
      const appt: Appt = {
        id: r?.id ?? newId,
        doctor: d,
        specialty: specialty.trim() || null,
        place: place.trim() || null,
        starts_at: new Date(`${date}T${time}`).toISOString(),
        questions: qs,
        notes: serializeNotes({
          obs,
          tags,
          ...(kind ? { kind } : {}),
          ...(n0.after ? { after: n0.after } : {}),
        }),
      };
      if (r) await save.mutateAsync(appt);
      else await upsert.mutateAsync({ onConflict: "id", rows: [appt] });
      // Médico novo entra no cadastro sozinho: na próxima vez é só tocar no nome.
      if (doctors.q.isSuccess && !doctors.saved.some((x) => doctorKey(x.name) === doctorKey(d)))
        void saveDoctor
          .mutateAsync({
            onConflict: "id",
            rows: [
              {
                id: crypto.randomUUID(),
                name: d,
                specialty: specialty.trim() || null,
                place: place.trim() || null,
              },
            ],
          })
          .catch(() => undefined);
      void logEvent("info", r ? "Ação: consulta editada" : "Ação: consulta marcada");
      // Marcou agora ou mudou o dia/hora: oferece o aviso no calendário do celular.
      const changed = !r || new Date(r.starts_at).getTime() !== new Date(appt.starts_at).getTime();
      if (changed && new Date(appt.starts_at) > new Date()) {
        setSaved(appt);
        window.scrollTo(0, 0);
      } else void nav({ search: { tab: "proximas" } });
    } catch {
      return fail("Não consegui salvar. Tente de novo.");
    }
    return undefined;
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void salvar();
  };

  const tagOptions = OBS_TAGS.map((t) => ({ value: t, label: t, aliases: TAG_ALIASES[t] ?? [] }));
  const askOptions = QUESTIONS.map((q) => ({
    value: q,
    label: q,
    aliases: QUESTION_ALIASES[q] ?? [],
  }));
  const steps: WizardStep[] = [
    {
      id: "doctor",
      label: "Médico",
      words: ["medica", "doutor", "doutora", "nome", "clinica"],
      kind: "text",
      initial: doctor,
      ask: "Com qual médico ou clínica?",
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
      id: "date",
      label: "Dia",
      words: ["data"],
      kind: "text",
      initial: date,
      ask: "Que dia é a consulta? Por exemplo: amanhã, segunda-feira ou dia quinze.",
      parse: (t) => parseDate(t),
      show: (v) => fmtDay(String(v)),
    },
    {
      id: "time",
      label: "Horário",
      words: ["hora", "horas"],
      kind: "times",
      single: true,
      ...(time ? { initial: [time] } : {}),
      ask: "Que horas? Por exemplo: duas da tarde.",
    },
    {
      id: "place",
      label: "Onde",
      words: ["endereco", "local", "lugar"],
      kind: "text",
      optional: true,
      initial: place,
      ask: "Qual é o endereço?",
    },
    {
      id: "tags",
      label: "Lembrar de",
      words: ["lembrete", "lembretes", "lembrar"],
      kind: "multi",
      optional: true,
      ...(tags.length ? { initial: tags } : {}),
      ask: "Precisa lembrar de algo? Por exemplo: levar exames ou ir em jejum.",
      options: tagOptions,
    },
    {
      id: "questions",
      label: "Perguntas",
      words: ["pergunta"],
      kind: "multi",
      optional: true,
      ask: "Quer levar alguma pergunta para o médico? Por exemplo: exames ou efeito colateral.",
      options: askOptions,
    },
  ];
  const onValue = (id: string, v: WizardValue) => {
    if (id === "doctor") setDoctor(String(v));
    if (id === "specialty") setSpecialty(String(v));
    if (id === "date") setDate(String(v));
    if (id === "time" && Array.isArray(v) && v[0]) setTime(v[0]);
    if (id === "place") setPlace(String(v));
    if (id === "tags") setTags(Array.isArray(v) ? v.map(String) : []);
    if (id === "questions" && Array.isArray(v)) setQs([...new Set([...qs, ...v.map(String)])]);
  };
  const chip = (on: boolean) =>
    `press min-h-14 w-full rounded-xl border-2 px-3 text-left text-lg font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;
  const extraQs = qs.filter((q) => !QUESTIONS.includes(q));

  if (saved)
    return (
      <Screen title="Consulta marcada" back mod="consultas" icon={CalendarDays}>
        <div className="space-y-4">
          <Success>{r ? "Consulta mudada!" : "Consulta marcada!"}</Success>
          <p className="text-xl">
            <b>{saved.doctor}</b>
            <br />
            <span className="inline-block first-letter:uppercase">{fmt(saved.starts_at)}</span>
          </p>
          <h2 className="text-xl font-bold">Quer um aviso no celular?</h2>
          {r ? (
            <p className="text-lg">
              Se já tinha posto no calendário, apague o aviso antigo: ele está com o dia ou a hora
              de antes.
            </p>
          ) : null}
          <CalendarButton spec={apptAlertSpec(saved)} when="1 dia e 2 horas antes" />
          <Link to="/consultas" search={{ tab: "proximas" }} className={bigBtn("secondary")}>
            <CalendarDays aria-hidden /> Ver as próximas
          </Link>
        </div>
      </Screen>
    );

  return (
    <Screen
      title={r ? "Editar consulta" : "Marcar consulta"}
      back
      mod="consultas"
      icon={CalendarDays}
      voice={!wizard}
    >
      {/* Espera os médicos carregarem para completar "o cardiologista" com o nome. */}
      {wizard && (loading || doctors.q.isLoading) ? null : wizard ? (
        <VoiceWizard
          title="Marcar consulta"
          example="cardiologista, doutor Carlos, dia quinze, às duas da tarde, na rua das Flores."
          steps={steps}
          extract={(t) =>
            withDoctor(fillAppointment(t, new Date(), tagOptions, askOptions), doctors.list)
          }
          onValue={onValue}
          onFinish={salvar}
          onClose={() => setWizard(false)}
        />
      ) : null}
      {wizard ? null : (
        <DoctorPicker
          appts={all}
          value={doctor}
          onPick={(d) => {
            setDoctor(d.name);
            setSpecialty(d.specialty ?? "");
            if (d.place) setPlace(d.place);
          }}
        />
      )}
      <form
        onSubmit={submit}
        className={wizard ? "hidden" : "space-y-3 [[data-only]~&]:hidden"}
        noValidate
      >
        <EasyDate
          id="date"
          label="Dia"
          quick={quickFuture(dayKeyOf(new Date()))}
          value={date}
          onChange={setDate}
        />
        <EasyTime value={time} onChange={setTime} />
        <More
          sub={
            [place, ...tags, obs, qs.length ? `${qs.length} pergunta(s)` : ""]
              .filter(Boolean)
              .join(" · ") || "Endereço, lembretes e perguntas"
          }
        >
          <fieldset className="space-y-2">
            <legend className="text-lg font-bold">É consulta ou retorno?</legend>
            <div className="grid grid-cols-2 gap-2">
              {([undefined, "retorno"] as const).map((x) => (
                <button
                  type="button"
                  key={x ?? "consulta"}
                  aria-pressed={(kind === "retorno") === (x === "retorno")}
                  className={chip((kind === "retorno") === (x === "retorno"))}
                  onClick={() => setKind(kind === x ? undefined : x)}
                >
                  {x ? "Retorno" : "Consulta"}
                </button>
              ))}
            </div>
          </fieldset>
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
        </More>
        {err ? <ErrorBox>{err}</ErrorBox> : null}
        <BigButton type="submit" loading={save.isPending || upsert.isPending}>
          Salvar consulta
        </BigButton>
      </form>
    </Screen>
  );
}

/** Resumo para levar ao médico: imprimir ou salvar em PDF pelo celular, ou compartilhar. */
function Resumo({ id }: { id: string }) {
  const appts = useList<Appt>("appointments", { order: "starts_at", ascending: true });
  const sym = useList<SymptomRow>("symptom_logs", { order: "logged_at", limit: 200 });
  const vit = useList<VitalReading & { id: string }>("vital_signs", {
    order: "medido_em",
    all: true,
  });
  const { medications, logs, meds } = useMeds(30);
  const { data: p } = useQuery(titularQuery());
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
