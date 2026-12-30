import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { z } from "zod";
import {
  Pill,
  Plus,
  CalendarPlus,
  Pencil,
  Trash2,
  Minus,
  Mic,
  Check,
  Infinity as InfinityIcon,
  CalendarRange,
  HandHelping,
  Clock,
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  X,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
} from "lucide-react";
import { Loading, BigButton, ErrorBox, Field, Screen, Success, bigBtn } from "@/components/big-ui";
import { EasyDate } from "@/components/easy-date";
import { EasyTime } from "@/components/easy-time";
import { AsNeeded } from "@/components/as-needed";
import { DataState } from "@/components/data-state";
import { DoseGroupScreen } from "@/components/dose-group";
import { DayRow, ROWS } from "@/components/day-rows";
import { usePeriod } from "@/components/period-picker";
import { MedTimeline } from "@/components/med-timeline";
import { timeline } from "@/lib/med-timeline";
import { EditPending, EditTaken, ExcludeDose } from "@/components/taken-time";
import { StateBadge, useNow } from "@/components/med-ui";
import { VoiceWizard, type Values, type WizardStep } from "@/components/voice-wizard";
import {
  cleanText,
  fillDoses,
  fillMed,
  normalizeDose,
  purposeOf,
  takenAt,
  takenNames,
} from "@/lib/voice-fill";
import { matchWord } from "@/lib/voice-drugs";
import { More, useFirst } from "@/components/compact";
import { useVoiceHere } from "@/lib/voice-here";
import { medExtra, withExtra } from "@/lib/med-box";
import { MedPhoto } from "@/components/med-photo";
import { digitize, normalize } from "@/lib/voice-parser";
import { useSave } from "@/lib/db";
import { logEvent } from "@/lib/logger";
import { downloadIcs } from "@/lib/phone-links";
import {
  alarmIcs,
  alarmIcsUrl,
  googleCalendarLinks,
  platformOf,
  type AlarmSpec,
  type Platform,
} from "@/lib/phone-alarm";
import { profileQuery, titularQuery } from "@/lib/profile";
import { medSections, periodText } from "@/lib/med-sections";
import { startsLater, withSince } from "@/lib/med-since";
import { isDoubleTap } from "@/lib/taken-when";
import { LATE_DAYS, addSkipped, readSkipped, writeSkipped } from "@/lib/late-skip";
import {
  addDays,
  dayKey,
  groupsForDay,
  isAsNeededOn,
  LOW_STOCK_DAYS,
  nowKey,
  rruleFor,
  stockDaysLeft,
  allTimes,
  usageOf,
  USAGE_LABEL,
  type DoseLog,
  type Frequency,
  type UsageKind,
} from "@/lib/med-schedule";
import {
  toMedication,
  useDoseAnswer,
  useDoseChanges,
  useDoseDelete,
  useMeds,
  useMedsRange,
  type Answer,
  type DoseChangeRow,
  type MedRow,
} from "@/lib/meds-data";
import { DeleteButton } from "@/components/delete-button";
import { alarmOn, withAlarm } from "@/lib/med-history";
import {
  answerText,
  brDate,
  brTime,
  buildDoses,
  byDay,
  dayTitle,
  dosesByMed,
  filterDoses,
  fmtPct,
  shortTime,
  parseDay,
  slotsOf,
  stillToday,
  summarize,
  STATE_TEXT,
  type DoseEntry,
  type DoseState,
} from "@/lib/med-doses";

export const Route = createFileRoute("/_authenticated/remedios")({
  validateSearch: z.object({
    // "hoje" continua valendo (links antigos e comandos de voz) e abre a Agenda.
    v: z.enum(["agenda", "hoje", "lista", "novo", "historico", "relatorio"]).optional(),
    id: z.string().optional(),
    g: z.string().optional(),
    /** 1 = abrir já com o assistente guiado por voz. */
    voz: z.number().optional(),
  }),
  head: () => ({ meta: [{ title: "Meus remédios — Cuidar+" }] }),
  component: Remedios,
});

function Remedios() {
  const s = Route.useSearch();
  const v = s.v ?? "agenda";
  if (v === "novo") return <MedForm editId={s.id} voz={!!s.voz} key={s.voz} />;
  if (v === "lista") return <MedList />;
  if (v === "historico") return <Historico />;
  // O relatório agora fica na área Relatórios (barra de baixo); links antigos vão para lá.
  if (v === "relatorio") return <Navigate to="/relatorios" search={{ p: "remedios" }} replace />;
  return <Agenda key={s.voz} group={s.g} voz={!!s.voz} />;
}

const lista = (xs: string[]) =>
  xs.length > 1 ? `${xs.slice(0, -1).join(", ")} e ${xs.at(-1)}` : (xs[0] ?? "");

/** Registro avulso de remédio "só quando precisar" (hora exata em que tomou). */
function asNeededEntry(r: MedRow, today: string, at?: string): DoseEntry {
  const sf = at ?? nowKey(new Date());
  return {
    key: `${r.id}|${sf}`,
    medId: r.id,
    name: r.name,
    dosage: r.dosage,
    pills: Number(r.pills) || 1,
    purpose: r.purpose,
    scheduledFor: sf,
    date: at ? sf.slice(0, 10) : today,
    time: sf.slice(11),
    label: "",
    state: "pending",
    answeredAt: null,
    late: false,
    asNeeded: true,
    future: false,
  };
}

/** Quando a pessoa não disse a dose: o app não inventa. */
const NO_DOSE = "dose não informada";

const pillsText = (n: number) =>
  `${String(n).replace(".", ",")} ${n === 1 ? "comprimido" : "comprimidos"}`;

/** Botões Tomei / Não tomei de UMA dose: um toque marca, outro toque no mesmo desmarca. */
function AnswerButtons({
  d,
  busy,
  onAnswer,
}: {
  d: DoseEntry;
  busy: boolean;
  onAnswer: (d: DoseEntry, a: Answer) => void;
}) {
  const pick = (on: boolean, good: boolean) =>
    `press flex min-h-14 items-center justify-center gap-1 whitespace-nowrap rounded-xl border-2 px-1 text-lg font-bold disabled:opacity-60 [&_svg]:size-6 ${
      on
        ? good
          ? "border-success bg-success text-white"
          : "border-destructive bg-destructive text-destructive-foreground"
        : "bg-card"
    }`;
  return (
    <div role="group" aria-label={`Responder ${d.name}`} className="grid grid-cols-2 gap-2">
      <button
        type="button"
        aria-pressed={d.state === "taken"}
        disabled={busy}
        className={pick(d.state === "taken", true)}
        onClick={() => onAnswer(d, "taken")}
      >
        <Check aria-hidden /> Tomei
      </button>
      <button
        type="button"
        aria-pressed={d.state === "skipped"}
        disabled={busy}
        className={pick(d.state === "skipped", false)}
        onClick={() => onAnswer(d, "skipped")}
      >
        <X aria-hidden /> Não tomei
      </button>
    </div>
  );
}

type AnswerMsg = { ok: boolean; t: string; undo?: () => Promise<void> };

/** Aviso preso embaixo da tela: aparece onde quer que a pessoa esteja, com Desfazer. */
function AnswerToast({ msg, onClose }: { msg: AnswerMsg; onClose: () => void }) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!msg.ok) return;
    const t = setTimeout(() => close.current(), msg.undo ? 12000 : 6000);
    return () => clearTimeout(t);
  }, [msg]);
  return (
    <div className="fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 px-3">
      <div
        role={msg.ok ? "status" : "alert"}
        className={`mx-auto flex max-w-xl items-center gap-1 rounded-2xl border-2 p-1 pl-3 text-base font-bold leading-tight ${msg.ok ? "border-success bg-success-soft" : "border-destructive bg-card"}`}
      >
        <span className="min-w-0 flex-1">{msg.t}</span>
        {msg.undo ? (
          <button
            type="button"
            className="press min-h-12 shrink-0 rounded-xl border-2 bg-card px-3 text-base"
            onClick={() => void msg.undo?.()}
          >
            Desfazer
          </button>
        ) : null}
        <button
          type="button"
          aria-label="Fechar aviso"
          className="press flex size-12 shrink-0 items-center justify-center"
          onClick={onClose}
        >
          <X className="size-6" aria-hidden />
        </button>
      </div>
    </div>
  );
}

/** Liga a resposta da tela ao banco (mesma lógica para botões e voz). */
function useAnswerFlow(logs: DoseLog[]) {
  const { answer, isBusy } = useDoseAnswer();
  const erase = useDoseDelete();
  // Quando cada dose foi respondida ou desmarcada: toque duplo sem querer não desfaz.
  const last = useRef(new Map<string, number>());
  const undoing = useRef(new Set<string>());
  const [msg, setMsg] = useState<AnswerMsg | null>(null);
  const prevOf = (medId: string, sf: string) =>
    logs.find((l) => l.medicationId === medId && l.scheduledFor === sf)?.status;
  const run = async (doses: DoseEntry[], a: Answer, today: string) => {
    doses.forEach((d) => last.current.set(d.key, Date.now()));
    const ok = await answer(
      doses.map((d) => ({
        medicationId: d.medId,
        scheduledFor: d.scheduledFor,
        prev: prevOf(d.medId, d.scheduledFor),
        pills: d.pills,
      })),
      a,
    );
    const late = doses.some((d) => d.date < today && !d.asNeeded);
    const corr = doses.some((d) => d.state === "taken" || d.state === "skipped");
    if (!ok) setMsg({ ok: false, t: "Não consegui salvar. Confira a internet e toque de novo." });
    else
      setMsg({
        ok: true,
        t:
          a === "taken"
            ? `${corr ? "Corrigido" : "Pronto"}! Anotado que você tomou${late ? " (resposta tardia)" : ""}.`
            : a === "skipped"
              ? `${corr ? "Corrigido" : "Anotado"}: não tomou${late ? " (resposta tardia)" : ""}.`
              : "Vou lembrar de novo em 15 minutos.",
        // A dose some da lista ao responder: tocou errado, desfaz por aqui.
        ...(a !== "snoozed" && !corr ? { undo: () => undo(doses, a) } : {}),
      });
    return ok;
  };
  const undo = async (doses: DoseEntry[], a: Answer) => {
    setMsg(null);
    try {
      for (const d of doses)
        await erase({
          medicationId: d.medId,
          scheduledFor: d.scheduledFor,
          prev: a,
          pills: d.pills,
        });
      setMsg({ ok: true, t: "Desfeito." });
    } catch {
      setMsg({ ok: false, t: "Não consegui desfazer. Confira a internet e tente de novo." });
    }
  };
  /** Toque no botão: marca; tocar de novo na mesma resposta desmarca (a voz usa só `run`). */
  const toggle = async (d: DoseEntry, a: Answer, today: string) => {
    if (d.state !== a) return run([d], a, today);
    if (undoing.current.has(d.key) || isDoubleTap(last.current.get(d.key), Date.now())) return true;
    undoing.current.add(d.key);
    try {
      await erase({
        medicationId: d.medId,
        scheduledFor: d.scheduledFor,
        prev: d.state,
        pills: d.pills,
      });
      last.current.set(d.key, Date.now());
      setMsg({
        ok: true,
        t: d.asNeeded
          ? `Desmarcado: ${d.name}.`
          : `Desmarcado: ${d.name} das ${brTime(d.time)} ficou sem resposta.`,
      });
      return true;
    } catch {
      setMsg({ ok: false, t: "Não consegui desmarcar. Confira a internet e toque de novo." });
      return false;
    } finally {
      undoing.current.delete(d.key);
    }
  };
  return { run, toggle, msg, setMsg, isBusy };
}

function Agenda({ group, voz }: { group?: string | undefined; voz: boolean }) {
  const now = useNow();
  const today = dayKey(now);
  const from = addDays(today, -7);
  const to = addDays(today, 3);
  const { meds, doses, allMedications, medications, logs, rows } = useMedsRange(from);
  const { data: p } = useQuery(titularQuery());
  const { data: mine } = useQuery(profileQuery);
  const nav = Route.useNavigate();
  const flow = useAnswerFlow(logs);
  const [wizard, setWizard] = useState(voz);
  useVoiceHere({ to: "/remedios", v: "hoje", open: () => setWizard(true) });
  useEffect(() => {
    if (voz) setWizard(true);
  }, [voz]);

  const all = useMemo(
    () => buildDoses(allMedications, logs, from, to, now),
    [allMedications, logs, from, to, now],
  );
  const todayDoses = all.filter((d) => d.date === today && !d.asNeeded);
  const nowHM = nowKey(now).slice(11);
  const slots = slotsOf(stillToday(todayDoses, nowHM));
  const gone = todayDoses.length - stillToday(todayDoses, nowHM).length;
  // Sem resposta de dias anteriores: ficam na Agenda até responder ou tocar em "Pular"
  // (últimos LATE_DAYS dias; os mais antigos: aba Histórico → Corrigir).
  const lateFrom = addDays(today, -LATE_DAYS);
  const [skipped, setSkipped] = useState<string[]>(() => readSkipped());
  const pular = (ds: DoseEntry[]) => {
    const next = ds.reduce(
      (all, d) => addSkipped(all, d.key, (k) => (k.split("|")[1] ?? "").slice(0, 10) >= lateFrom),
      skipped,
    );
    writeSkipped(next);
    setSkipped(next);
  };
  const lateBtn =
    "press min-h-12 rounded-xl border-2 bg-card px-1 text-base font-bold leading-tight";
  const lateDays = byDay(
    all.filter(
      (d) =>
        d.date < today &&
        d.date >= lateFrom &&
        d.state === "missed" &&
        !d.asNeeded &&
        !skipped.includes(d.key),
    ),
  );
  const asNeeded = rows.filter((r) => isAsNeededOn(toMedication(r), now));
  const low = rows.filter((r) => {
    const d = stockDaysLeft(toMedication(r));
    return r.active && d !== undefined && d <= LOW_STOCK_DAYS;
  });

  const answer = (ds: DoseEntry[], a: Answer) => void flow.run(ds, a, today);

  // Tela do horário (aberta pelo alarme ou pela tela inicial).
  const open = groupsForDay(medications, now, logs).find((g) => g.time === group);
  // Remédios da vez para a voz: horário aberto ou os já no horário e sem resposta.
  const dueForVoice = open
    ? todayDoses.filter((d) => d.time === open.time && d.state === "pending")
    : todayDoses.filter((d) => d.state === "pending" && d.time <= nowHM);

  // Espera a lista carregar: antes disso, "tomei losartana" pareceria um remédio novo.
  const doseWizard =
    wizard && (meds.isLoading || doses.isLoading) ? null : wizard ? (
      <DoseWizard
        due={dueForVoice}
        others={all.filter(
          (d) =>
            !d.asNeeded &&
            ((d.date === today && d.state === "pending" && !dueForVoice.includes(d)) ||
              (d.date < today && d.state === "missed")),
        )}
        takenToday={todayDoses.filter((d) => d.state === "taken").map((d) => d.medId)}
        rows={rows.filter((r) => r.active)}
        today={today}
        onAnswer={(d, a) => flow.run([d], a, today)}
        onClose={() => setWizard(false)}
      />
    ) : null;

  const msgBox = flow.msg ? (
    flow.msg.ok ? (
      <Success>{flow.msg.t}</Success>
    ) : (
      <ErrorBox>{flow.msg.t}</ErrorBox>
    )
  ) : null;

  if (open) {
    const entryOf = (medId: string) =>
      todayDoses.find((d) => d.medId === medId && d.time === open.time);
    return (
      <Screen title="Hora do remédio" back mod="remedios" icon={Pill} voice={!wizard}>
        {doseWizard}
        {msgBox ? <div className="mb-4">{msgBox}</div> : null}
        <DoseGroupScreen
          group={open}
          now={now}
          elderName={p?.full_name?.split(" ")[0] ?? "Seu familiar"}
          familyPhone={mine?.emergency_phone ?? null}
          onTakeAll={() =>
            answer(
              todayDoses.filter((d) => d.time === open.time && d.state === "pending"),
              "taken",
            )
          }
          onItem={(id, st) => {
            const e = entryOf(id);
            if (e) void flow.toggle(e, st, today);
          }}
          extra={(id) => {
            const e = entryOf(id);
            return e ? (
              <>
                <EditTaken d={e} today={today} onSay={flow.setMsg} />
                <EditPending
                  d={e}
                  today={today}
                  onTake={() => flow.run([e], "taken", today)}
                  onSay={flow.setMsg}
                />
              </>
            ) : null;
          }}
        />
        <BigButton
          variant="outline"
          className="mt-5"
          onClick={() => void nav({ search: { v: "agenda" } })}
        >
          Ver os remédios do dia
        </BigButton>
      </Screen>
    );
  }

  const overdue = todayDoses.filter((d) => d.state === "pending" && d.time <= nowHM);
  return (
    <Screen title="Meus remédios" back mod="remedios" icon={Pill} voice={!wizard}>
      <DataState
        q={{ isLoading: meds.isLoading || doses.isLoading, error: meds.error ?? doses.error }}
      >
        <div className="space-y-3">
          {todayDoses.length || asNeeded.length ? doseWizard : null}
          {flow.msg ? <AnswerToast msg={flow.msg} onClose={() => flow.setMsg(null)} /> : null}
          {lateDays.length ? (
            <section aria-label="Ficaram sem resposta">
              <More
                tone="border-amber-600 !bg-amber-50"
                icon={<AlertTriangle className="size-7 shrink-0 text-amber-700" aria-hidden />}
                title="Ficaram sem resposta"
                sub={`${lateDays.reduce((n, d) => n + d.doses.length, 0)} de dias anteriores`}
              >
                {lateDays.map((day) => (
                  <div key={day.date} className="space-y-2">
                    <p className="text-lg font-bold">
                      {dayTitle(day.date, today)} ({day.doses.length})
                    </p>
                    {day.doses.length > 1 ? (
                      <div className="grid grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] gap-2">
                        <button
                          type="button"
                          className={lateBtn}
                          aria-label={`Tomei todos: ${dayTitle(day.date, today)}`}
                          onClick={() => answer(day.doses, "taken")}
                        >
                          Tomei todos
                        </button>
                        <button
                          type="button"
                          className={lateBtn}
                          aria-label={`Não tomei nenhum: ${dayTitle(day.date, today)}`}
                          onClick={() => answer(day.doses, "skipped")}
                        >
                          Não tomei
                        </button>
                        <button
                          type="button"
                          className={lateBtn}
                          aria-label={`Não lembro: ${dayTitle(day.date, today)}`}
                          onClick={() => pular(day.doses)}
                        >
                          Não lembro
                        </button>
                      </div>
                    ) : null}
                    <ul className="space-y-2">
                      {day.doses.map((d) => (
                        <LateDose
                          key={d.key}
                          d={d}
                          today={today}
                          busy={flow.isBusy(d.key)}
                          onAnswer={(x, a) => void flow.toggle(x, a, today)}
                          onTake={() => flow.run([d], "taken", today)}
                          onSkip={() => pular([d])}
                          onSay={flow.setMsg}
                        />
                      ))}
                    </ul>
                  </div>
                ))}
              </More>
            </section>
          ) : null}
          {asNeeded.length ? (
            <AsNeeded
              rows={asNeeded}
              logs={logs}
              today={today}
              isBusy={flow.isBusy}
              onTake={(r, at) => flow.run([asNeededEntry(r, today, at)], "taken", today)}
              onUndo={(r, at) =>
                void flow.toggle({ ...asNeededEntry(r, today, at), state: "taken" }, "taken", today)
              }
              onSay={flow.setMsg}
            />
          ) : null}
          {low.length ? (
            <p className="flex items-center gap-2 rounded-2xl border-2 border-destructive bg-card px-3 py-2 text-lg font-bold">
              <AlertTriangle className="size-6 shrink-0 text-destructive" aria-hidden />
              Está acabando: {lista(low.map((r) => r.name))}.
            </p>
          ) : null}

          <section aria-label="Hoje" className="space-y-2">
            <h2 className="text-xl font-bold first-letter:uppercase">
              Hoje,{" "}
              {now.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}
            </h2>
            {gone && !overdue.length ? (
              <p className="text-lg">
                Tudo respondido até agora ✓{" "}
                <Link
                  to="/remedios"
                  search={{ v: "historico" }}
                  className="inline-flex min-h-12 items-center font-bold underline"
                >
                  Ver no Histórico
                </Link>
              </p>
            ) : null}
            {todayDoses.length === 0 && asNeeded.length === 0 ? (
              <p className="text-xl">
                Nenhum remédio para hoje.{" "}
                {rows.length === 0
                  ? "Peça a um familiar para cadastrar na aba Cadastro remédio."
                  : ""}
              </p>
            ) : null}
            {overdue.length > 1 ? (
              <BigButton variant="secondary" onClick={() => answer(overdue, "taken")}>
                <CheckCheck aria-hidden /> Tomei todos até agora ({overdue.length})
              </BigButton>
            ) : null}
            {slots.map((s) => (
              <SlotCard
                key={s.time}
                time={s.time}
                label={s.label}
                doses={s.doses}
                later={s.time > nowHM}
                isBusy={flow.isBusy}
                onAnswer={(d, a) => void flow.toggle(d, a, today)}
                onAll={() =>
                  answer(
                    s.doses.filter((d) => d.state === "pending"),
                    "taken",
                  )
                }
                today={today}
                onTake={(d) => flow.run([d], "taken", today)}
                onSay={flow.setMsg}
              />
            ))}
          </section>

          <ProximosDias doses={all.filter((d) => d.date > today && !d.asNeeded)} today={today} />
        </div>
      </DataState>
    </Screen>
  );
}

/** Uma dose de outro dia sem resposta: tocar abre responder, dizer a hora certa ou excluir. */
function LateDose({
  d,
  today,
  busy,
  onAnswer,
  onTake,
  onSkip,
  onSay,
}: {
  d: DoseEntry;
  today: string;
  busy: boolean;
  onAnswer: (d: DoseEntry, a: Answer) => void;
  onTake: () => Promise<boolean>;
  onSkip: () => void;
  onSay: (m: { ok: boolean; t: string } | null) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <li className="rounded-xl border-2 bg-card px-3">
      <button
        type="button"
        aria-expanded={open}
        aria-label={`Editar: ${d.name}, ${dayTitle(d.date, today)}, ${brTime(d.time)}`}
        className="press flex min-h-12 w-full items-center gap-2 py-1 text-left"
        onClick={() => setOpen(!open)}
      >
        <span className="text-lg font-bold tabular-nums">{brTime(d.time)}</span>
        <span className="min-w-0 flex-1 break-words text-lg font-bold leading-tight">
          {d.name} <span className="text-base font-normal">{d.dosage}</span>
        </span>
        <Pencil className="size-5 shrink-0" aria-hidden />
      </button>
      {open ? (
        <div className="space-y-2 pb-3">
          <AnswerButtons d={d} busy={busy} onAnswer={onAnswer} />
          <EditPending d={d} today={today} onTake={onTake} onSay={onSay} />
          <button
            type="button"
            className="press min-h-12 w-full text-base font-semibold underline"
            onClick={onSkip}
          >
            Não lembro
          </button>
        </div>
      ) : null}
    </li>
  );
}

/** Um horário da Agenda ("Café da manhã – 08h00"), com Tomei / Não tomei em cada remédio. */
function SlotCard({
  time,
  label,
  doses,
  later = false,
  isBusy,
  onAnswer,
  onAll,
  today,
  onTake,
  onSay,
}: {
  time: string;
  label: string;
  doses: DoseEntry[];
  /** Ainda não chegou a hora: fica fechado, só com os nomes. */
  later?: boolean;
  isBusy: (key: string) => boolean;
  onAnswer: (d: DoseEntry, a: Answer) => void;
  onAll: () => void;
  today: string;
  onTake: (d: DoseEntry) => Promise<boolean>;
  onSay: (m: { ok: boolean; t: string } | null) => void;
}) {
  const pend = doses.filter((d) => d.state === "pending");
  const done = pend.length === 0;
  // Respondido: a caixa se fecha sozinha e fica na Agenda de hoje (sai quando a hora passar).
  const [open, setOpen] = useState(false);
  const [editKey, setEditKey] = useState<string | null>(null);
  /** "*" = tocou no horário: abre a edição de todos os que faltam nele. */
  const editing = (d: DoseEntry) => editKey === "*" || editKey === d.key;
  const folds = done || later;
  const show = !folds || open;
  const took = doses.filter((d) => d.state === "taken").length;
  const notTook = doses.filter((d) => d.state === "skipped").length;
  const doneText = [
    took ? `${took} tomado${took > 1 ? "s" : ""}` : "",
    notTook ? `${notTook} não tomado${notTook > 1 ? "s" : ""}` : "",
  ]
    .filter(Boolean)
    .join(", ");
  // Cores fixas da Agenda: amarelo = falta responder, verde = tomado, vermelho = não tomou.
  const itemCls = (d: DoseEntry) =>
    d.state === "taken"
      ? "border-success bg-success-soft"
      : d.state === "skipped"
        ? "border-destructive bg-card"
        : "border-yellow-500 bg-yellow-50";
  return (
    <section
      aria-label={`${label}, ${brTime(time)}`}
      className={`space-y-2 rounded-2xl border-2 px-3 py-1.5 ${done ? "border-success bg-success-soft" : later ? "bg-card" : "border-yellow-500 bg-yellow-50"}`}
    >
      <button
        type="button"
        onClick={() => (folds ? setOpen(!open) : setEditKey(editKey ? null : "*"))}
        aria-expanded={folds ? open : !!editKey}
        className="flex min-h-12 w-full items-center gap-3 text-left"
      >
        <span className="text-xl font-bold tabular-nums">{brTime(time)}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-bold leading-tight">{label}</span>
          <span className="block text-base leading-tight">
            {done ? (
              <>
                <span className="sr-only">Tudo respondido: </span>
                {notTook ? "" : "✓ "}
                {doneText}
              </>
            ) : later ? (
              lista(pend.map((d) => d.name))
            ) : pend.length > 1 ? (
              `${pend.length} para responder`
            ) : (
              ""
            )}
          </span>
        </span>
        {folds ? (
          open ? (
            <ChevronUp className="size-8 shrink-0" aria-hidden />
          ) : (
            <ChevronDown className="size-8 shrink-0" aria-hidden />
          )
        ) : (
          <Pencil className="size-6 shrink-0" aria-hidden />
        )}
      </button>
      {show ? (
        <ul className="space-y-2">
          {doses.map((d) => (
            <li
              key={d.key}
              className={
                doses.length === 1
                  ? "space-y-1 pb-1.5"
                  : `space-y-1 rounded-xl border-2 p-2 ${itemCls(d)}`
              }
            >
              <div className="flex flex-wrap items-start justify-between gap-x-2">
                <p className="text-lg font-bold">{d.name}</p>
                {/* Pendente já fica claro pelos botões. */}
                {d.state === "pending" ? null : <StateBadge d={d} />}
              </div>
              <p className="text-base">
                {d.dosage} · {pillsText(d.pills)}
                {d.purpose ? ` · para ${d.purpose}` : ""}
              </p>
              {d.answeredAt ? (
                <p className="text-base text-muted-foreground">
                  {d.state === "taken" ? "Tomou" : "Respondido"} {answerText(d)}
                </p>
              ) : null}
              <AnswerButtons d={d} busy={isBusy(d.key)} onAnswer={onAnswer} />
              <EditTaken d={d} today={today} onSay={onSay} />
              {d.state === "taken" || d.state === "skipped" ? (
                <ExcludeDose d={d} today={today} onSay={onSay} />
              ) : null}
              {d.state === "pending" && !later ? (
                <>
                  <button
                    type="button"
                    aria-expanded={editing(d)}
                    aria-label={`Editar ou excluir: ${d.name}`}
                    className="press flex min-h-12 w-full items-center justify-center gap-2 text-base font-semibold underline"
                    onClick={() => setEditKey(editing(d) ? null : d.key)}
                  >
                    <Pencil className="size-5" aria-hidden /> Editar ou excluir
                  </button>
                  {editing(d) ? (
                    <EditPending d={d} today={today} onTake={() => onTake(d)} onSay={onSay} />
                  ) : null}
                </>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {pend.length > 1 ? (
        <BigButton variant="secondary" onClick={onAll}>
          <CheckCheck aria-hidden /> Tomei todos ({pend.length})
        </BigButton>
      ) : null}
    </section>
  );
}

/** Um dia por vez; cada remédio aparece uma vez só, com todos os horários dele. */
function ProximosDias({ doses, today }: { doses: DoseEntry[]; today: string }) {
  const days = [1, 2, 3].map((i) => addDays(today, i));
  const [day, setDay] = useState(days[0] ?? today);
  if (!doses.length) return null;
  const at = (k: string) => dosesByMed(doses.filter((d) => d.date === k));
  const list = at(day);
  const n = at(days[0] ?? today).length;
  return (
    <section aria-label="Próximos dias">
      <More
        icon={<CalendarRange className="size-7 shrink-0" aria-hidden />}
        title="Próximos dias"
        sub={`Amanhã: ${n === 0 ? "nenhum remédio" : n === 1 ? "1 remédio" : `${n} remédios`}`}
      >
        <div role="group" aria-label="Escolher o dia" className="grid grid-cols-3 gap-2">
          {days.map((k) => {
            const [name = "", date = ""] = dayTitle(k, today).split(", ");
            return (
              <button
                key={k}
                type="button"
                aria-pressed={day === k}
                onClick={() => setDay(k)}
                className={`press flex min-h-14 flex-col items-center justify-center rounded-xl border-2 px-1 text-base font-bold leading-tight ${day === k ? "mod-solid mod-edge" : "bg-card"}`}
              >
                {name}
                <span className="text-sm font-normal">{date}</span>
              </button>
            );
          })}
        </div>
        {list.length ? (
          <ul className="divide-y-2" aria-label={`Remédios de ${dayTitle(day, today)}`}>
            {list.map((m) => (
              <li key={m.medId} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                <span
                  className="mod-tint flex size-11 shrink-0 items-center justify-center rounded-xl"
                  aria-hidden
                >
                  <Pill className="size-6" />
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xl font-bold leading-tight">{m.name}</p>
                  <p className="text-base">
                    {[
                      m.dosage === NO_DOSE ? "" : m.dosage,
                      m.pills === 1 && /gota|ml\b|colher|jato|spray|puff/i.test(m.dosage)
                        ? ""
                        : pillsText(m.pills),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <p className="flex flex-wrap gap-1.5">
                    {m.times.map((t) => (
                      <span
                        key={t}
                        className="mod-tint rounded-lg border-2 mod-edge px-2.5 text-lg font-bold tabular-nums"
                      >
                        {shortTime(t)}
                      </span>
                    ))}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-lg">Nenhum remédio neste dia.</p>
        )}
      </More>
    </section>
  );
}

/**
 * Assistente por voz: pergunta remédio por remédio ("Você tomou a Losartana 50 mg?").
 * Assim cada resposta vai para o remédio certo, com a mesma lógica dos botões.
 */
function DoseWizard({
  due,
  others,
  takenToday,
  rows,
  today,
  onAnswer,
  onClose,
}: {
  due: DoseEntry[];
  /** Mais tarde hoje ou sem resposta de outros dias: só entram quando a pessoa cita. */
  others: DoseEntry[];
  takenToday: string[];
  rows: MedRow[];
  today: string;
  onAnswer: (d: DoseEntry, a: Answer) => Promise<boolean>;
  onClose: () => void;
}) {
  const { upsert } = useSave("medications");
  // Congela as listas quando o assistente abre (a tela muda a cada resposta salva).
  const [{ list, more, meds }] = useState({ list: due, more: others, meds: rows });
  const vals = useRef<Values>({});
  const made = useRef<Record<string, string>>({}); // remédio novo já criado (se tentar de novo)
  const NOT_YET = /\b(ainda nao|mais tarde|vou tomar|daqui a pouco|depois eu tomo|depois tomo)\b/;
  const some = (v: Values) => Object.entries(v).some(([k, x]) => k !== "quando" && x !== "");
  const answerStep = (d: DoseEntry, extra: Partial<WizardStep>): WizardStep => ({
    id: `took:${d.key}`,
    label: d.name,
    kind: "yesno",
    // Respondeu pelo menos um? Os outros continuam pendentes, sem insistir.
    optional: some,
    ask: `${d.label}, ${brTime(d.time)}: você tomou ${d.name} ${d.dosage}?`,
    show: (v) =>
      `${v ? "tomei" : "não tomei"} (${d.date === today ? "" : `${dayTitle(d.date, today)}, `}${brTime(d.time)})`,
    ...extra,
  });
  const rowOf = (name: string) => {
    const w = normalize(name).split(" ")[0] ?? "";
    return meds.find((r) => wordsOfMed(r).some((n) => n === w || matchWord(w, [n]) === n));
  };
  /** Nome e princípio ativo: "tomei a losartana" vale para o Aradois cadastrado. */
  const alias = (medId: string) => {
    const m = meds.find((x) => x.id === medId);
    return m ? wordsOfMed(m) : [];
  };
  const toOther = (name: string) => {
    const r = rowOf(name);
    return r ? `med:${r.id}` : `novo:${name}`;
  };
  const nameOf = (v: string) =>
    v.startsWith("novo:") ? v.slice(5) : (meds.find((r) => r.id === v.slice(4))?.name ?? "");
  const isNew = (v: Values) =>
    Array.isArray(v["outros"]) && v["outros"].some((x) => x.startsWith("novo:"));
  const steps: WizardStep[] = [
    ...list.map((d) => answerStep(d, {})),
    ...more.map((d) =>
      answerStep(d, { optional: true, when: (v) => v[`took:${d.key}`] !== undefined }),
    ),
    {
      id: "outros",
      label: "Tomei",
      words: ["remedio", "nome"],
      kind: "multi",
      loose: true,
      optional: (v) => list.length > 0 || some(v),
      ask: "Qual remédio você tomou?",
      options: meds
        .filter((r) => r.frequency?.type === "as_needed")
        .map((r) => ({ value: `med:${r.id}`, label: r.name })),
      parse: (t) => {
        const n = takenNames(t, true);
        return n.length ? n.map(toOther) : undefined;
      },
      show: (v) => lista((Array.isArray(v) ? v : [String(v)]).map(nameOf)),
    },
    {
      id: "quando",
      label: "Quando",
      words: ["hora", "horario", "dia"],
      kind: "text",
      optional: true,
      when: (v) => Array.isArray(v["outros"]) && v["outros"].length > 0,
      assume: () => nowKey(new Date()),
      ask: "Que horas você tomou?",
      parse: (t) => (/\bagora\b/i.test(t) ? nowKey(new Date()) : takenAt(t, new Date())),
      show: (v) => `${dayTitle(String(v).slice(0, 10), today)}, ${brTime(String(v).slice(11))}`,
    },
    {
      id: "dose",
      label: "Dose",
      kind: "text",
      optional: true,
      when: isNew,
      ask: "Qual é a dose? Por exemplo: seis miligramas.",
      parse: (t) => normalizeDose(t) || undefined,
    },
  ];
  /** Doses e remédios citados na frase. */
  const read = (text: string) => {
    const at = takenAt(text, new Date());
    const day = at?.slice(0, 10) ?? today;
    const now = day === today ? list : [];
    // Já tomou hoje e a próxima ainda está longe: não marca a próxima por engano.
    const soon = nowKey(new Date(Date.now() + 2 * 3600000)).slice(11);
    const later = more.filter(
      (d) =>
        d.date === day &&
        !now.some((x) => x.medId === d.medId) &&
        !(day === today && takenToday.includes(d.medId) && d.time > soon),
    );
    // De cada remédio, só o primeiro horário que falta.
    const first = later.filter((d, i) => later.findIndex((x) => x.medId === d.medId) === i);
    const out: Values = fillDoses(text, [
      ...now.map((d) => ({ id: `took:${d.key}`, name: d.name, words: alias(d.medId) })),
      ...first.map((d) => ({
        id: `took:${d.key}`,
        name: d.name,
        words: alias(d.medId),
        extra: day === today,
      })),
    ]);
    const known = new Set([...now, ...first].map((d) => d.medId));
    const p = purposeOf(text);
    const named = takenNames(text);
    const byWhy = named.length || !p ? [] : meds.filter((r) => r.purpose === p);
    const ids = [...named.map(toOther), ...byWhy.map((r) => `med:${r.id}`)];
    if (byWhy.length || (p && !named.length)) {
      // "Tomei o da pressão": só ele, não todos os da vez.
      for (const k of Object.keys(out)) delete out[k];
      for (const d of [...now, ...first])
        if (byWhy.some((r) => r.id === d.medId)) out[`took:${d.key}`] = true;
    }
    const other = ids.filter((x) => !known.has(x.slice(4)));
    return {
      out,
      other,
      at,
      already: other.filter((x) => day === today && takenToday.includes(x.slice(4))),
    };
  };
  const extract = (text: string): Values => {
    const { out, other, at, already } = read(text);
    const add = other.filter((x) => !already.includes(x));
    const dose = add.some((x) => x.startsWith("novo:")) ? fillMed(text)["dosage"] : undefined;
    return {
      ...out,
      ...(add.length ? { outros: add } : {}),
      ...(at && (add.length || !Object.keys(out).length) ? { quando: at } : {}),
      ...(dose ? { dose } : {}),
    };
  };
  const save = async (): Promise<string | undefined> => {
    const v = vals.current;
    const fail = "Não consegui salvar. Confira a internet e tente de novo.";
    for (const d of [...list, ...more]) {
      const a = v[`took:${d.key}`];
      if (typeof a === "boolean" && !(await onAnswer(d, a ? "taken" : "skipped"))) return fail;
    }
    const at = typeof v["quando"] === "string" && v["quando"] ? v["quando"] : nowKey(new Date());
    for (const x of Array.isArray(v["outros"]) ? v["outros"] : []) {
      let r = meds.find((m) => `med:${m.id}` === x);
      if (!r) {
        // Remédio que ainda não existia: entra como "só quando precisar", sem alarme.
        const id = (made.current[x] ??= crypto.randomUUID());
        const row = {
          id,
          name: x.slice(5),
          dosage: v["dose"] ? String(v["dose"]) : NO_DOSE,
          pills: 1,
          times: [],
          frequency: { type: "as_needed" as const },
          start_date: at.slice(0, 10),
          active: true,
        };
        try {
          await upsert.mutateAsync({ onConflict: "id", rows: [row] });
        } catch {
          return fail;
        }
        r = {
          ...row,
          purpose: null,
          photo_url: null,
          end_date: null,
          stock: null,
          doctor: null,
          is_example: false,
        };
      }
      const e = asNeededEntry(r, today);
      const done = await onAnswer(
        { ...e, key: `${r.id}|${at}`, scheduledFor: at, date: at.slice(0, 10), time: at.slice(11) },
        "taken",
      );
      if (!done) return fail;
    }
    onClose();
    return undefined;
  };
  return (
    <VoiceWizard
      title="Remédios de agora"
      example={
        list.length > 1
          ? `tomei todos. Ou: tomei ${list[0]?.name}, mas não tomei ${list[1]?.name}.`
          : `tomei ${list[0]?.name ?? "dipirona"}.`
      }
      steps={steps}
      extract={extract}
      onHear={(t) => {
        if (NOT_YET.test(normalize(t))) return { end: "Tudo bem. Quando tomar, é só me contar." };
        if (!/\btom(ei|ou)\b/.test(normalize(t))) return undefined;
        const { out, other, already } = read(t);
        if (!already.length) return undefined;
        const names = lista(already.map(nameOf));
        return Object.keys(out).length || other.length > already.length
          ? { warn: `${names} já estava anotado hoje.` }
          : { end: `${names} já está anotado hoje. Não anotei de novo.` };
      }}
      onValue={(id, v) => {
        vals.current[id] = v;
      }}
      onFinish={save}
      onClose={onClose}
    />
  );
}

const SALTS = /^(cloridrato|maleato|besilato|succinato|potassic[oa]|sodic[oa]|calcic[oa])$/;
/** Palavras que identificam o remédio: primeiro nome e princípio ativo. */
const wordsOfMed = (r: MedRow): string[] => [
  normalize(r.name).split(" ")[0] ?? "",
  ...normalize(`${r.name} ${medExtra(r.frequency).ativo ?? ""}`)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 6 && !SALTS.test(w)),
];

/** Descrição da frequência ("Todo dia às 08h e 20h"). */
function scheduleText(r: MedRow): string {
  const f = r.frequency ?? { type: "daily" };
  if (f.type === "as_needed") return "Só quando precisar (sem alarme)";
  if (f.type === "interval")
    return `A cada ${f.everyHours} horas, a partir das ${brTime(f.firstTime)}`;
  const hs = lista([...(r.times ?? [])].sort().map(brTime));
  if (f.type === "weekdays")
    return `${lista(f.days.map((d) => WEEK[d] ?? "")).toLowerCase()}, às ${hs}`;
  return `Todo dia às ${hs}`;
}

/** Pede a permissão de notificação do celular (quando ainda não foi respondida). */
async function askNotify(): Promise<"granted" | "denied" | "unsupported"> {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  if (Notification.permission === "granted") return "granted";
  if (Notification.permission === "denied") return "denied";
  try {
    const p = await Notification.requestPermission();
    return p === "granted" ? "granted" : "denied";
  } catch {
    return "denied";
  }
}

/** Alarme do remédio para o celular: horários, dias e fim iguais aos do cadastro. */
function alarmSpec(r: MedRow, now = new Date()): AlarmSpec | null {
  const m = toMedication(r);
  if (m.frequency.type === "as_needed" || m.active === false) return null;
  let day = m.startDate > dayKey(now) ? m.startDate : dayKey(now);
  // Semana: o primeiro alarme precisa cair num dia marcado.
  if (m.frequency.type === "weekdays" && m.frequency.days.length) {
    for (let i = 0; i < 7; i++) {
      const [y, mo, da] = day.split("-").map(Number);
      if (m.frequency.days.includes(new Date(y ?? 2000, (mo ?? 1) - 1, da ?? 1).getDay())) break;
      day = addDays(day, 1);
    }
  }
  const [y, mo, da] = day.split("-").map(Number);
  const base = new Date(y ?? 2000, (mo ?? 1) - 1, da ?? 1);
  const times =
    m.frequency.type === "interval"
      ? allTimes({ ...m, startDate: "0000-01-01", endDate: null }, base)
      : [...new Set(m.times)].sort();
  if (!times.length) return null;
  return {
    title: `Cuidar+: ${r.name} ${r.dosage}`,
    details: `Tomar ${pillsText(Number(r.pills) || 1)}${r.purpose ? ` — para ${r.purpose}` : ""}. Depois responda no Cuidar+: Tomei ou Não tomei.`,
    day,
    times,
    rrule: rruleFor(m.frequency, m.endDate),
    uid: `med-${r.id}`,
  };
}

/** Horários para as etiquetas da lista ("8h"). */
const hours = (r: MedRow): string[] => {
  const f = r.frequency ?? { type: "daily" };
  if (f.type === "interval") return [`a cada ${f.everyHours}h`];
  return [...(r.times ?? [])].sort().map(shortTime);
};
/** Só o que foge do comum: dias da semana e data para acabar. */
const when = (r: MedRow): string =>
  [
    r.frequency?.type === "weekdays"
      ? lista(r.frequency.days.map((d) => WEEK[d] ?? "")).toLowerCase()
      : "",
    r.end_date ? `até ${brDate(r.end_date).slice(0, 5)}` : "",
  ]
    .filter(Boolean)
    .join(", ");

const sectionIcon = (Icon: typeof Pill, cls: string) => (
  <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${cls}`}>
    <Icon className="size-6" aria-hidden />
  </span>
);
/** Cada tipo de uso com a sua cor; "Só quando precisar" é roxo também no Registro. */
const SECTION_LOOK = {
  precisar: {
    tone: "border-violet-600 !bg-violet-50",
    icon: sectionIcon(HandHelping, "bg-violet-700 text-white"),
  },
  continuo: { tone: "mod-edge", icon: sectionIcon(InfinityIcon, "mod-solid") },
  periodo: { tone: "", icon: sectionIcon(CalendarRange, "mod-tint mod-text") },
  antigos: { tone: "!bg-muted", icon: sectionIcon(Clock, "bg-card") },
};

function SectionList({ meds, item }: { meds: MedRow[]; item: (r: MedRow) => ReactNode }) {
  const [first, more] = useFirst(meds, 8);
  return (
    <>
      <ul className="space-y-2">{first.map(item)}</ul>
      {more}
    </>
  );
}

function MedList() {
  const { meds, rows } = useMeds(1);
  const { save, remove } = useSave("medications");
  const [confirm, setConfirm] = useState<string | null>(null);
  const [bellOpen, setBellOpen] = useState<string | null>(null);
  const [opened, setOpen] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const plat: Platform =
    typeof navigator === "undefined"
      ? "other"
      : platformOf(navigator.userAgent, navigator.maxTouchPoints ?? 0);

  const setAlarm = async (r: MedRow, on: boolean) => {
    try {
      if (on && (await askNotify()) === "denied")
        setMsg({
          ok: false,
          t: "O celular não deixou o Cuidar+ avisar com o app aberto. O alarme do celular continua funcionando: toque em “Colocar o alarme no celular”.",
        });
      await save.mutateAsync({ id: r.id, frequency: withAlarm(r.frequency, on) });
      void logEvent(
        "info",
        on ? "Ação: alarme do remédio ligado" : "Ação: alarme do remédio desligado",
      );
      setMsg((m) =>
        m && !m.ok && on
          ? m
          : {
              ok: true,
              t: on
                ? `Alarme de ${r.name} ligado. Agora toque em “Colocar o alarme no celular”.`
                : `Alarme de ${r.name} desligado. Se ele já estava no celular, apague o evento “Cuidar+: ${r.name}” no calendário.`,
            },
      );
    } catch {
      setMsg({ ok: false, t: "Não consegui mudar o alarme. Tente de novo." });
    }
  };

  /** iPhone: abre o Calendário com o alarme; computador: baixa o arquivo. */
  const toPhone = (r: MedRow) => {
    const a = alarmSpec(r);
    if (!a) return;
    void logEvent("info", "Ação: alarme do remédio enviado ao celular", { extra: { plat } });
    if (plat === "ios") {
      window.location.href = alarmIcsUrl(import.meta.env["VITE_SUPABASE_URL"] as string, a);
      setMsg({
        ok: true,
        t: "No Calendário do iPhone, toque em “Adicionar todos”. O alarme vai tocar em cada horário.",
      });
    } else {
      downloadIcs(`cuidar-alarme-${r.name}`, alarmIcs(a));
      setMsg({ ok: true, t: "Abra o arquivo baixado para colocar os alarmes no calendário." });
    }
  };

  const today = dayKey(new Date());
  /** Um remédio da lista: nome, dose e horários; tocar abre os detalhes. */
  const item = (r: MedRow, old: boolean) => {
    const m = toMedication(r);
    const uso = usageOf(m);
    const canAlarm = uso !== "as_needed";
    const on = canAlarm && alarmOn(r.frequency);
    const spec = on ? alarmSpec(r) : null;
    const isOpen = opened === r.id;
    const left = stockDaysLeft(m);
    const lowStock = r.active && left !== undefined && left <= LOW_STOCK_DAYS;
    const panel = bellOpen === r.id && canAlarm;
    return (
      <li key={r.id} className="rounded-2xl border-2 bg-card">
        {/* Fechado: nome, dose e horários. Toque abre o resto. */}
        <button
          type="button"
          aria-expanded={isOpen}
          aria-label={`${r.name}, ${r.dosage}. ${scheduleText(r)}. Ver detalhes`}
          onClick={() => {
            setOpen(isOpen ? null : r.id);
            setConfirm(null);
            setBellOpen(null);
          }}
          className="press flex min-h-16 w-full items-center gap-3 px-3 py-2 text-left"
        >
          <span className="min-w-0 flex-1 space-y-1">
            <span className="block text-xl font-bold leading-tight">
              {r.name}{" "}
              <span className="text-base font-normal text-muted-foreground">
                {r.is_example ? "(EXEMPLO)" : r.dosage === NO_DOSE ? "" : r.dosage}
              </span>
            </span>
            <span className="flex flex-wrap items-center gap-1 text-base font-bold">
              {(uso === "as_needed" ? ["Se precisar"] : hours(r)).map((t) => (
                <span key={t} className="mod-tint rounded-lg px-2">
                  {t}
                </span>
              ))}
              {old && r.end_date ? (
                <span className="font-normal">{periodText(r.start_date, r.end_date, today)}</span>
              ) : when(r) ? (
                <span className="font-normal">{when(r)}</span>
              ) : null}
            </span>
            {lowStock ? (
              <span className="block text-base font-bold text-destructive">
                Está acabando: {r.stock} em casa
              </span>
            ) : null}
          </span>
          {canAlarm && !on ? (
            <BellOff className="size-6 shrink-0 text-muted-foreground" aria-hidden />
          ) : null}
          {isOpen ? (
            <ChevronUp className="size-7 shrink-0" aria-hidden />
          ) : (
            <ChevronDown className="size-7 shrink-0" aria-hidden />
          )}
        </button>
        {isOpen ? (
          <div className="space-y-3 border-t-2 p-3">
            <dl className="space-y-1 text-lg">
              {(
                [
                  ["Tomar", `${pillsText(Number(r.pills) || 1)} por vez`],
                  ["Quando", scheduleText(r)],
                  [
                    "Uso",
                    USAGE_LABEL[uso] +
                      (uso === "period" && r.end_date ? `, até ${brDate(r.end_date)}` : ""),
                  ],
                  ["Para", r.purpose],
                  ["Princípio ativo", medExtra(r.frequency).ativo],
                  ["Observação", medExtra(r.frequency).obs],
                  ["Médico", r.doctor],
                  ["Em casa", r.stock == null ? "" : String(r.stock).replace(".", ",")],
                ] as const
              )
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3">
                    <dt className="shrink-0 text-muted-foreground">{k}</dt>
                    <dd className="text-right font-bold">{v}</dd>
                  </div>
                ))}
            </dl>
            <div className={`grid gap-2 ${canAlarm ? "grid-cols-3" : "grid-cols-2"}`}>
              <Link
                to="/remedios"
                search={{ v: "novo", id: r.id }}
                className={`${bigBtn("outline")} flex-col gap-0 px-1 text-base`}
              >
                <Pencil aria-hidden /> Editar
              </Link>
              {canAlarm ? (
                <button
                  type="button"
                  aria-expanded={panel}
                  aria-label={`Alarme de ${r.name}: ${on ? "ligado" : "desligado"}`}
                  onClick={() => setBellOpen(panel ? null : r.id)}
                  className={`press flex min-h-14 flex-col items-center justify-center rounded-2xl border-2 px-1 text-base font-bold [&_svg]:size-7 ${on ? "mod-solid mod-edge" : "border-primary bg-card text-primary"}`}
                >
                  {on ? <BellRing aria-hidden /> : <BellOff aria-hidden />} Alarme
                </button>
              ) : null}
              {confirm === r.id ? (
                <BigButton
                  variant="danger"
                  className="flex-col gap-0 px-1 text-base"
                  onClick={() => void remove.mutateAsync(r.id).then(() => setConfirm(null))}
                >
                  Apagar mesmo
                </BigButton>
              ) : (
                <BigButton
                  variant="outline"
                  className="flex-col gap-0 px-1 text-base"
                  onClick={() => setConfirm(r.id)}
                >
                  <Trash2 aria-hidden /> Apagar
                </BigButton>
              )}
            </div>
            {confirm === r.id ? (
              <p className="text-base text-destructive">
                Apagar também apaga o histórico deste remédio. Se ele só parou de ser usado, prefira
                Editar e colocar a data de fim.
              </p>
            ) : null}

            {panel ? (
              <div className="space-y-3 rounded-xl border-2 mod-edge p-3">
                <p className="text-lg">Toca: {scheduleText(r)}.</p>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  disabled={save.isPending}
                  onClick={() => void setAlarm(r, !on)}
                  className={`press flex min-h-14 w-full items-center gap-3 rounded-xl border-2 px-4 text-left text-lg font-bold [&_svg]:size-7 ${on ? "mod-tint mod-edge" : "bg-muted"}`}
                >
                  {on ? <Bell aria-hidden /> : <BellOff aria-hidden />}
                  <span className="flex-1">Alarme {on ? "ligado" : "desligado"}</span>
                  <span className="text-base font-semibold underline">
                    {on ? "Desligar" : "Ligar"}
                  </span>
                </button>
                {spec && plat === "android" ? (
                  <div className="space-y-2">
                    <p className="text-lg font-bold">Colocar o alarme no celular</p>
                    <p className="text-base">
                      Abre o Google Agenda já repetindo. Toque em Salvar. Faça um horário de cada
                      vez.
                    </p>
                    {googleCalendarLinks(
                      spec,
                      Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo",
                    ).map((g) => (
                      <a
                        key={g.time}
                        href={g.url}
                        target="_blank"
                        rel="noreferrer"
                        className={bigBtn("secondary")}
                      >
                        <CalendarPlus aria-hidden /> Alarme das {brTime(g.time)}
                      </a>
                    ))}
                  </div>
                ) : spec ? (
                  <BigButton variant="secondary" onClick={() => toPhone(r)}>
                    <CalendarPlus aria-hidden /> Colocar o alarme no celular
                  </BigButton>
                ) : null}
                <Link to="/remedios" search={{ v: "novo", id: r.id }} className={bigBtn("outline")}>
                  <Clock aria-hidden /> Mudar horários
                </Link>
              </div>
            ) : null}
          </div>
        ) : null}
      </li>
    );
  };
  return (
    <Screen title="Meus remédios" back mod="remedios" icon={Pill}>
      <DataState q={meds}>
        <Link to="/remedios" search={{ v: "novo" }} className={`${bigBtn("secondary")} mb-3`}>
          <Plus aria-hidden /> Cadastrar remédio
        </Link>
        {msg ? (
          <div className="mb-4">
            {msg.ok ? <Success>{msg.t}</Success> : <ErrorBox>{msg.t}</ErrorBox>}
          </div>
        ) : null}
        {rows.length === 0 ? <p className="text-xl">Nenhum remédio cadastrado ainda.</p> : null}
        <div className="space-y-3">
          {medSections(rows, today).map((x) => (
            <More
              key={x.key}
              remember={`cadastro-${x.kind === "periodo" ? x.key : x.kind}`}
              title={x.title}
              sub={
                <>
                  <span className="block whitespace-normal leading-tight">
                    {x.meds.map((r) => r.name).join(", ")}
                  </span>
                  {x.note ? <b className="block first-letter:uppercase">{x.note}</b> : null}
                </>
              }
              tone={SECTION_LOOK[x.kind].tone}
              icon={SECTION_LOOK[x.kind].icon}
            >
              <SectionList meds={x.meds} item={(r) => item(r, x.kind === "antigos")} />
            </More>
          ))}
        </div>
      </DataState>
    </Screen>
  );
}

const COMMON_TIMES = [
  "06:00",
  "07:00",
  "08:00",
  "10:00",
  "12:00",
  "14:00",
  "16:00",
  "18:00",
  "20:00",
  "22:00",
];
const WEEK = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const USAGE_ICON = { continuous: InfinityIcon, period: CalendarRange, as_needed: HandHelping };
const USAGE_SHORT: Record<UsageKind, string> = {
  continuous: "Contínuo",
  period: "Por uns dias",
  as_needed: "Se precisar",
};
const USAGE_HINT: Record<UsageKind, string> = {
  continuous: "Todo dia, sem data para acabar",
  period: "Por alguns dias, tem data para acabar",
  as_needed: "Sem horário fixo; anota quando tomar",
};

/**
 * Cadastro feito uma vez (normalmente pelo familiar). Depois o idoso só marca TOMEI / NÃO TOMEI.
 * Pode ser preenchido tocando, digitando ou pelo assistente guiado por voz.
 */
function MedForm({ editId, voz }: { editId?: string | undefined; voz: boolean }) {
  const { meds, rows } = useMeds(1);
  const r = rows.find((x) => x.id === editId);
  // Editar: espera o remédio carregar antes de montar o formulário. Antes, aberto direto
  // pelo link, o formulário nascia vazio e a data de início virava "hoje" ao salvar.
  if (editId && !r && meds.isLoading) return <Loading />;
  return <MedFormInner key={r?.id ?? "novo"} editId={editId} voz={voz} />;
}

function MedFormInner({ editId, voz }: { editId?: string | undefined; voz: boolean }) {
  const { rows } = useMeds(1);
  const { save } = useSave("medications");
  const nav = Route.useNavigate();
  const r = rows.find((x) => x.id === editId);
  const [name, setName] = useState(r?.name ?? "");
  const [dosage, setDosage] = useState(r?.dosage ?? "");
  const [purpose, setPurpose] = useState(r?.purpose ?? "");
  const [ativo, setAtivo] = useState(medExtra(r?.frequency).ativo ?? "");
  const [obs, setObs] = useState(medExtra(r?.frequency).obs ?? "");
  const [doctor, setDoctor] = useState(r?.doctor ?? "");
  const [stock, setStock] = useState(r?.stock != null ? String(r.stock) : "");
  const [start, setStart] = useState(r?.start_date ?? dayKey(new Date()));
  const [end, setEnd] = useState(r?.end_date ?? "");
  const [times, setTimes] = useState<string[]>(r?.times?.length ? r.times : ["08:00"]);
  const [pills, setPills] = useState<number>(Number(r?.pills ?? 1));
  const initialFreq: Frequency = r?.frequency ?? { type: "daily" };
  const [freq, setFreq] = useState<Frequency>(
    initialFreq.type === "as_needed" ? { type: "daily" } : initialFreq,
  );
  const [uso, setUso] = useState<UsageKind>(
    r ? usageOf({ frequency: initialFreq, endDate: r.end_date }) : "continuous",
  );
  const [err, setErr] = useState<string | null>(null);
  const [wizard, setWizard] = useState(voz);
  useVoiceHere({ to: "/remedios", v: "novo", open: () => setWizard(true) });
  const [otherOpen, setOtherOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [other, setOther] = useState("");
  useEffect(() => {
    if (voz) setWizard(true);
  }, [voz]);

  /** Mostra o erro na tela e devolve para o assistente de voz falar. */
  const fail = (t: string) => {
    setErr(t);
    return t;
  };
  // Vale daqui para a frente: horário novo que já passou hoje só começa no próximo dia.
  const plan = {
    times: uso === "as_needed" ? [] : [...times].sort(),
    frequency: uso === "as_needed" ? ({ type: "as_needed" } as const) : freq,
  };
  const oldPlan = r ? { times: r.times ?? [], frequency: initialFreq } : undefined;
  // Remédio novo com começo escolhido num dia passado: respeita o dia que a pessoa escolheu.
  const back = !r && start < dayKey(new Date());
  const later = back ? [] : startsLater(plan, oldPlan, new Date());
  const salvar = async (): Promise<string | undefined> => {
    const n = name.trim();
    const d = dosage.trim();
    if (!n || !d) return fail("Preencha o nome e a dose.");
    if (uso !== "as_needed" && freq.type !== "interval" && times.length === 0)
      return fail("Escolha pelo menos um horário.");
    if (uso !== "as_needed" && freq.type === "weekdays" && freq.days.length === 0)
      return fail("Escolha os dias da semana.");
    if (uso === "period" && !end) return fail("Escolha até quando vai tomar.");
    if (uso === "period" && end < start) return fail("A data de fim é antes do começo.");
    setErr(null);
    try {
      await save.mutateAsync({
        ...(r ? { id: r.id } : {}),
        name: n,
        dosage: d,
        pills,
        times: plan.times,
        frequency: withExtra(
          uso === "as_needed"
            ? plan.frequency
            : withAlarm(back ? freq : withSince(plan, oldPlan, new Date()), alarmOn(initialFreq)),
          { ativo, obs },
        ),
        purpose: purpose.trim() || null,
        doctor: doctor.trim() || null,
        start_date: start || dayKey(new Date()),
        end_date: uso === "continuous" ? null : end || null,
        stock: stock.trim() ? Number(stock.replace(",", ".")) : null,
        active: true,
      });
      void logEvent("info", r ? "Ação: remédio editado" : "Ação: remédio cadastrado");
      void nav({ search: { v: "lista" } });
      return undefined;
    } catch {
      return fail("Não consegui salvar. Tente de novo.");
    }
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void salvar();
  };

  // Campos que o assistente de voz preenche e confere.
  const semana = useRef<number[]>(initialFreq.type === "weekdays" ? initialFreq.days : []);
  const steps: WizardStep[] = [
    {
      id: "name",
      label: "Remédio",
      words: ["nome", "nome do remédio"],
      kind: "text",
      initial: name,
      loose: true,
      ask: "Qual é o nome do remédio?",
      parse: (t) => fillMed(t)["name"] ?? (cleanText(t) || undefined),
    },
    {
      id: "dosage",
      label: "Dose",
      words: ["dosagem"],
      kind: "text",
      initial: dosage,
      ask: "Qual é a dose? Por exemplo: cinquenta miligramas.",
      parse: (t) => normalizeDose(t) || undefined,
      assume: () => NO_DOSE,
      check: (v) =>
        v === NO_DOSE || /\d|\bmei[oa]\b/.test(digitize(String(v)))
          ? undefined
          : "Não entendi a dose.",
    },
    {
      id: "pills",
      label: "Por vez",
      words: ["quantidade", "comprimidos por vez", "de cada vez"],
      kind: "number",
      initial: pills,
      ask: "Quantos comprimidos de cada vez?",
      show: (v) => pillsText(Number(v)),
      check: (v) =>
        typeof v === "number" && v > 0 && v <= 20 ? undefined : "Quantidade estranha.",
    },
    {
      id: "times",
      label: "Horários",
      words: ["horário", "hora", "horas"],
      kind: "times",
      ...(r?.times?.length ? { initial: r.times } : {}),
      ask: "Em quais horários? Por exemplo: oito da manhã e oito da noite.",
      assume: () => ["08:00"],
      when: (v) => v["uso"] !== "as_needed",
    },
    {
      id: "uso",
      label: "Uso",
      kind: "choice",
      initial: uso,
      ask: "É de uso contínuo, por um período, ou só quando precisar?",
      options: [
        {
          value: "continuous",
          label: "Uso contínuo",
          aliases: ["continuo", "todo dia", "sempre", "para sempre"],
        },
        {
          value: "period",
          label: "Por um período",
          aliases: ["periodo", "alguns dias", "tem fim", "por uns dias"],
        },
        {
          value: "as_needed",
          label: "Só quando precisar",
          aliases: ["quando precisar", "se precisar", "quando sentir", "se doer"],
        },
      ],
    },
    {
      id: "dias",
      label: "Quantos dias",
      words: ["dias", "duração"],
      kind: "number",
      ask: "Por quantos dias vai tomar?",
      optional: !!r?.end_date,
      when: (v) => v["uso"] === "period",
      show: (v) => `${v} dias`,
      check: (v) =>
        typeof v === "number" && v >= 1 && v <= 365 ? undefined : "Número de dias estranho.",
    },
    {
      id: "semana",
      label: "Dias da semana",
      kind: "multi",
      optional: true,
      ...(semana.current.length ? { initial: semana.current.map(String) } : {}),
      ask: "Em quais dias da semana?",
      when: (v) => v["uso"] !== "as_needed",
      options: WEEK.map((w, i) => ({
        value: String(i),
        label: w,
        aliases: [["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"][i] ?? w],
      })),
    },
    {
      id: "purpose",
      label: "Para que serve",
      words: ["para que e", "motivo", "serve"],
      kind: "text",
      optional: true,
      initial: purpose,
      ask: "Para que serve?",
      parse: (t) => fillMed(`para ${t}`)["purpose"] ?? (cleanText(t) || undefined),
    },
    {
      id: "stock",
      label: "Tem em casa",
      words: ["estoque", "caixa", "em casa"],
      kind: "number",
      optional: true,
      ...(stock ? { initial: Number(stock.replace(",", ".")) } : {}),
      ask: "Quantos comprimidos tem em casa?",
    },
    {
      id: "obs",
      label: "Observação",
      words: ["observacoes", "obs", "recado"],
      kind: "text",
      optional: true,
      initial: obs,
      ask: "Qual é a observação? Por exemplo: tomar depois de comer.",
    },
  ];
  const onValue = (id: string, v: unknown) => {
    if (id === "name") setName(String(v));
    if (id === "dosage") setDosage(String(v));
    if (id === "pills" && typeof v === "number") setPills(v);
    if (id === "uso") setUso(v as UsageKind);
    if (id === "dias" && typeof v === "number") setEnd(addDays(start, Math.round(v) - 1));
    if (id === "times" && Array.isArray(v)) setTimes(v.map(String));
    if (id === "semana") semana.current = Array.isArray(v) ? v.map(Number) : [];
    if (id === "times" || id === "semana")
      setFreq(
        semana.current.length && semana.current.length < 7
          ? { type: "weekdays", days: [...semana.current].sort() }
          : { type: "daily" },
      );
    if (id === "obs") setObs(String(v));
    if (id === "purpose") setPurpose(String(v));
    if (id === "stock") setStock(typeof v === "number" ? String(v) : "");
  };

  const chip = (on: boolean) =>
    `press min-h-14 rounded-xl border-2 text-lg font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;
  const input = "min-h-14 w-full rounded-xl border-2 border-input bg-card px-4 text-lg";

  const small = (on: boolean) =>
    `press min-h-12 rounded-xl border-2 px-1 text-base font-bold leading-tight ${on ? "mod-solid mod-edge" : "bg-card"}`;
  const card = "space-y-3 rounded-2xl border-2 bg-card p-3";
  const startInput = (
    <EasyDate id="start" label="Começa em" compact value={start} onChange={setStart} />
  );
  const endInput = (
    <EasyDate id="end" label="Termina em" compact side="future" value={end} onChange={setEnd} />
  );

  return (
    <Screen
      title={r ? "Editar remédio" : "Cadastrar remédio"}
      back
      mod="remedios"
      icon={Pill}
      voice={!wizard}
    >
      {wizard ? (
        <VoiceWizard
          title="Cadastrar remédio"
          example="losartana, cinquenta miligramas, um comprimido, às oito da manhã e às oito da noite, para pressão."
          steps={steps}
          extract={fillMed}
          onHear={(t) =>
            /\bdia sim\b.*\bdia nao\b/.test(normalize(t))
              ? {
                  warn: "Dia sim, dia não, o app ainda não marca. Escolha os dias da semana.",
                }
              : undefined
          }
          onValue={onValue}
          onFinish={salvar}
          onClose={() => setWizard(false)}
        />
      ) : null}
      {wizard ? null : (
        <MedPhoto
          onRead={(i) => {
            if (i.name) setName(i.name);
            if (i.dosage) setDosage(i.dosage);
            if (i.stock) setStock(String(i.stock));
            setAtivo(i.ingredient && i.ingredient !== i.name ? i.ingredient : "");
            setErr(null);
          }}
        />
      )}
      {/* Com o assistente aberto, ele é a tela: o formulário volta quando ele fecha. */}
      <form onSubmit={submit} className={wizard ? "hidden" : "space-y-4"} noValidate>
        <section aria-label="O remédio" className={card}>
          <h2 className="text-xl font-bold">1. O remédio</h2>
          <Field
            id="name"
            label="Nome"
            placeholder="Ex.: Losartana"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          {/* Lado a lado; com letra grande, um embaixo do outro. */}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-3">
            <Field
              id="dosage"
              label="Dose"
              placeholder="Ex.: 50 mg"
              value={dosage}
              onChange={(e) => setDosage(e.target.value)}
            />
            <div className="space-y-2" role="group" aria-label="Comprimidos por vez">
              <p className="text-lg font-bold">Por vez</p>
              <div className="flex min-h-14 items-center justify-between rounded-xl border-2 border-input bg-card">
                <button
                  type="button"
                  aria-label="Menos"
                  className="press flex size-12 items-center justify-center"
                  onClick={() => setPills(Math.max(0.5, pills - 0.5))}
                >
                  <Minus className="size-7" aria-hidden />
                </button>
                <span className="text-2xl font-bold" aria-live="polite">
                  {String(pills).replace(".", ",")}
                </span>
                <button
                  type="button"
                  aria-label="Mais"
                  className="press flex size-12 items-center justify-center"
                  onClick={() => setPills(pills + 0.5)}
                >
                  <Plus className="size-7" aria-hidden />
                </button>
              </div>
            </div>
          </div>
        </section>

        <section aria-label="Quando tomar" className={card}>
          <h2 className="text-xl font-bold">2. Quando tomar</h2>
          <div
            role="group"
            aria-label="Tipo de uso"
            className="grid grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] gap-2"
          >
            {(["continuous", "period", "as_needed"] as const).map((u) => {
              const Icon = USAGE_ICON[u];
              return (
                <button
                  type="button"
                  key={u}
                  aria-label={USAGE_LABEL[u]}
                  aria-pressed={uso === u}
                  className={`${small(uso === u)} flex min-h-20 flex-col items-center justify-center gap-1`}
                  onClick={() => setUso(uso === u ? "continuous" : u)}
                >
                  <Icon className="size-7 shrink-0" aria-hidden />
                  {USAGE_SHORT[u]}
                </button>
              );
            })}
          </div>
          {uso === "as_needed" ? (
            <p className="text-lg">
              Sem horário fixo. Na aba Agenda e registro ele fica no topo, com o botão TOMEI.
            </p>
          ) : null}

          {uso === "period" ? (
            <div className="space-y-2">
              <p className="text-lg font-bold">Por quantos dias?</p>
              <div className="grid grid-cols-4 gap-2">
                {[5, 7, 10, 14].map((d) => (
                  <button
                    type="button"
                    key={d}
                    aria-label={`${d} dias`}
                    aria-pressed={end === addDays(start, d - 1)}
                    className={small(end === addDays(start, d - 1))}
                    onClick={() => {
                      const e = addDays(start, d - 1);
                      setEnd(end === e ? "" : e);
                    }}
                  >
                    {d}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-3">
                {startInput}
                {endInput}
              </div>
            </div>
          ) : null}

          {uso !== "as_needed" ? (
            <>
              <div
                role="group"
                aria-label="Em quais dias"
                className="grid grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] gap-2"
              >
                {(["daily", "weekdays", "interval"] as const).map((t) => (
                  <button
                    type="button"
                    key={t}
                    aria-pressed={freq.type === t}
                    className={small(freq.type === t)}
                    onClick={() =>
                      setFreq(
                        t === "daily" || freq.type === t
                          ? { type: "daily" }
                          : t === "weekdays"
                            ? { type: "weekdays", days: [1, 2, 3, 4, 5] }
                            : { type: "interval", everyHours: 8, firstTime: "06:00" },
                      )
                    }
                  >
                    {t === "daily" ? "Todo dia" : t === "weekdays" ? "Alguns dias" : "De X em X h"}
                  </button>
                ))}
              </div>
              {freq.type === "weekdays" ? (
                <div className="grid grid-cols-7 gap-1">
                  {WEEK.map((d, i) => (
                    <button
                      type="button"
                      key={d}
                      className={chip(freq.days.includes(i))}
                      onClick={() =>
                        setFreq({
                          type: "weekdays",
                          days: freq.days.includes(i)
                            ? freq.days.filter((x) => x !== i)
                            : [...freq.days, i],
                        })
                      }
                    >
                      {d}
                    </button>
                  ))}
                </div>
              ) : null}
              {freq.type === "interval" ? (
                <div className="grid grid-cols-2 gap-2">
                  {[4, 6, 8, 12].map((h) => (
                    <button
                      type="button"
                      key={h}
                      className={chip(freq.everyHours === h)}
                      onClick={() => setFreq({ ...freq, everyHours: h })}
                    >
                      A cada {h}h
                    </button>
                  ))}
                  <label className="col-span-2 text-lg font-bold">
                    Primeira dose do dia
                    <select
                      className="mt-1 min-h-14 w-full rounded-xl border-2 bg-card px-3 text-lg"
                      value={freq.firstTime}
                      onChange={(e) => setFreq({ ...freq, firstTime: e.target.value })}
                    >
                      {COMMON_TIMES.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </label>
                </div>
              ) : freq.type !== "as_needed" ? (
                <div className="space-y-2">
                  <p className="text-lg font-bold">Horários</p>
                  <div className="grid grid-cols-4 gap-2">
                    {[
                      ...COMMON_TIMES,
                      ...times.filter((t) => !COMMON_TIMES.includes(t)).sort(),
                    ].map((t) => (
                      <button
                        type="button"
                        key={t}
                        aria-pressed={times.includes(t)}
                        className={small(times.includes(t))}
                        onClick={() =>
                          setTimes(times.includes(t) ? times.filter((x) => x !== t) : [...times, t])
                        }
                      >
                        {t.replace(":00", "h").replace(":", "h")}
                      </button>
                    ))}
                    <button
                      type="button"
                      aria-label="Outro horário"
                      aria-expanded={otherOpen}
                      className={`${small(false)} col-span-2 flex items-center justify-center gap-1 border-dashed`}
                      onClick={() => setOtherOpen(!otherOpen)}
                    >
                      <Clock className="size-5" aria-hidden /> Outro
                    </button>
                  </div>
                  {otherOpen ? (
                    <div className="space-y-3 rounded-2xl border-2 p-3">
                      <EasyTime label="Outro horário" value={other} onChange={setOther} />
                      <div className="grid grid-cols-2 gap-2">
                        <BigButton
                          type="button"
                          variant="secondary"
                          disabled={!other}
                          onClick={() => {
                            if (other && !times.includes(other)) setTimes([...times, other]);
                            setOther("");
                            setOtherOpen(false);
                          }}
                        >
                          Adicionar {other ? other.replace(":", "h").replace("h00", "h") : ""}
                        </BigButton>
                        <BigButton
                          type="button"
                          variant="outline"
                          onClick={() => {
                            setOther("");
                            setOtherOpen(false);
                          }}
                        >
                          Cancelar
                        </BigButton>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : null}
          {later.length && (start || dayKey(new Date())) <= dayKey(new Date()) ? (
            <p className="mod-tint rounded-xl p-2 text-base font-bold">
              {lista(later.map(brTime))} já {later.length > 1 ? "passaram" : "passou"} hoje:{" "}
              {later.length > 1 ? "começam" : "começa"} no próximo dia.
            </p>
          ) : null}
        </section>

        <section className="rounded-2xl border-2 bg-card">
          <button
            type="button"
            aria-expanded={moreOpen}
            aria-controls="med-more"
            onClick={() => setMoreOpen(!moreOpen)}
            className="press flex min-h-16 w-full items-center gap-3 px-3 py-2 text-left"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-xl font-bold">Mais detalhes</span>
              <span className="block truncate text-base text-muted-foreground">
                {[ativo, purpose, stock && `${stock} em casa`, doctor, obs]
                  .filter(Boolean)
                  .join(" · ") || "Para que serve, estoque, médico, observação"}
              </span>
            </span>
            {moreOpen ? (
              <ChevronUp className="size-8 shrink-0" aria-hidden />
            ) : (
              <ChevronDown className="size-8 shrink-0" aria-hidden />
            )}
          </button>
          <div id="med-more" className={moreOpen ? "space-y-3 border-t-2 p-3" : "hidden"}>
            <Field
              id="purpose"
              label="Para que serve"
              placeholder="Ex.: pressão"
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
            />
            <Field
              id="obs"
              label="Observação"
              placeholder="Ex.: depois de comer"
              value={obs}
              onChange={(e) => setObs(e.target.value)}
            />
            <Field
              id="ativo"
              label="Princípio ativo"
              value={ativo}
              onChange={(e) => setAtivo(e.target.value)}
            />
            <Field
              id="doctor"
              label="Médico que receitou"
              value={doctor}
              onChange={(e) => setDoctor(e.target.value)}
            />
            <Field
              id="stock"
              type="number"
              inputMode="numeric"
              label="Comprimidos em casa"
              value={stock}
              onChange={(e) => setStock(e.target.value)}
            />
            {uso !== "period" ? (
              <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-3">
                {startInput}
                {uso === "as_needed" ? endInput : null}
              </div>
            ) : null}
          </div>
        </section>
        {err ? <ErrorBox>{err}</ErrorBox> : null}
        <BigButton type="submit" loading={save.isPending}>
          Salvar remédio
        </BigButton>
        <p className="text-center text-base text-muted-foreground">
          O Cuidar+ nunca muda dose ou horário. Siga sempre a receita do médico.
        </p>
      </form>
      <p className="sr-only">{freq.type === "weekdays" ? rruleFor(freq) : ""}</p>
    </Screen>
  );
}

const changeText = (c: DoseChangeRow) => {
  const t = (s: string | null) =>
    s === "taken"
      ? "Tomado"
      : s === "skipped"
        ? "Não tomado"
        : s === "missed"
          ? "Não respondido"
          : s === "snoozed"
            ? "Adiado"
            : "Sem resposta";
  const at = new Date(c.changed_at);
  return `${at.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} às ${brTime(
    at.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
  )}: ${t(c.old_status)} → ${t(c.new_status)}`;
};

const STATE_ICON: Record<DoseState, string> = {
  taken: "✅",
  skipped: "❌",
  missed: "⚠️",
  pending: "⏳",
};

/** Uma dose no Histórico: uma linha (hora, remédio, sinal); tocar abre para responder ou corrigir. */
function DoseLine({
  d,
  changes,
  busy,
  open,
  onToggle,
  onAnswer,
  onDelete,
  today,
  onTake,
  onSay,
}: {
  d: DoseEntry;
  changes: DoseChangeRow[];
  busy: boolean;
  open: boolean;
  onToggle: () => void;
  onAnswer: (d: DoseEntry, a: Answer) => void;
  /** Apagar o lançamento (a resposta gravada). */
  onDelete: (d: DoseEntry) => Promise<unknown>;
  today: string;
  onTake: () => Promise<boolean>;
  onSay: (m: { ok: boolean; t: string } | null) => void;
}) {
  const recorded = !!d.answeredAt || d.state === "taken" || d.state === "skipped";
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="press flex min-h-14 w-full items-center gap-2 py-1 text-left"
      >
        <span className="w-14 shrink-0 text-lg font-bold tabular-nums">{shortTime(d.time)}</span>
        <span className="min-w-0 flex-1 break-words leading-tight">
          <span className="block text-lg font-bold leading-tight">{d.name}</span>
          <span className="block text-base leading-tight">
            {d.asNeeded ? "Quando precisar" : d.dosage}
          </span>
        </span>
        <span role="img" aria-label={STATE_TEXT[d.state]} className="shrink-0 text-xl leading-none">
          {STATE_ICON[d.state]}
        </span>
      </button>
      {open ? (
        <div className="space-y-2 pb-3">
          <p className="text-base">
            {STATE_TEXT[d.state]}
            {d.asNeeded
              ? ` às ${brTime(d.time)}`
              : d.answeredAt
                ? `${d.state === "taken" ? "" : " · respondido"} ${answerText(d)}`
                : ""}
          </p>
          <AnswerButtons d={d} busy={busy} onAnswer={onAnswer} />
          <EditTaken d={d} today={today} onSay={onSay} />
          <EditPending d={d} today={today} onTake={onTake} onSay={onSay} />
          {changes.length ? (
            <details className="text-base">
              <summary className="cursor-pointer font-semibold">
                Alterações ({changes.length})
              </summary>
              <ul className="mt-1 list-disc pl-6">
                {changes.map((c) => (
                  <li key={c.id}>{changeText(c)}</li>
                ))}
              </ul>
            </details>
          ) : null}
          {!recorded ? null : d.asNeeded ? (
            <DeleteButton
              what="este lançamento"
              note="O registro sai do histórico."
              onDelete={() => onDelete(d)}
            />
          ) : (
            <ExcludeDose d={d} today={today} onSay={onSay} />
          )}
        </div>
      ) : null}
    </li>
  );
}

const ANSWERS: { key: string; label: string; states: DoseState[] }[] = [
  { key: "*", label: "Tudo", states: [] },
  { key: "nao", label: "Não tomei", states: ["skipped"] },
  { key: "sem", label: "Sem resposta", states: ["missed", "pending"] },
];
const histChip = (on: boolean) =>
  `press flex min-h-12 min-w-0 items-center justify-center gap-2 rounded-xl border-2 px-3 text-lg font-bold leading-tight ${on ? "mod-solid mod-edge" : "bg-card"}`;

/** Filtros no padrão da Evolução (dias, datas, vários remédios), gráfico no tempo e um dia por linha. */
function Historico() {
  const now = useNow();
  const today = dayKey(now);
  // Vazio = todos os remédios.
  const [picked, setPicked] = useState<string[]>([]);
  const [answer, setAnswer] = useState("*");
  const range = usePeriod(today, 7);
  const { from, to } = range;
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [openDose, setOpenDose] = useState<string | null>(null);
  const { meds, doses, allMedications, logs, rows } = useMedsRange(from, to);
  const changes = useDoseChanges(from);
  const flow = useAnswerFlow(logs);
  const apagarDose = useDoseDelete();
  const every = useMemo(
    () => buildDoses(allMedications, logs, from, to, now).filter((d) => !d.future),
    [allMedications, logs, from, to, now],
  );
  // Remédio parado só aparece para escolher se tem dose neste período.
  const options = rows.filter(
    (m) => m.active || picked.includes(m.id) || every.some((d) => d.medId === m.id),
  );
  const ofMed = useMemo(() => filterDoses(every, { medIds: picked }), [every, picked]);
  const chart = useMemo(() => timeline(ofMed, from, to), [ofMed, from, to]);
  const days = byDay(
    filterDoses(ofMed, { states: ANSWERS.find((x) => x.key === answer)?.states ?? [] }),
  );
  const [first, more] = useFirst(days, 3);
  const [shownMeds, moreMeds] = useFirst(options, 6);
  // O resumo não muda com o filtro de resposta: "tomou 5 de 5" enganaria.
  const total = summarize(ofMed);
  const extraText = `${total.extra} ${total.extra === 1 ? "vez" : "vezes"}`;
  const count = [
    total.skipped ? `${total.skipped} não tomou` : "",
    total.missed ? `${total.missed} sem resposta` : "",
    total.pending ? `${total.pending} de hoje para responder` : "",
  ].filter(Boolean);

  return (
    <Screen title="Meus remédios" back mod="remedios" icon={Pill}>
      <DataState
        q={{ isLoading: meds.isLoading || doses.isLoading, error: meds.error ?? doses.error }}
      >
        <div className="space-y-4">
          <section aria-label="O que ver" className="space-y-3 rounded-2xl border-2 bg-card p-3">
            {range.node}
            <div className="space-y-1">
              <p className="text-base font-bold">Quais remédios? Pode marcar vários</p>
              <div role="group" aria-label="Quais remédios" className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={!picked.length}
                  className={histChip(!picked.length)}
                  onClick={() => setPicked([])}
                >
                  Todos
                </button>
                {shownMeds.map((m) => {
                  const on = picked.includes(m.id);
                  const twin = options.some((x) => x.id !== m.id && x.name === m.name);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={on}
                      className={histChip(on)}
                      onClick={() =>
                        setPicked(on ? picked.filter((x) => x !== m.id) : [...picked, m.id])
                      }
                    >
                      {on ? <Check className="size-5 shrink-0" aria-hidden /> : null}
                      <span className="min-w-0 break-words">
                        {twin ? `${m.name} ${m.dosage}` : m.name}
                      </span>
                    </button>
                  );
                })}
              </div>
              {moreMeds}
            </div>
          </section>
          {total.expected ? (
            <section aria-label="Resumo" className="mod-tint space-y-2 rounded-2xl p-3">
              <p className="text-xl font-bold">
                Tomou {total.taken} de {total.expected} ({fmtPct(total.adherence)})
              </p>
              <div aria-hidden className="h-3 overflow-hidden rounded-full bg-card">
                <div
                  className="h-full rounded-full bg-success"
                  style={{ width: `${(100 * total.taken) / total.expected}%` }}
                />
              </div>
              {count.length ? <p className="text-base">{count.join(" · ")}</p> : null}
              {total.extra ? (
                <p className="text-base">Mais {extraText}, só quando precisou.</p>
              ) : null}
            </section>
          ) : total.extra ? (
            <section aria-label="Resumo" className="mod-tint space-y-1 rounded-2xl p-3">
              <p className="text-xl font-bold">Tomou {extraText}, só quando precisou</p>
              {count.length ? <p className="text-base">{count.join(" · ")}</p> : null}
            </section>
          ) : null}
          {flow.msg ? (
            flow.msg.ok ? (
              <Success>{flow.msg.t}</Success>
            ) : (
              <ErrorBox>{flow.msg.t}</ErrorBox>
            )
          ) : null}
          <MedTimeline t={chart} />
          {ofMed.length ? (
            <More
              title="Ver dia a dia"
              sub="Para responder ou corrigir"
              icon={<CalendarRange className="size-7 shrink-0" aria-hidden />}
            >
              <div
                role="group"
                aria-label="O que mostrar"
                className="grid grid-cols-3 gap-2 letrao:grid-cols-1"
              >
                {ANSWERS.map((x) => (
                  <button
                    key={x.key}
                    type="button"
                    aria-pressed={answer === x.key}
                    className={`${histChip(answer === x.key)} !px-1 !text-base`}
                    onClick={() => setAnswer(answer === x.key ? "*" : x.key)}
                  >
                    {x.label}
                  </button>
                ))}
              </div>
              {days.length === 0 ? (
                <p className="text-xl">Nenhum dia com essa resposta.</p>
              ) : (
                <ul className={ROWS} aria-label="Dias">
                  {first.map((day) => {
                    const n = (...s: DoseState[]) =>
                      day.doses.filter((d) => s.includes(d.state)).length;
                    const left = n("missed", "pending");
                    const icon = left
                      ? day.date === today
                        ? "pending"
                        : "missed"
                      : n("skipped")
                        ? "skipped"
                        : "taken";
                    return (
                      <DayRow
                        key={day.date}
                        at={parseDay(day.date)}
                        title={dayTitle(day.date, today).split(",")[0]}
                        sub={
                          answer === "*"
                            ? `Tomou ${n("taken")} de ${day.doses.length}`
                            : `${day.doses.length} ${day.doses.length === 1 ? "dose" : "doses"}`
                        }
                        strong={day.date === today}
                        mark={
                          <span
                            role="img"
                            aria-label={
                              left
                                ? `${left} sem resposta`
                                : icon === "taken"
                                  ? "Tomou tudo"
                                  : "Não tomou tudo"
                            }
                            className="text-xl leading-none"
                          >
                            {STATE_ICON[icon]}
                          </span>
                        }
                        open={openDay === day.date}
                        onToggle={() => setOpenDay(openDay === day.date ? null : day.date)}
                      >
                        <ul className="divide-y-2 border-t-2">
                          {day.doses.map((d) => (
                            <DoseLine
                              key={d.key}
                              d={d}
                              busy={flow.isBusy(d.key)}
                              open={openDose === d.key}
                              onToggle={() => setOpenDose(openDose === d.key ? null : d.key)}
                              changes={changes.data.filter(
                                (c) =>
                                  c.medication_id === d.medId && c.scheduled_for === d.scheduledFor,
                              )}
                              today={today}
                              onTake={() => flow.run([d], "taken", today)}
                              onSay={flow.setMsg}
                              onAnswer={(x, a) => {
                                void flow.toggle(x, a, today);
                                // Tomou: continua aberta, para poder acertar a hora.
                                if (a !== "taken" || x.state === "taken") setOpenDose(null);
                              }}
                              onDelete={(x) =>
                                apagarDose({
                                  medicationId: x.medId,
                                  scheduledFor: x.scheduledFor,
                                  prev: x.state,
                                  pills: x.pills,
                                })
                              }
                            />
                          ))}
                        </ul>
                      </DayRow>
                    );
                  })}
                </ul>
              )}
              {more}
            </More>
          ) : (
            <p className="text-xl">Nenhum remédio neste período. Mude uma das escolhas acima.</p>
          )}
        </div>
      </DataState>
    </Screen>
  );
}
