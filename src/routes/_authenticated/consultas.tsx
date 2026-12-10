import { createFileRoute, Link } from "@tanstack/react-router";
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
import { parseDate, parsePastDate } from "@/lib/voice-tools";
import { useList, useSave } from "@/lib/db";
import { logEvent } from "@/lib/logger";
import { buildIcs, downloadIcs } from "@/lib/phone-links";
import { profileQuery } from "@/lib/profile";
import { groupsForDay } from "@/lib/med-schedule";
import { useMeds } from "@/lib/meds-data";
import { VITAL_LABEL, type VitalReading } from "@/lib/native-health";
import {
  KIND_TEXT,
  OBS_TAGS,
  RETURN_OPTIONS,
  STATUS_TEXT,
  dayKeyOf,
  daysBetween,
  defaultKind,
  findSameVisit,
  fmtMoney,
  gaps,
  history,
  isRegistered,
  notesText,
  paidText,
  parseMoney,
  parseNotes,
  registered,
  registeredDoctors,
  returnDateFrom,
  serializeNotes,
  spanText,
  suggestions,
  upcoming,
  visitStatus,
  type AfterVisit,
  type Appt,
  type Suggestion,
  type VisitKind,
  type VisitStatus,
} from "@/lib/appointments";

export const Route = createFileRoute("/_authenticated/consultas")({
  validateSearch: z.object({
    v: z.enum(["lista", "nova", "resumo", "anotar", "registrar"]).optional(),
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
  // "anotar" é o nome antigo de "registrar" (links antigos continuam funcionando).
  if (s.v === "registrar" || (s.v === "anotar" && s.id))
    return <Registrar id={s.id} voz={s.voz === 1} />;
  return <Lista tab={s.tab ?? "proximas"} />;
}

// ---------- Lista: Próximas / Histórico / Por médico ----------

type Tab = "proximas" | "historico" | "medicos" | "relatorio";

const fmtDate = (d: string) => new Date(d).toLocaleDateString("pt-BR");

function Lista({ tab }: { tab: Tab }) {
  const q = useList<Appt>("appointments", { order: "starts_at", ascending: true });
  const sym = useList<SymptomRow>("symptom_logs", { order: "logged_at", limit: 300 });
  const now = new Date();
  const all = q.data ?? [];
  const next = upcoming(all, now);
  const past = history(all, now);
  const pending = past.filter((a) => visitStatus(a, now) === "pendente").length;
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
        {tab === "proximas" ? (
          <div className="space-y-5">
            <Link
              to="/consultas"
              search={{ v: "nova" }}
              className={`${bigBtn("primary")} min-h-16 text-xl`}
            >
              <Plus aria-hidden /> Marcar consulta
            </Link>
            <Link to="/consultas" search={{ v: "registrar" }} className={bigBtn("outline")}>
              <NotebookPen aria-hidden /> Registrar consulta
            </Link>
            {next.length ? (
              <ul className="space-y-3" aria-label="Consultas marcadas">
                {next.map((a) => (
                  <ApptCard key={a.id} a={a} now={now} gap={g[a.id]} />
                ))}
              </ul>
            ) : (
              <p className="text-xl">Nenhuma consulta marcada.</p>
            )}
            <Sugestoes list={suggestions(all, sym.data ?? [], now)} />
          </div>
        ) : null}

        {tab === "historico" ? (
          <div className="space-y-5">
            <Link
              to="/consultas"
              search={{ v: "registrar" }}
              className={`${bigBtn("primary")} min-h-16 text-xl`}
            >
              <NotebookPen aria-hidden /> Registrar consulta
            </Link>
            {pending ? (
              <p className="mod-tint rounded-xl border-2 mod-edge p-3 text-lg">
                ⏳ <b>{pending}</b> consulta(s) esperando você dizer se foi realizada. Toque na
                linha para registrar.
              </p>
            ) : null}
            {past.length ? (
              <VisitTable list={past} now={now} caption="Histórico de consultas" />
            ) : (
              <p className="text-xl">Nenhuma consulta no histórico ainda.</p>
            )}
          </div>
        ) : null}

        {tab === "medicos" ? <PorMedico list={all} now={now} /> : null}
      </DataState>
    </Screen>
  );
}

function StatusText({ st }: { st: VisitStatus }) {
  const icon = { proxima: "📅", pendente: "⏳", realizada: "✅", nao_realizada: "❌" }[st];
  return (
    <span className="whitespace-nowrap font-bold">
      <span aria-hidden>{icon} </span>
      {STATUS_TEXT[st]}
    </span>
  );
}

/** Tabela cronológica. Tocar na linha abre o registro para ver ou editar. */
function VisitTable({ list, now, caption }: { list: Appt[]; now: Date; caption: string }) {
  const nav = Route.useNavigate();
  const open = (id: string) => void nav({ search: { v: "registrar", id } });
  return (
    <div className="space-y-2">
      <p className="text-base text-muted-foreground">
        Toque em uma linha para abrir ou editar. Arraste para o lado para ver todas as colunas.
      </p>
      <div className="overflow-x-auto rounded-2xl border-2 bg-card">
        <table className="w-full min-w-[36rem] border-collapse text-left text-base">
          <caption className="sr-only">{caption}</caption>
          <thead className="mod-tint">
            <tr>
              {["Data", "Médico", "Especialidade", "Tipo", "Realizada", "Valor pago"].map((h) => (
                <th key={h} scope="col" className="px-3 py-3 font-bold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.map((a) => {
              const af = parseNotes(a.notes).after;
              return (
                <tr
                  key={a.id}
                  className="cursor-pointer border-t-2 align-top hover:bg-muted"
                  onClick={() => open(a.id)}
                >
                  <td className="whitespace-nowrap px-3 py-3 font-bold">
                    <Link
                      to="/consultas"
                      search={{ v: "registrar", id: a.id }}
                      className="underline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {fmtDate(a.starts_at)}
                    </Link>
                  </td>
                  <td className="px-3 py-3 font-bold">{a.doctor}</td>
                  <td className="px-3 py-3">{a.specialty ?? "—"}</td>
                  <td className="px-3 py-3">{af?.kind ? KIND_TEXT[af.kind] : "—"}</td>
                  <td className="px-3 py-3">
                    <StatusText st={visitStatus(a, now)} />
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">{paidText(af)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ApptCard({
  a,
  now,
  gap,
}: {
  a: Appt;
  now: Date;
  gap?: { any?: number; sameDoctor?: number } | undefined;
}) {
  const { remove } = useSave("appointments");
  const n = parseNotes(a.notes);
  const obs = notesText(n);
  const started = new Date(a.starts_at).getTime() <= now.getTime();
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
      <div className="grid grid-cols-2 gap-2">
        {started ? (
          <Link
            to="/consultas"
            search={{ v: "registrar", id: a.id }}
            className={`${bigBtn("primary")} col-span-2`}
          >
            <NotebookPen aria-hidden /> Registrar como foi
          </Link>
        ) : null}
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
    </li>
  );
}

/** Por médico: só consultas registradas, em tabela; dá para escolher um médico. */
function PorMedico({ list, now }: { list: Appt[]; now: Date }) {
  const docs = registeredDoctors(list);
  const [sel, setSel] = useState("");
  const chosen = docs.find((d) => d.key === sel);
  const rows = registered(list, chosen?.doctor);
  if (!docs.length)
    return (
      <p className="text-xl">
        Ainda não há consultas registradas. Use “Registrar consulta” em Próximas ou Histórico.
      </p>
    );
  const intervals = rows.slice(1).map((a, i) => daysBetween(rows[i]?.starts_at ?? "", a.starts_at));
  const avg = intervals.length
    ? Math.round(intervals.reduce((s, n) => s + n, 0) / intervals.length)
    : undefined;
  const done = rows.filter((a) => visitStatus(a, now) === "realizada").length;
  const paid = rows.reduce((s, a) => {
    const af = parseNotes(a.notes).after;
    return af?.price != null && af.paid !== false ? s + af.price : s;
  }, 0);
  return (
    <div className="space-y-4">
      <label className="block space-y-2 text-lg font-bold">
        Escolha o médico
        <select
          className="min-h-14 w-full rounded-xl border-2 border-input bg-card px-3 text-lg"
          value={sel}
          onChange={(e) => setSel(e.target.value)}
        >
          <option value="">Todos os médicos</option>
          {docs.map((d) => (
            <option key={d.key} value={d.key}>
              {d.doctor}
              {d.specialty ? ` — ${d.specialty}` : ""} ({d.total})
            </option>
          ))}
        </select>
      </label>
      <div className="mod-tint space-y-1 rounded-2xl border-2 mod-edge p-4 text-lg">
        <p className="flex items-center gap-2 text-2xl font-bold">
          <Stethoscope className="size-7 shrink-0" aria-hidden />
          {chosen ? chosen.doctor : "Todos os médicos"}
        </p>
        {chosen?.specialty ? <p>{chosen.specialty}</p> : null}
        <p>
          <b>{rows.length}</b> registrada(s) · <b>{done}</b> realizada(s)
        </p>
        {chosen && avg != null ? (
          <p>
            Em média a cada <b>{spanText(avg)}</b>
          </p>
        ) : null}
        {paid > 0 ? (
          <p>
            Total pago: <b>{fmtMoney(paid)}</b>
          </p>
        ) : null}
      </div>
      <VisitTable
        list={rows}
        now={now}
        caption={chosen ? `Consultas com ${chosen.doctor}` : "Consultas registradas"}
      />
    </div>
  );
}

// ---------- Sugestões automáticas (só em Próximas, no final) ----------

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

// ---------- Registrar consulta (como foi o atendimento) ----------

function Registrar({ id, voz }: { id?: string | undefined; voz: boolean }) {
  const q = useList<Appt>("appointments", { order: "starts_at", ascending: true });
  const [novo, setNovo] = useState(false);
  const all = q.data ?? [];
  const a = id ? all.find((x) => x.id === id) : undefined;
  return (
    <Screen title="Registrar consulta" back mod="consultas" icon={NotebookPen} voice={false}>
      <DataState q={q}>
        {id && !a ? (
          <p className="text-xl">Consulta não encontrada.</p>
        ) : a || novo ? (
          <RegistrarForm key={a?.id ?? "nova"} a={a} all={all} voz={voz} />
        ) : (
          <Escolher all={all} onNova={() => setNovo(true)} />
        )}
      </DataState>
    </Screen>
  );
}

/** Qual consulta registrar: as que já passaram sem resposta primeiro, depois as próximas. */
function Escolher({ all, onNova }: { all: Appt[]; onNova: () => void }) {
  const now = new Date();
  const open = all.filter((a) => !isRegistered(a));
  const passed = open
    .filter((a) => new Date(a.starts_at).getTime() <= now.getTime())
    .sort((a, b) => b.starts_at.localeCompare(a.starts_at));
  const coming = open
    .filter((a) => new Date(a.starts_at).getTime() > now.getTime())
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const list = [...passed.slice(0, 8), ...coming.slice(0, 3)];
  return (
    <div className="space-y-4">
      <p className="text-xl font-bold">Qual consulta você quer registrar?</p>
      {list.length ? (
        <ul className="space-y-3">
          {list.map((a) => (
            <li key={a.id}>
              <Link
                to="/consultas"
                search={{ v: "registrar", id: a.id }}
                className="press block rounded-2xl border-2 mod-edge bg-card p-4"
              >
                <span className="block text-xl font-bold">
                  {a.doctor}
                  {a.specialty ? ` — ${a.specialty}` : ""}
                </span>
                <span className="block text-lg">
                  {fmtDate(a.starts_at)} · <StatusText st={visitStatus(a, now)} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-lg">Nenhuma consulta esperando registro.</p>
      )}
      <BigButton variant="outline" onClick={onNova}>
        <Plus aria-hidden /> Outra consulta (não estava marcada)
      </BigButton>
      <p className="text-base text-muted-foreground">
        Para mudar um registro já feito, abra a consulta na aba Histórico.
      </p>
    </div>
  );
}

const pad2 = (n: number) => String(n).padStart(2, "0");

function RegistrarForm({ a, all, voz }: { a?: Appt | undefined; all: Appt[]; voz: boolean }) {
  const { save, remove } = useSave("appointments");
  const nav = Route.useNavigate();
  const n = parseNotes(a?.notes);
  const af = n.after;
  const [doctor, setDoctor] = useState(a?.doctor ?? "");
  const [specialty, setSpecialty] = useState(a?.specialty ?? "");
  const [date, setDate] = useState(a ? dayKeyOf(new Date(a.starts_at)) : dayKeyOf(new Date()));
  const [kind, setKind] = useState<VisitKind | undefined>(af?.kind);
  const [done, setDone] = useState<boolean | undefined>(af?.done);
  const [said, setSaid] = useState(af?.said ?? "");
  const [next, setNext] = useState(af?.next ?? "");
  const [exams, setExams] = useState(af?.exams ?? "");
  const [meds, setMeds] = useState(af?.meds ?? "");
  const [returnIn, setReturnIn] = useState(af?.returnIn ?? "");
  const [returnDate, setReturnDate] = useState(af?.returnDate ?? "");
  const [price, setPrice] = useState(
    af?.price != null ? af.price.toFixed(2).replace(".", ",") : "",
  );
  const [paid, setPaid] = useState<boolean | undefined>(af?.paid);
  const [obs, setObs] = useState(af?.notes ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ date?: string; appt: Appt } | null>(null);
  const [wizard, setWizard] = useState(voz);
  // O assistente de voz pula orientações e retorno quando a consulta não foi realizada.
  const doneRef = useRef(done);
  doneRef.current = done;

  /** Dia e hora: mantém a hora da consulta marcada; consulta nova = agora (hoje) ou 9h. */
  const startsAt = () => {
    if (a) {
      const d0 = new Date(a.starts_at);
      if (dayKeyOf(d0) === date) return a.starts_at;
      return new Date(`${date}T${pad2(d0.getHours())}:${pad2(d0.getMinutes())}`).toISOString();
    }
    const now = new Date();
    if (date === dayKeyOf(now)) return new Date(now.getTime() - 60000).toISOString();
    return new Date(`${date}T09:00`).toISOString();
  };
  const autoKind = doctor.trim() && date ? defaultKind(all, doctor, startsAt(), a?.id) : undefined;
  const k = kind ?? autoKind;

  const pickReturn = (label: string) => {
    setReturnIn(label);
    setReturnDate(returnDateFrom(startsAt(), label) ?? "");
  };

  const salvar = async () => {
    const d = doctor.trim();
    if (!d || !date) return setErr("Preencha o médico e a data.");
    if (done === undefined) return setErr("Responda se a consulta foi realizada: Sim ou Não.");
    if (done && date > dayKeyOf(new Date()))
      return setErr("Essa data ainda não chegou. Confira a data da consulta.");
    const value = price.trim() ? parseMoney(price) : undefined;
    if (price.trim() && value === undefined) return setErr("Não entendi o valor. Ex.: 150,00");
    // Não duplicar: consulta nova no mesmo dia e com o mesmo médico vira o registro dela.
    const same = findSameVisit(all, d, date, a?.id);
    if (a && same) return setErr("Já existe outra consulta com este médico neste dia.");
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
    setErr(null);
    try {
      await save.mutateAsync({
        ...(target ? { id: target.id } : {}),
        doctor: d,
        specialty: specialty.trim() || null,
        starts_at: starts,
        notes: serializeNotes({ ...base, after }),
      });
      void logEvent("info", "Ação: consulta registrada", {
        extra: { realizada: done, novo: !target },
      });
      const appt: Appt = {
        id: target?.id ?? "",
        doctor: d,
        specialty: specialty.trim() || null,
        place: target?.place ?? null,
        starts_at: starts,
        questions: target?.questions ?? [],
        notes: null,
      };
      if (done && returnDate) setSaved({ date: returnDate, appt });
      else if (!done) setSaved({ appt });
      else void nav({ search: { tab: "historico" } });
    } catch {
      setErr("Não consegui salvar. Tente de novo.");
    }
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

  const steps: WizardStep[] = [
    ...(a
      ? []
      : ([
          { id: "doctor", kind: "text", ask: "Qual é o nome do médico ou da clínica?" },
          {
            id: "specialty",
            kind: "text",
            optional: true,
            ask: "Qual é a especialidade? Se não souber, diga pular.",
          },
          {
            id: "date",
            kind: "text",
            ask: "Que dia foi a consulta? Por exemplo: hoje, ontem ou dia quinze.",
            check: (v) => (parsePastDate(String(v)) ? undefined : "Não entendi o dia."),
            show: (v) => {
              const day = parsePastDate(String(v));
              return day ? fmtDay(day) : String(v);
            },
          },
        ] satisfies WizardStep[])),
    { id: "done", kind: "yesno", ask: "A consulta foi realizada? Diga sim ou não." },
    {
      id: "kind",
      kind: "choice",
      optional: true,
      ask: "Foi a primeira consulta ou um retorno?",
      options: [
        { value: "primeira", label: "Primeira consulta", aliases: ["primeira", "primeira vez"] },
        { value: "retorno", label: "Retorno", aliases: ["volta", "voltei", "retornei"] },
      ],
    },
    {
      id: "said",
      kind: "text",
      optional: true,
      ask: "Quais foram as orientações do médico? Se não quiser, diga pular.",
      when: () => doneRef.current !== false,
    },
    {
      id: "next",
      kind: "text",
      optional: true,
      ask: "Quais são as recomendações e os próximos passos? Se não houver, diga pular.",
      when: () => doneRef.current !== false,
    },
    {
      id: "ret",
      kind: "choice",
      optional: true,
      ask: "Quando voltar? Quinze dias, trinta dias, dois, três ou seis meses, ou um ano?",
      when: () => doneRef.current !== false,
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
    {
      id: "price",
      kind: "text",
      optional: true,
      ask: "Quanto custou a consulta? Fale o valor, ou diga pular.",
      check: (v) => (parseMoney(String(v)) !== undefined ? undefined : "Não entendi o valor."),
      show: (v) => {
        const m = parseMoney(String(v));
        return m !== undefined ? fmtMoney(m) : String(v);
      },
    },
    { id: "paid", kind: "yesno", optional: true, ask: "A consulta já foi paga? Diga sim ou não." },
  ];
  const onValue = (id: string, v: WizardValue) => {
    if (id === "doctor") setDoctor(String(v));
    if (id === "specialty") setSpecialty(String(v));
    if (id === "date") setDate(parsePastDate(String(v)) ?? date);
    if (id === "done" && typeof v === "boolean") {
      setDone(v);
      doneRef.current = v;
    }
    if (id === "kind") setKind(String(v) === "retorno" ? "retorno" : "primeira");
    if (id === "said") setSaid(String(v));
    if (id === "next") setNext(String(v));
    if (id === "ret") pickReturn(String(v));
    if (id === "price") {
      const m = parseMoney(String(v));
      if (m !== undefined) setPrice(m.toFixed(2).replace(".", ","));
    }
    if (id === "paid" && typeof v === "boolean") setPaid(v);
  };

  const area = "min-h-24 w-full rounded-xl border-2 border-input bg-card p-3 text-lg";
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

  if (saved)
    return (
      <div className="space-y-4">
        <Success>Registro salvo!</Success>
        {saved.date ? (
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
          steps={steps}
          finishAsk="Pronto. Posso salvar o registro?"
          onValue={onValue}
          onFinish={salvar}
          onClose={() => setWizard(false)}
        />
      ) : (
        <BigButton variant="primary" className="min-h-16 text-xl" onClick={() => setWizard(true)}>
          <Mic aria-hidden /> Registrar falando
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
        <Field
          id="reg-date"
          type="date"
          label="Data"
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
        <fieldset className="space-y-2">
          <legend className="text-lg font-bold">Tipo</legend>
          <div className="grid grid-cols-2 gap-2">
            {(["primeira", "retorno"] as const).map((x) => (
              <button
                type="button"
                key={x}
                aria-pressed={k === x}
                className={chip(k === x)}
                onClick={() => setKind(x)}
              >
                {KIND_TEXT[x]}
              </button>
            ))}
          </div>
        </fieldset>
        {yesNo(
          "Foi realizada?",
          done,
          setDone,
          "Enquanto não responder, a consulta fica pendente.",
        )}
        <label className="block space-y-2 text-lg font-bold">
          Orientações do médico
          <textarea className={area} value={said} onChange={(e) => setSaid(e.target.value)} />
        </label>
        <label className="block space-y-2 text-lg font-bold">
          Recomendações e próximos passos
          <textarea className={area} value={next} onChange={(e) => setNext(e.target.value)} />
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
        <Field
          id="reg-price"
          label="Valor da consulta (opcional)"
          inputMode="decimal"
          placeholder="Ex.: 150,00"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
        />
        {yesNo("Foi paga?", paid, setPaid)}
        <label className="block space-y-2 text-lg font-bold">
          Observações
          <textarea className={area} value={obs} onChange={(e) => setObs(e.target.value)} />
        </label>
        {err ? <ErrorBox>{err}</ErrorBox> : null}
        <BigButton type="submit" loading={save.isPending}>
          Salvar registro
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
  return <NovaForm key={r?.id ?? "nova"} voz={voz} r={r} all={list.data ?? []} prefill={prefill} />;
}

function NovaForm({
  voz,
  r,
  all,
  prefill,
}: {
  voz: boolean;
  r?: Appt | undefined;
  all: Appt[];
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
    // Não duplicar: mesmo médico no mesmo dia já está cadastrado.
    if (findSameVisit(all, d, date, r?.id))
      return setErr("Já existe uma consulta com este médico neste dia. Abra ela para editar.");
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
