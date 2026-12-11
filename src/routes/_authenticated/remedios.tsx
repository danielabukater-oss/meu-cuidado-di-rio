import { createFileRoute, Link } from "@tanstack/react-router";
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
  CalendarCheck,
  History,
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  X,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  FileSpreadsheet,
  FileText,
  MessageCircle,
  Stethoscope,
  Filter,
} from "lucide-react";
import { BigButton, ErrorBox, Field, Screen, Success, bigBtn } from "@/components/big-ui";
import { ModuleTabs, ReportTabLabel, tabCls } from "@/components/module-tabs";
import { EasyTime } from "@/components/easy-time";
import { DataState } from "@/components/data-state";
import { DoseGroupScreen } from "@/components/dose-group";
import { VoiceWizard, type WizardStep } from "@/components/voice-wizard";
import { useSave } from "@/lib/db";
import { logEvent } from "@/lib/logger";
import { buildIcs, downloadIcs, type IcsEvent } from "@/lib/phone-links";
import { profileQuery } from "@/lib/profile";
import {
  addDays,
  dayKey,
  groupsForDay,
  isAsNeededOn,
  LOW_STOCK_DAYS,
  nowKey,
  rruleFor,
  stockDaysLeft,
  timesForDay,
  usageOf,
  USAGE_LABEL,
  type DoseLog,
  type Frequency,
  type Medication,
  type UsageKind,
} from "@/lib/med-schedule";
import {
  toMedication,
  useDoseAnswer,
  useDoseChanges,
  useMeds,
  useMedsRange,
  type Answer,
  type DoseChangeRow,
  type MedRow,
} from "@/lib/meds-data";
import { alarmOn, withAlarm } from "@/lib/med-history";
import {
  STATE_TEXT,
  answerText,
  brDate,
  brTime,
  buildDoses,
  byDay,
  dayTitle,
  filterDoses,
  fmtPct,
  slotsOf,
  summarize,
  type DoseEntry,
  type DoseState,
} from "@/lib/med-doses";
import {
  medReportFile,
  medReportPdf,
  medReportText,
  medReportXlsx,
  reportable,
  type MedReportInput,
} from "@/lib/med-report";
import { MIME, downloadBytes, shareFile, shareToWhatsApp } from "@/lib/share-file";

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
  useInAppAlarms();
  if (v === "novo") return <MedForm editId={s.id} voz={s.voz === 1} />;
  if (v === "lista") return <MedList />;
  if (v === "historico") return <Historico />;
  if (v === "relatorio") return <Relatorios />;
  return <Agenda group={s.g} voz={s.voz === 1} />;
}

type TabKey = "agenda" | "lista" | "historico" | "relatorio";

function Tabs({ v }: { v: TabKey }) {
  const items = [
    { v: "agenda", t: "Agenda", i: CalendarCheck },
    { v: "lista", t: "Remédios", i: Pill },
    { v: "historico", t: "Histórico", i: History },
  ] as const;
  return (
    <ModuleTabs label="Partes de Meus remédios">
      {items.map((x) => (
        <Link
          key={x.v}
          to="/remedios"
          search={{ v: x.v }}
          aria-current={v === x.v ? "page" : undefined}
          className={tabCls(v === x.v)}
        >
          <x.i aria-hidden /> {x.t}
        </Link>
      ))}
      <Link
        to="/remedios"
        search={{ v: "relatorio" }}
        aria-current={v === "relatorio" ? "page" : undefined}
        className={tabCls(v === "relatorio")}
      >
        <ReportTabLabel />
      </Link>
    </ModuleTabs>
  );
}

const lista = (xs: string[]) =>
  xs.length > 1 ? `${xs.slice(0, -1).join(", ")} e ${xs.at(-1)}` : (xs[0] ?? "");

/** Relógio da tela: atualiza a cada minuto (a Agenda vira o dia sozinha à meia-noite). */
function useNow(stepMs = 60000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), stepMs);
    const vis = () => document.visibilityState === "visible" && setNow(new Date());
    document.addEventListener("visibilitychange", vis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [stepMs]);
  return now;
}

/** Registro avulso de remédio "só quando precisar" (hora exata em que tomou). */
function asNeededEntry(r: MedRow, today: string): DoseEntry {
  const sf = nowKey(new Date());
  return {
    key: `${r.id}|${sf}`,
    medId: r.id,
    name: r.name,
    dosage: r.dosage,
    pills: Number(r.pills) || 1,
    purpose: r.purpose,
    scheduledFor: sf,
    date: today,
    time: sf.slice(11),
    label: "",
    state: "pending",
    answeredAt: null,
    late: false,
    asNeeded: true,
    future: false,
  };
}

const pillsText = (n: number) =>
  `${String(n).replace(".", ",")} ${n === 1 ? "comprimido" : "comprimidos"}`;

/** Selo colorido da situação da dose. */
function StateBadge({ d }: { d: Pick<DoseEntry, "state" | "late"> }) {
  const cls: Record<DoseState, string> = {
    taken: "border-success bg-success text-white",
    skipped: "border-destructive bg-destructive text-destructive-foreground",
    missed: "border-amber-600 bg-amber-100 text-amber-900",
    pending: "border-primary bg-card text-primary",
  };
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span
        className={`inline-flex items-center gap-1 rounded-full border-2 px-3 py-0.5 text-base font-bold ${cls[d.state]}`}
      >
        {d.state === "taken" ? <Check className="size-5" aria-hidden /> : null}
        {d.state === "skipped" ? <X className="size-5" aria-hidden /> : null}
        {d.state === "missed" ? <AlertTriangle className="size-5" aria-hidden /> : null}
        {d.state === "pending" ? <Clock className="size-5" aria-hidden /> : null}
        {STATE_TEXT[d.state]}
      </span>
      {d.late ? (
        <span className="rounded-full border-2 border-amber-600 px-2 py-0.5 text-sm font-bold text-amber-900">
          Resposta tardia
        </span>
      ) : null}
    </span>
  );
}

/** Botões Tomei / Não tomei de UMA dose (servem para responder e para corrigir). */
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
    `press flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 px-2 text-lg font-bold disabled:opacity-60 [&_svg]:size-6 ${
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

/** Liga a resposta da tela ao banco (mesma lógica para botões e voz). */
function useAnswerFlow(logs: DoseLog[]) {
  const { answer, isBusy } = useDoseAnswer();
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const prevOf = (medId: string, sf: string) =>
    logs.find((l) => l.medicationId === medId && l.scheduledFor === sf)?.status;
  const run = async (doses: DoseEntry[], a: Answer, today: string) => {
    const ok = await answer(
      doses.map((d) => ({
        medicationId: d.medId,
        scheduledFor: d.scheduledFor,
        prev: prevOf(d.medId, d.scheduledFor),
        pills: d.pills,
      })),
      a,
    );
    const late = doses.some((d) => d.date < today);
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
      });
    return ok;
  };
  return { run, msg, setMsg, isBusy };
}

function Agenda({ group, voz }: { group?: string | undefined; voz: boolean }) {
  const now = useNow();
  const today = dayKey(now);
  const from = addDays(today, -7);
  const to = addDays(today, 3);
  const { meds, doses, allMedications, medications, logs, rows } = useMedsRange(from);
  const { data: p } = useQuery(profileQuery);
  const nav = Route.useNavigate();
  const flow = useAnswerFlow(logs);
  const [wizard, setWizard] = useState(voz);
  useEffect(() => {
    if (voz) setWizard(true);
  }, [voz]);

  const all = useMemo(
    () => buildDoses(allMedications, logs, from, to, now),
    [allMedications, logs, from, to, now],
  );
  const todayDoses = all.filter((d) => d.date === today && !d.asNeeded);
  const slots = slotsOf(todayDoses);
  const nowHM = nowKey(now).slice(11);
  // Ficaram sem resposta nos últimos 3 dias (os mais antigos: aba Histórico → Corrigir).
  const lateDays = byDay(
    all.filter(
      (d) => d.date < today && d.date >= addDays(today, -3) && d.state === "missed" && !d.asNeeded,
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

  const doseWizard = wizard ? (
    <DoseWizard
      due={dueForVoice}
      asNeeded={asNeeded}
      onAnswer={async (d, a) => {
        await flow.run([d], a, today);
      }}
      onTookAsNeeded={async (r) => {
        await flow.run([asNeededEntry(r, today)], "taken", today);
      }}
      onClose={() => setWizard(false)}
    />
  ) : (
    <BigButton variant="outline" className="mb-4" onClick={() => setWizard(true)}>
      <Mic aria-hidden /> Responder falando: tomei ou não tomei
    </BigButton>
  );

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
          familyPhone={p?.emergency_phone ?? null}
          onTakeAll={() =>
            answer(
              todayDoses.filter((d) => d.time === open.time && d.state === "pending"),
              "taken",
            )
          }
          onItem={(id, st) => {
            const e = entryOf(id);
            if (e) answer([e], st);
          }}
        />
        <BigButton
          variant="outline"
          className="mt-5"
          onClick={() => void nav({ search: { v: "agenda" } })}
        >
          Ver a agenda do dia
        </BigButton>
      </Screen>
    );
  }

  const lastAsNeeded = (id: string) =>
    logs
      .filter(
        (l) => l.medicationId === id && l.status === "taken" && l.scheduledFor.startsWith(today),
      )
      .map((l) => l.scheduledFor)
      .sort()
      .at(-1);

  return (
    <Screen
      title="Meus remédios"
      back
      mod="remedios"
      icon={Pill}
      voice={!wizard}
      tabs={<Tabs v="agenda" />}
    >
      <DataState
        q={{ isLoading: meds.isLoading || doses.isLoading, error: meds.error ?? doses.error }}
      >
        <div className="space-y-4">
          {slots.length || asNeeded.length ? doseWizard : null}
          {msgBox}
          {low.map((r) => (
            <ErrorBox key={r.id}>Está acabando: {r.name}. Peça para comprar mais.</ErrorBox>
          ))}

          <section aria-label="Hoje" className="space-y-3">
            <h2 className="text-2xl font-bold first-letter:uppercase">
              Hoje,{" "}
              {now.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}
            </h2>
            {slots.length === 0 && asNeeded.length === 0 ? (
              <p className="text-xl">
                Nenhum remédio para hoje.{" "}
                {rows.length === 0 ? "Peça a um familiar para cadastrar na aba Remédios." : ""}
              </p>
            ) : null}
            {slots.map((s) => (
              <SlotCard
                key={s.time}
                time={s.time}
                label={s.label}
                doses={s.doses}
                isBusy={flow.isBusy}
                onAnswer={(d, a) => answer([d], a)}
                onAll={() =>
                  answer(
                    s.doses.filter((d) => d.state === "pending"),
                    "taken",
                  )
                }
                onOpen={() => void nav({ search: { v: "agenda", g: s.time } })}
              />
            ))}
          </section>

          {asNeeded.length ? (
            <section className="space-y-3 rounded-2xl border-2 p-4">
              <h2 className="flex items-center gap-2 text-2xl font-bold">
                <HandHelping className="size-8" aria-hidden /> Só quando precisar
              </h2>
              {asNeeded.map((r) => {
                const last = lastAsNeeded(r.id);
                return (
                  <div key={r.id} className="space-y-2 rounded-xl border-2 bg-card p-3">
                    <p className="text-xl font-bold">
                      {r.name} — {r.dosage}
                    </p>
                    {r.purpose ? <p className="text-lg">Para: {r.purpose}</p> : null}
                    {last ? (
                      <p className="text-lg text-muted-foreground">
                        Tomou hoje às {brTime(last.slice(11))}
                      </p>
                    ) : null}
                    <BigButton
                      variant="secondary"
                      onClick={() => void flow.run([asNeededEntry(r, today)], "taken", today)}
                    >
                      <Check aria-hidden /> TOMEI AGORA
                    </BigButton>
                  </div>
                );
              })}
            </section>
          ) : null}

          {lateDays.length ? (
            <section
              aria-label="Ficaram sem resposta"
              className="space-y-3 rounded-2xl border-2 border-amber-600 p-4"
            >
              <h2 className="flex items-center gap-2 text-2xl font-bold">
                <AlertTriangle className="size-8 text-amber-700" aria-hidden /> Ficaram sem resposta
              </h2>
              <p className="text-lg">
                Se lembrar, responda agora. Fica anotado como resposta tardia, com a data certa da
                dose. Dias mais antigos: aba Histórico.
              </p>
              {lateDays.map((day) => (
                <div key={day.date} className="space-y-2">
                  <h3 className="text-xl font-bold">{dayTitle(day.date, today)}</h3>
                  {day.doses.map((d) => (
                    <div key={d.key} className="space-y-2 rounded-xl border-2 bg-card p-3">
                      <p className="text-xl font-bold">
                        {brTime(d.time)} — {d.name}
                      </p>
                      <p className="text-lg">{d.dosage}</p>
                      <AnswerButtons
                        d={d}
                        busy={flow.isBusy(d.key)}
                        onAnswer={(x, a) => answer([x], a)}
                      />
                    </div>
                  ))}
                </div>
              ))}
            </section>
          ) : null}

          <ProximosDias doses={all.filter((d) => d.date > today && !d.asNeeded)} today={today} />
        </div>
      </DataState>
    </Screen>
  );
}

/** Um horário da Agenda ("Café da manhã – 08h00"), com Tomei / Não tomei em cada remédio. */
function SlotCard({
  time,
  label,
  doses,
  isBusy,
  onAnswer,
  onAll,
  onOpen,
}: {
  time: string;
  label: string;
  doses: DoseEntry[];
  isBusy: (key: string) => boolean;
  onAnswer: (d: DoseEntry, a: Answer) => void;
  onAll: () => void;
  onOpen: () => void;
}) {
  const pend = doses.filter((d) => d.state === "pending");
  const done = pend.length === 0;
  return (
    <section
      aria-label={`${label}, ${brTime(time)}`}
      className={`space-y-3 rounded-2xl border-2 p-4 ${done ? "border-success bg-success-soft" : "border-primary bg-card"}`}
    >
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-4 text-left">
        <span className="text-3xl font-bold tabular-nums">{brTime(time)}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-xl font-bold">
            {label} – {brTime(time)}
          </span>
          <span className="block text-lg">
            {done ? "Tudo respondido ✓" : `${pend.length} para responder`}
          </span>
        </span>
        <Clock className="size-8 shrink-0 text-primary" aria-hidden />
      </button>
      <ul className="space-y-3">
        {doses.map((d) => (
          <li key={d.key} className="space-y-2 rounded-xl border-2 bg-card p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="text-xl font-bold">{d.name}</p>
              <StateBadge d={d} />
            </div>
            <p className="text-lg">
              {d.dosage} — tomar {pillsText(d.pills)}
            </p>
            {d.purpose ? <p className="text-lg text-muted-foreground">Para: {d.purpose}</p> : null}
            {d.answeredAt ? (
              <p className="text-base text-muted-foreground">Respondido {answerText(d)}</p>
            ) : null}
            <AnswerButtons d={d} busy={isBusy(d.key)} onAnswer={onAnswer} />
          </li>
        ))}
      </ul>
      {pend.length > 1 ? (
        <BigButton variant="secondary" onClick={onAll}>
          <CheckCheck aria-hidden /> Tomei todos ({pend.length})
        </BigButton>
      ) : null}
    </section>
  );
}

/** Próximos 3 dias da Agenda, por horário (só para ver). */
function ProximosDias({ doses, today }: { doses: DoseEntry[]; today: string }) {
  const days = [1, 2, 3].map((i) => addDays(today, i));
  if (!doses.length) return null;
  return (
    <section aria-label="Próximos dias" className="space-y-3">
      <h2 className="flex items-center gap-2 text-2xl font-bold">
        <CalendarRange className="size-8" aria-hidden /> Próximos dias
      </h2>
      {days.map((k) => {
        const slots = slotsOf(doses.filter((d) => d.date === k));
        return (
          <div key={k} className="space-y-2 rounded-2xl border-2 bg-card p-4">
            <h3 className="text-xl font-bold">{dayTitle(k, today)}</h3>
            {slots.length ? (
              <ul className="space-y-2">
                {slots.map((s) => (
                  <li key={s.time} className="text-lg">
                    <span className="font-bold">
                      {s.label} – {brTime(s.time)}:
                    </span>{" "}
                    {s.doses.map((d) => `${d.name} (${d.dosage})`).join(", ")}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-lg text-muted-foreground">Nenhum remédio.</p>
            )}
          </div>
        );
      })}
    </section>
  );
}

/**
 * Assistente por voz: pergunta remédio por remédio ("Você tomou a Losartana 50 mg?").
 * Assim cada resposta vai para o remédio certo, com a mesma lógica dos botões.
 */
function DoseWizard({
  due,
  asNeeded,
  onAnswer,
  onTookAsNeeded,
  onClose,
}: {
  due: DoseEntry[];
  asNeeded: MedRow[];
  onAnswer: (d: DoseEntry, a: Answer) => Promise<void>;
  onTookAsNeeded: (r: MedRow) => Promise<void>;
  onClose: () => void;
}) {
  // Congela a lista quando o assistente abre (a tela muda a cada resposta salva).
  const [list] = useState(due);
  const ans = useRef<Record<string, boolean>>({});
  const extra = useRef<string | undefined>(undefined);
  const steps: WizardStep[] = list.map((d) => ({
    id: `took:${d.key}`,
    kind: "yesno",
    ask: `${d.label}, ${brTime(d.time)}: você tomou ${d.name} ${d.dosage}?`,
    show: (v) => (v ? `tomei ${d.name}` : `não tomei ${d.name}`),
  }));
  if (asNeeded.length)
    steps.push({
      id: "extra",
      kind: "choice",
      optional: true,
      ask: "Tomou algum remédio de quando precisar? Fale o nome ou diga pular.",
      options: asNeeded.map((r) => ({ value: r.id, label: r.name })),
    });
  if (!steps.length)
    return (
      <div className="mb-4 space-y-2">
        <Success>Nenhum remédio esperando resposta agora.</Success>
        <BigButton variant="outline" onClick={onClose}>
          Fechar
        </BigButton>
      </div>
    );
  return (
    <VoiceWizard
      title="Remédios de agora"
      steps={steps}
      finishAsk={
        list.length
          ? `Vou anotar: ${lista(list.filter((d) => ans.current[d.key] !== undefined).map((d) => `${d.name} ${ans.current[d.key] ? "tomado" : "não tomado"}`))}. Posso anotar?`
          : "Posso anotar?"
      }
      onValue={(id, v) => {
        if (id === "extra") extra.current = String(v);
        else ans.current[id.slice(5)] = v === true;
      }}
      onFinish={async () => {
        for (const d of list) {
          const a = ans.current[d.key];
          if (a !== undefined) await onAnswer(d, a ? "taken" : "skipped");
        }
        const r = asNeeded.find((x) => x.id === extra.current);
        if (r) await onTookAsNeeded(r);
        onClose();
      }}
      onClose={onClose}
    />
  );
}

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

/** Eventos de calendário (com alarme) de um remédio, respeitando horários, dias e fim. */
function alarmEvents(r: MedRow, now = new Date()): IcsEvent[] {
  const m = toMedication(r);
  if (m.frequency.type === "as_needed" || m.active === false) return [];
  const startKey = m.startDate > dayKey(now) ? m.startDate : dayKey(now);
  const [y, mo, da] = startKey.split("-").map(Number);
  const base = new Date(y ?? 2000, (mo ?? 1) - 1, da ?? 1);
  const times =
    m.frequency.type === "interval"
      ? timesForDay({ ...m, startDate: "0000-01-01", endDate: null }, base)
      : [...new Set(m.times)].sort();
  const rrule = rruleFor(m.frequency, m.endDate);
  return times.map((t) => {
    const [h, mi] = t.split(":").map(Number);
    const start = new Date(base);
    start.setHours(h ?? 8, mi ?? 0, 0, 0);
    // Semana: o primeiro evento precisa cair num dia marcado.
    if (m.frequency.type === "weekdays" && m.frequency.days.length)
      while (!m.frequency.days.includes(start.getDay())) start.setDate(start.getDate() + 1);
    return {
      uid: `med-${r.id}-${t}`,
      title: `Cuidar+: ${r.name} ${r.dosage}`,
      description: `Tomar ${pillsText(Number(r.pills) || 1)}${r.purpose ? ` — para ${r.purpose}` : ""}. Depois responda no Cuidar+: Tomei ou Não tomei.`,
      start,
      rrule,
      alarmsMin: [0],
    };
  });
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

/**
 * Enquanto o app está aberto, avisa na hora de cada remédio com alarme ligado
 * (notificação do celular). Com o app fechado, quem toca é o alarme do calendário.
 */
function useInAppAlarms() {
  const { medications, logs } = useMeds(1);
  const now = useNow();
  const day = dayKey(now);
  const sig = JSON.stringify([
    day,
    medications.map((m) => [m.id, m.times, m.frequency]),
    logs.map((l) => [l.medicationId, l.scheduledFor, l.status]),
  ]);
  useEffect(() => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission !== "granted") return;
    const withBell = medications.filter((m) => alarmOn(m.frequency));
    const t0 = Date.now();
    const timers = groupsForDay(withBell, new Date(), logs).flatMap((g) => {
      const [h, mi] = g.time.split(":").map(Number);
      const at = new Date();
      at.setHours(h ?? 0, mi ?? 0, 0, 0);
      const wait = at.getTime() - t0;
      const pend = g.items.filter((i) => i.status === "pending" || i.status === "snoozed");
      if (wait <= 0 || !pend.length) return [];
      return [
        setTimeout(() => {
          try {
            new Notification(`Cuidar+: ${g.label} – ${brTime(g.time)}`, {
              body: pend.map((i) => `${i.med.name} ${i.med.dosage}`).join(", "),
              tag: `cuidar-${g.scheduledFor}`,
            });
          } catch {
            /* alguns celulares só notificam pelo service worker */
          }
        }, wait),
      ];
    });
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
}

function MedList() {
  const { meds, rows } = useMeds(1);
  const { save, remove } = useSave("medications");
  const [confirm, setConfirm] = useState<string | null>(null);
  const [bellOpen, setBellOpen] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  const setAlarm = async (r: MedRow, on: boolean) => {
    try {
      if (on) {
        const p = await askNotify();
        if (p === "denied")
          setMsg({
            ok: false,
            t: "O celular não deixou o Cuidar+ avisar. O alarme do calendário continua funcionando: toque em “Colocar no calendário do celular”.",
          });
      }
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
                ? `Alarme de ${r.name} ligado. Para tocar mesmo com o app fechado, toque em “Colocar no calendário do celular”.`
                : `Alarme de ${r.name} desligado. Se já estava no calendário do celular, apague o evento “Cuidar+: ${r.name}” lá.`,
            },
      );
    } catch {
      setMsg({ ok: false, t: "Não consegui mudar o alarme. Tente de novo." });
    }
  };

  const toCalendar = (list: MedRow[]) => {
    const events = list.filter((r) => alarmOn(r.frequency)).flatMap((r) => alarmEvents(r));
    if (!events.length) {
      setMsg({ ok: false, t: "Nenhum alarme ligado para colocar no celular." });
      return;
    }
    downloadIcs(
      list.length === 1 ? `cuidar-alarme-${list[0]!.name}` : "cuidar-alarmes-remedios",
      buildIcs(events),
    );
    void logEvent("info", "Ação: alarmes dos remédios enviados ao calendário");
    setMsg({
      ok: true,
      t: "Toque em Adicionar no calendário do celular. Ele vai tocar em cada horário.",
    });
  };

  const withBells = rows.filter(
    (r) => r.active && alarmOn(r.frequency) && usageOf(toMedication(r)) !== "as_needed",
  );

  return (
    <Screen title="Meus remédios" back mod="remedios" icon={Pill} tabs={<Tabs v="lista" />}>
      <DataState q={meds}>
        <Link to="/remedios" search={{ v: "novo" }} className={`${bigBtn("primary")} mb-4`}>
          <Plus aria-hidden /> Cadastrar remédio
        </Link>
        {msg ? (
          <div className="mb-4">
            {msg.ok ? <Success>{msg.t}</Success> : <ErrorBox>{msg.t}</ErrorBox>}
          </div>
        ) : null}
        {rows.length === 0 ? <p className="text-xl">Nenhum remédio cadastrado ainda.</p> : null}
        <ul className="space-y-3">
          {rows.map((r) => {
            const m = toMedication(r);
            const uso = usageOf(m);
            const on = uso !== "as_needed" && alarmOn(r.frequency);
            return (
              <li key={r.id} className="space-y-2 rounded-2xl border-2 bg-card p-4">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-2xl font-bold">
                      {r.name}{" "}
                      {r.is_example ? (
                        <span className="text-base text-muted-foreground">(EXEMPLO)</span>
                      ) : null}
                    </p>
                    <p className="text-lg">
                      {r.dosage} — {pillsText(Number(r.pills) || 1)} por vez
                    </p>
                  </div>
                  {uso !== "as_needed" ? (
                    <button
                      type="button"
                      aria-label={`Alarme de ${r.name}: ${on ? "ligado" : "desligado"}. Configurar`}
                      aria-expanded={bellOpen === r.id}
                      onClick={() => setBellOpen(bellOpen === r.id ? null : r.id)}
                      className={`press flex size-16 shrink-0 flex-col items-center justify-center rounded-2xl border-2 text-xs font-bold [&_svg]:size-8 ${
                        on ? "mod-solid mod-edge" : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {on ? <BellRing aria-hidden /> : <BellOff aria-hidden />}
                      {on ? "Ligado" : "Desligado"}
                    </button>
                  ) : null}
                </div>
                <p className="text-lg">{scheduleText(r)}</p>
                <p className="text-lg font-semibold">
                  {USAGE_LABEL[uso]}
                  {uso === "period" && r.end_date ? ` — até ${brDate(r.end_date)}` : ""}
                </p>
                {r.purpose ? (
                  <p className="text-lg text-muted-foreground">Para: {r.purpose}</p>
                ) : null}
                {r.stock != null ? <p className="text-lg">Estoque: {r.stock}</p> : null}
                {bellOpen === r.id && uso !== "as_needed" ? (
                  <div className="space-y-3 rounded-xl border-2 mod-edge p-3">
                    <p className="flex items-center gap-2 text-xl font-bold">
                      <Bell className="size-7" aria-hidden /> Alarme de {r.name}
                    </p>
                    <p className="text-lg">Toca: {scheduleText(r)}.</p>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={on}
                      disabled={save.isPending}
                      onClick={() => void setAlarm(r, !on)}
                      className={`press flex min-h-14 w-full items-center gap-3 rounded-xl border-2 px-4 text-left text-lg font-bold [&_svg]:size-7 ${
                        on ? "mod-tint mod-edge" : "bg-muted"
                      }`}
                    >
                      {on ? <Bell aria-hidden /> : <BellOff aria-hidden />}
                      <span className="flex-1">Alarme {on ? "ligado" : "desligado"}</span>
                      <span className="text-base font-semibold underline">
                        {on ? "Desligar" : "Ligar"}
                      </span>
                    </button>
                    {on ? (
                      <BigButton variant="secondary" onClick={() => toCalendar([r])}>
                        <CalendarPlus aria-hidden /> Colocar no calendário do celular
                      </BigButton>
                    ) : null}
                    <Link
                      to="/remedios"
                      search={{ v: "novo", id: r.id }}
                      className={bigBtn("outline")}
                    >
                      <Clock aria-hidden /> Mudar horários
                    </Link>
                  </div>
                ) : null}
                <div className="grid grid-cols-2 gap-2">
                  <Link
                    to="/remedios"
                    search={{ v: "novo", id: r.id }}
                    className={bigBtn("outline")}
                  >
                    <Pencil aria-hidden /> Editar
                  </Link>
                  {confirm === r.id ? (
                    <BigButton
                      variant="danger"
                      onClick={() => void remove.mutateAsync(r.id).then(() => setConfirm(null))}
                    >
                      Apagar mesmo
                    </BigButton>
                  ) : (
                    <BigButton variant="outline" onClick={() => setConfirm(r.id)}>
                      <Trash2 aria-hidden /> Apagar
                    </BigButton>
                  )}
                </div>
                {confirm === r.id ? (
                  <p className="text-base text-destructive">
                    Apagar também apaga o histórico deste remédio. Se ele só parou de ser usado,
                    prefira Editar e colocar a data de fim.
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
        {withBells.length > 1 ? (
          <BigButton variant="secondary" className="mt-4" onClick={() => toCalendar(withBells)}>
            <CalendarPlus aria-hidden /> Colocar todos os alarmes no celular
          </BigButton>
        ) : null}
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
  const { rows } = useMeds(1);
  const { save } = useSave("medications");
  const nav = Route.useNavigate();
  const r = rows.find((x) => x.id === editId);
  const [name, setName] = useState(r?.name ?? "");
  const [dosage, setDosage] = useState(r?.dosage ?? "");
  const [purpose, setPurpose] = useState(r?.purpose ?? "");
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
  const [otherOpen, setOtherOpen] = useState(false);
  const [other, setOther] = useState("");
  useEffect(() => {
    if (voz) setWizard(true);
  }, [voz]);

  const salvar = async () => {
    const n = name.trim();
    const d = dosage.trim();
    if (!n || !d) return setErr("Preencha o nome e a dose.");
    if (uso !== "as_needed" && freq.type !== "interval" && times.length === 0)
      return setErr("Escolha pelo menos um horário.");
    if (uso !== "as_needed" && freq.type === "weekdays" && freq.days.length === 0)
      return setErr("Escolha os dias da semana.");
    if (uso === "period" && !end) return setErr("Escolha até quando vai tomar.");
    if (uso === "period" && end < start) return setErr("A data de fim é antes do começo.");
    setErr(null);
    try {
      await save.mutateAsync({
        ...(r ? { id: r.id } : {}),
        name: n,
        dosage: d,
        pills,
        times: uso === "as_needed" ? [] : [...times].sort(),
        frequency:
          uso === "as_needed" ? { type: "as_needed" } : withAlarm(freq, alarmOn(initialFreq)),
        purpose: purpose.trim() || null,
        doctor: doctor.trim() || null,
        start_date: start || dayKey(new Date()),
        end_date: uso === "continuous" ? null : end || null,
        stock: stock.trim() ? Number(stock.replace(",", ".")) : null,
        active: true,
      });
      void logEvent("info", r ? "Ação: remédio editado" : "Ação: remédio cadastrado");
      void nav({ search: { v: "lista" } });
    } catch {
      setErr("Não consegui salvar. Tente de novo.");
    }
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void salvar();
  };

  // Passos do assistente guiado. `when` usa o valor atual de `uso` (atualizado na hora).
  const usoRef = useRef(uso);
  usoRef.current = uso;
  const steps: WizardStep[] = [
    { id: "name", kind: "text", ask: "Qual é o nome do remédio?" },
    { id: "dosage", kind: "text", ask: "Qual é a dose? Por exemplo: cinquenta miligramas." },
    {
      id: "pills",
      kind: "number",
      ask: "Quantos comprimidos de cada vez?",
      show: (v) => `${String(v).replace(".", ",")} por vez`,
      check: (v) =>
        typeof v === "number" && v > 0 && v <= 20 ? undefined : "Quantidade estranha.",
    },
    {
      id: "uso",
      kind: "choice",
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
      kind: "number",
      ask: "Por quantos dias vai tomar?",
      when: () => usoRef.current === "period",
      show: (v) => `${v} dias`,
      check: (v) =>
        typeof v === "number" && v >= 1 && v <= 365 ? undefined : "Número de dias estranho.",
    },
    {
      id: "times",
      kind: "times",
      ask: "Em quais horários? Por exemplo: oito da manhã e oito da noite.",
      when: () => usoRef.current !== "as_needed",
    },
    {
      id: "purpose",
      kind: "text",
      optional: true,
      ask: "Para que serve? Se não souber, diga pular.",
    },
    {
      id: "stock",
      kind: "number",
      optional: true,
      ask: "Quantos comprimidos tem em casa? Se não souber, diga pular.",
    },
  ];
  const onValue = (id: string, v: unknown) => {
    if (id === "name") setName(String(v));
    if (id === "dosage") setDosage(String(v));
    if (id === "pills" && typeof v === "number") setPills(v);
    if (id === "uso") {
      const u = v as UsageKind;
      usoRef.current = u;
      setUso(u);
    }
    if (id === "dias" && typeof v === "number") setEnd(addDays(start, Math.round(v) - 1));
    if (id === "times" && Array.isArray(v)) {
      setFreq({ type: "daily" });
      setTimes(v.map(String));
    }
    if (id === "purpose") setPurpose(String(v));
    if (id === "stock" && typeof v === "number") setStock(String(v));
  };

  const chip = (on: boolean) =>
    `press min-h-14 rounded-xl border-2 text-lg font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;
  const input = "min-h-14 w-full rounded-xl border-2 border-input bg-card px-4 text-lg";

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
          steps={steps}
          finishAsk={`Vou salvar ${name || "o remédio"}. Posso salvar?`}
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
          <Mic aria-hidden /> Cadastrar falando
        </BigButton>
      )}
      <p className="mb-4 text-lg">
        Cadastre uma vez só. Depois é só tocar em TOMEI ou NÃO TOMEI na hora do remédio.
      </p>
      <form onSubmit={submit} className="space-y-6" noValidate>
        <Field
          id="name"
          label="Nome do remédio"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Field
          id="dosage"
          label="Dose (ex.: 50 mg)"
          value={dosage}
          onChange={(e) => setDosage(e.target.value)}
        />
        <div className="space-y-2">
          <p className="text-lg font-bold">Quantos comprimidos por vez</p>
          <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3">
            <BigButton
              type="button"
              variant="outline"
              aria-label="Menos"
              onClick={() => setPills(Math.max(0.5, pills - 0.5))}
            >
              <Minus aria-hidden />
            </BigButton>
            <p className="text-center text-4xl font-bold">{String(pills).replace(".", ",")}</p>
            <BigButton
              type="button"
              variant="outline"
              aria-label="Mais"
              onClick={() => setPills(pills + 0.5)}
            >
              <Plus aria-hidden />
            </BigButton>
          </div>
        </div>
        <Field
          id="purpose"
          label="Para que serve (opcional, ex.: pressão)"
          value={purpose}
          onChange={(e) => setPurpose(e.target.value)}
        />

        <fieldset className="space-y-2">
          <legend className="text-lg font-bold">Tipo de uso</legend>
          <div className="grid gap-2">
            {(["continuous", "period", "as_needed"] as const).map((u) => {
              const Icon = USAGE_ICON[u];
              return (
                <button
                  type="button"
                  key={u}
                  aria-pressed={uso === u}
                  className={`${chip(uso === u)} flex items-center gap-3 px-4 py-2 text-left`}
                  onClick={() => setUso(u)}
                >
                  <Icon className="size-8 shrink-0" aria-hidden />
                  <span className="leading-tight">
                    <span className="block text-xl">{USAGE_LABEL[u]}</span>
                    <span className="block text-base font-semibold">{USAGE_HINT[u]}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {uso !== "as_needed" ? (
          <div className="space-y-2">
            <p className="text-lg font-bold">Quando tomar</p>
            <div className="grid grid-cols-3 gap-2">
              {(["daily", "weekdays", "interval"] as const).map((t) => (
                <button
                  type="button"
                  key={t}
                  className={chip(freq.type === t)}
                  onClick={() =>
                    setFreq(
                      t === "daily"
                        ? { type: "daily" }
                        : t === "weekdays"
                          ? { type: "weekdays", days: [1, 2, 3, 4, 5] }
                          : { type: "interval", everyHours: 8, firstTime: "06:00" },
                    )
                  }
                >
                  {t === "daily"
                    ? "Todo dia"
                    : t === "weekdays"
                      ? "Alguns dias"
                      : "De X em X horas"}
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
                <p className="text-lg">Horários:</p>
                <div className="grid grid-cols-5 gap-1">
                  {COMMON_TIMES.map((t) => (
                    <button
                      type="button"
                      key={t}
                      className={chip(times.includes(t))}
                      onClick={() =>
                        setTimes(times.includes(t) ? times.filter((x) => x !== t) : [...times, t])
                      }
                    >
                      {t.replace(":00", "h")}
                    </button>
                  ))}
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
                ) : (
                  <BigButton type="button" variant="outline" onClick={() => setOtherOpen(true)}>
                    <Clock aria-hidden /> Outro horário
                  </BigButton>
                )}
                {times
                  .filter((t) => !COMMON_TIMES.includes(t))
                  .map((t) => (
                    <button
                      type="button"
                      key={t}
                      className={`${chip(true)} mr-2 px-3`}
                      onClick={() => setTimes(times.filter((x) => x !== t))}
                    >
                      {t} ✕
                    </button>
                  ))}
              </div>
            ) : null}
          </div>
        ) : (
          <p className="rounded-xl border-2 p-3 text-lg">
            Sem horário fixo. Na Agenda vai aparecer o botão TOMEI AGORA, que anota a hora.
          </p>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <label htmlFor="start" className="block text-lg font-bold">
              Começa em
            </label>
            <input
              id="start"
              type="date"
              className={input}
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </div>
          {uso !== "continuous" ? (
            <div className="space-y-2">
              <label htmlFor="end" className="block text-lg font-bold">
                {uso === "period" ? "Termina em" : "Termina em (opcional)"}
              </label>
              <input
                id="end"
                type="date"
                className={input}
                value={end}
                min={start}
                onChange={(e) => setEnd(e.target.value)}
              />
            </div>
          ) : (
            <p className="self-end pb-3 text-lg font-semibold">Sem data para acabar</p>
          )}
        </div>
        {uso === "period" ? (
          <div className="grid grid-cols-4 gap-2">
            {[5, 7, 10, 14].map((d) => (
              <button
                type="button"
                key={d}
                className={chip(end === addDays(start, d - 1))}
                onClick={() => setEnd(addDays(start, d - 1))}
              >
                {d} dias
              </button>
            ))}
          </div>
        ) : null}
        <Field
          id="stock"
          type="number"
          inputMode="numeric"
          label="Comprimidos em casa (opcional)"
          value={stock}
          onChange={(e) => setStock(e.target.value)}
        />
        <Field
          id="doctor"
          label="Médico que receitou (opcional)"
          value={doctor}
          onChange={(e) => setDoctor(e.target.value)}
        />
        <p className="rounded-xl border-2 p-3 text-base">
          O Cuidar+ nunca muda dose ou horário. Siga sempre a receita do médico.
        </p>
        {err ? <ErrorBox>{err}</ErrorBox> : null}
        <BigButton type="submit" loading={save.isPending}>
          Salvar remédio
        </BigButton>
      </form>
      <p className="sr-only">{freq.type === "weekdays" ? rruleFor(freq) : ""}</p>
    </Screen>
  );
}

// ---------- Filtros (Histórico e Relatórios) ----------

const chipCls = (on: boolean) =>
  `press flex min-h-14 items-center justify-center gap-1 rounded-xl border-2 px-2 text-lg font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;

const STATES: DoseState[] = ["taken", "skipped", "missed"];

type Filters = { from: string; to: string; medIds: string[]; states: DoseState[] };

function FilterPanel({
  f,
  set,
  meds,
  today,
  periods,
  open,
  onToggle,
}: {
  f: Filters;
  set: (f: Filters) => void;
  meds: { id: string; name: string }[];
  today: string;
  periods: { days: number; label: string }[];
  open: boolean;
  onToggle: () => void;
}) {
  const input = "min-h-14 w-full rounded-xl border-2 border-input bg-card px-3 text-lg";
  const toggle = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);
  const n = (f.medIds.length ? 1 : 0) + (f.states.length ? 1 : 0);
  return (
    <section className="space-y-3 rounded-2xl border-2 bg-card p-3" aria-label="Filtros">
      <div role="group" aria-label="Período" className="grid grid-cols-3 gap-2">
        {periods.map((p) => {
          const fromK = addDays(today, -(p.days - 1));
          const on = f.from === fromK && f.to === today;
          return (
            <button
              key={p.days}
              type="button"
              aria-pressed={on}
              className={chipCls(on)}
              onClick={() => set({ ...f, from: fromK, to: today })}
            >
              {p.label}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="press flex min-h-14 w-full items-center gap-2 rounded-xl border-2 px-3 text-left text-lg font-bold"
      >
        <Filter className="size-6" aria-hidden />
        <span className="flex-1">
          Mais filtros{n ? ` (${n} escolhido${n > 1 ? "s" : ""})` : ""}: datas, remédio e situação
        </span>
        {open ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
      </button>
      {open ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <label className="text-lg font-bold">
              De
              <input
                type="date"
                className={input}
                value={f.from}
                max={f.to}
                onChange={(e) => e.target.value && set({ ...f, from: e.target.value })}
              />
            </label>
            <label className="text-lg font-bold">
              Até
              <input
                type="date"
                className={input}
                value={f.to}
                min={f.from}
                max={today}
                onChange={(e) => e.target.value && set({ ...f, to: e.target.value })}
              />
            </label>
          </div>
          <fieldset className="space-y-2">
            <legend className="text-lg font-bold">Remédios</legend>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={!f.medIds.length}
                className={chipCls(!f.medIds.length)}
                onClick={() => set({ ...f, medIds: [] })}
              >
                Todos
              </button>
              {meds.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={f.medIds.includes(m.id)}
                  className={chipCls(f.medIds.includes(m.id))}
                  onClick={() => set({ ...f, medIds: toggle(f.medIds, m.id) })}
                >
                  {m.name}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="space-y-2">
            <legend className="text-lg font-bold">Situação</legend>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={!f.states.length}
                className={chipCls(!f.states.length)}
                onClick={() => set({ ...f, states: [] })}
              >
                Todas
              </button>
              {STATES.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={f.states.includes(s)}
                  className={chipCls(f.states.includes(s))}
                  onClick={() => set({ ...f, states: toggle(f.states, s) })}
                >
                  {STATE_TEXT[s]}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      ) : null}
    </section>
  );
}

/** Contadores do dia: "3 tomadas · 1 não tomada · 1 sem resposta". */
function DayCounts({ doses }: { doses: DoseEntry[] }) {
  const s = summarize(doses);
  const items = [
    { n: s.taken, t: s.taken === 1 ? "tomada" : "tomadas", c: "text-success" },
    { n: s.skipped, t: s.skipped === 1 ? "não tomada" : "não tomadas", c: "text-destructive" },
    { n: s.missed, t: "sem resposta", c: "text-amber-800" },
    ...(s.pending ? [{ n: s.pending, t: s.pending === 1 ? "pendente" : "pendentes", c: "" }] : []),
  ];
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-1 text-base font-bold">
      {items.map((i) => (
        <span key={i.t} className={i.c}>
          {i.n} {i.t}
        </span>
      ))}
    </span>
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

/** Uma dose no Histórico: dados, situação e "Corrigir". */
function DoseCard({
  d,
  changes,
  busy,
  onAnswer,
}: {
  d: DoseEntry;
  changes: DoseChangeRow[];
  busy: boolean;
  onAnswer: (d: DoseEntry, a: Answer) => void;
}) {
  const [edit, setEdit] = useState(false);
  return (
    <li className="space-y-2 rounded-xl border-2 bg-card p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-xl font-bold">
          <span className="tabular-nums">{d.asNeeded ? "" : `${brTime(d.time)} · `}</span>
          {d.name}
        </p>
        <StateBadge d={d} />
      </div>
      <p className="text-lg">
        {d.dosage}
        {d.asNeeded
          ? ` — quando precisar, tomou às ${brTime(d.time)}`
          : ` — previsto ${brDate(d.date)} às ${brTime(d.time)}`}
      </p>
      {d.answeredAt ? (
        <p className="text-base text-muted-foreground">Confirmado {answerText(d)}</p>
      ) : null}
      {changes.length ? (
        <details className="text-base">
          <summary className="cursor-pointer font-semibold">Alterações ({changes.length})</summary>
          <ul className="mt-1 list-disc pl-6">
            {changes.map((c) => (
              <li key={c.id}>{changeText(c)}</li>
            ))}
          </ul>
        </details>
      ) : null}
      {d.future ? null : edit || d.state === "missed" || d.state === "pending" ? (
        <AnswerButtons
          d={d}
          busy={busy}
          onAnswer={(x, a) => {
            onAnswer(x, a);
            setEdit(false);
          }}
        />
      ) : (
        <button
          type="button"
          onClick={() => setEdit(true)}
          className="press flex min-h-12 items-center gap-2 rounded-xl border-2 px-3 text-lg font-bold [&_svg]:size-5"
        >
          <Pencil aria-hidden /> Corrigir
        </button>
      )}
    </li>
  );
}

function Historico() {
  const now = useNow();
  const today = dayKey(now);
  const [f, setF] = useState<Filters>({
    from: addDays(today, -6),
    to: today,
    medIds: [],
    states: [],
  });
  const [more, setMore] = useState(false);
  const [openDays, setOpenDays] = useState<Record<string, boolean>>({});
  const { meds, doses, allMedications, logs, rows } = useMedsRange(f.from, f.to);
  const changes = useDoseChanges(f.from);
  const flow = useAnswerFlow(logs);
  const list = useMemo(
    () =>
      filterDoses(
        buildDoses(allMedications, logs, f.from, f.to, now).filter((d) => !d.future),
        { medIds: f.medIds, states: f.states },
      ),
    [allMedications, logs, f, now],
  );
  const days = byDay(list);
  const total = summarize(list);
  const isOpen = (k: string, i: number) => openDays[k] ?? i === 0;

  return (
    <Screen title="Meus remédios" back mod="remedios" icon={Pill} tabs={<Tabs v="historico" />}>
      <DataState
        q={{ isLoading: meds.isLoading || doses.isLoading, error: meds.error ?? doses.error }}
      >
        <div className="space-y-4">
          <FilterPanel
            f={f}
            set={setF}
            meds={rows.map((r) => ({ id: r.id, name: r.name }))}
            today={today}
            periods={[
              { days: 1, label: "Hoje" },
              { days: 7, label: "7 dias" },
              { days: 30, label: "30 dias" },
            ]}
            open={more}
            onToggle={() => setMore(!more)}
          />
          {flow.msg ? (
            flow.msg.ok ? (
              <Success>{flow.msg.t}</Success>
            ) : (
              <ErrorBox>{flow.msg.t}</ErrorBox>
            )
          ) : null}
          <p className="text-xl font-bold">
            {brDate(f.from)} a {brDate(f.to)}: tomou {total.taken} de {total.expected}
            {total.expected ? ` (${fmtPct(total.adherence)})` : ""}.
          </p>
          {days.length === 0 ? (
            <p className="text-xl">Nenhuma dose neste período e filtros.</p>
          ) : null}
          {days.map((day, i) => {
            const open = isOpen(day.date, i);
            return (
              <section key={day.date} className="rounded-2xl border-2 bg-card">
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenDays({ ...openDays, [day.date]: !open })}
                  className="press flex w-full items-center gap-3 p-4 text-left"
                >
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="block text-xl font-bold">{dayTitle(day.date, today)}</span>
                    <DayCounts doses={day.doses} />
                  </span>
                  {open ? (
                    <ChevronUp className="size-8 shrink-0" aria-hidden />
                  ) : (
                    <ChevronDown className="size-8 shrink-0" aria-hidden />
                  )}
                </button>
                {open ? (
                  <ul className="space-y-2 px-3 pb-3">
                    {day.doses.map((d) => (
                      <DoseCard
                        key={d.key}
                        d={d}
                        busy={flow.isBusy(d.key)}
                        changes={changes.data.filter(
                          (c) => c.medication_id === d.medId && c.scheduled_for === d.scheduledFor,
                        )}
                        onAnswer={(x, a) => void flow.run([x], a, today)}
                      />
                    ))}
                  </ul>
                ) : null}
              </section>
            );
          })}
        </div>
      </DataState>
    </Screen>
  );
}

// ---------- Relatórios ----------

function Relatorios() {
  const now = useNow();
  const today = dayKey(now);
  const [f, setF] = useState<Filters>({
    from: addDays(today, -29),
    to: today,
    medIds: [],
    states: [],
  });
  const [more, setMore] = useState(true);
  const [openDays, setOpenDays] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const { data: p } = useQuery(profileQuery);
  const { meds, doses, allMedications, logs, rows } = useMedsRange(f.from, f.to);
  const list = useMemo(
    () =>
      filterDoses(reportable(buildDoses(allMedications, logs, f.from, f.to, now)), {
        medIds: f.medIds,
        states: f.states,
      }),
    [allMedications, logs, f, now],
  );
  const s = summarize(list);
  const input: MedReportInput = {
    person: p?.full_name ?? undefined,
    from: f.from,
    to: f.to,
    doses: list,
    medNames: rows.filter((r) => f.medIds.includes(r.id)).map((r) => r.name),
    states: f.states,
  };

  const run = async (what: "pdf" | "xlsx" | "whats" | "medico") => {
    setBusy(true);
    setMsg(null);
    try {
      const i = { ...input, now: new Date() };
      const pdf = what !== "xlsx";
      const bytes = pdf ? medReportPdf(i) : medReportXlsx(i);
      const name = medReportFile(i, pdf ? "pdf" : "xlsx");
      const mime = pdf ? MIME.pdf : MIME.xlsx;
      if (what === "medico") {
        const r = await shareFile(
          bytes,
          name,
          mime,
          `Relatório de medicamentos${i.person ? ` — ${i.person}` : ""}`,
          `Olá, doutor(a). Segue o relatório de uso dos medicamentos (${brDate(i.from)} a ${brDate(i.to)}), feito no Cuidar+.\n\n${medReportText(i)}`,
        );
        setMsg(
          r === "fallback"
            ? { ok: true, t: "O PDF foi baixado. Anexe o arquivo no e-mail para o médico." }
            : r === "shared"
              ? { ok: true, t: "Pronto! Escolha como enviar ao médico." }
              : null,
        );
      } else if (what === "whats") {
        const r = await shareToWhatsApp(bytes, name, mime, medReportText(i));
        setMsg(
          r === "fallback"
            ? { ok: true, t: "O PDF foi baixado. No WhatsApp, toque no clipe e anexe o arquivo." }
            : r === "shared"
              ? { ok: true, t: "Pronto! Escolha a conversa no WhatsApp." }
              : null,
        );
      } else {
        downloadBytes(bytes, name, mime);
        setMsg({ ok: true, t: `Arquivo ${pdf ? "PDF" : "Excel"} salvo no celular.` });
      }
      void logEvent("info", "Ação: relatório gerado", { extra: { parte: "remedios", tipo: what } });
    } catch {
      setMsg({ ok: false, t: "Não consegui gerar o arquivo. Tente de novo." });
    } finally {
      setBusy(false);
    }
  };

  const days = byDay(list);
  return (
    <Screen title="Meus remédios" back mod="remedios" icon={Pill} tabs={<Tabs v="relatorio" />}>
      <DataState
        q={{ isLoading: meds.isLoading || doses.isLoading, error: meds.error ?? doses.error }}
      >
        <div className="space-y-4">
          <FilterPanel
            f={f}
            set={setF}
            meds={rows.map((r) => ({ id: r.id, name: r.name }))}
            today={today}
            periods={[
              { days: 7, label: "7 dias" },
              { days: 30, label: "30 dias" },
              { days: 90, label: "3 meses" },
            ]}
            open={more}
            onToggle={() => setMore(!more)}
          />

          <div className="grid gap-3">
            <BigButton variant="primary" loading={busy} onClick={() => void run("medico")}>
              <Stethoscope aria-hidden /> Enviar para o médico
            </BigButton>
            <div className="grid grid-cols-2 gap-3">
              <BigButton variant="outline" disabled={busy} onClick={() => void run("pdf")}>
                <FileText aria-hidden /> Gerar PDF
              </BigButton>
              <BigButton variant="outline" disabled={busy} onClick={() => void run("xlsx")}>
                <FileSpreadsheet aria-hidden /> Exportar Excel
              </BigButton>
            </div>
            <BigButton variant="secondary" disabled={busy} onClick={() => void run("whats")}>
              <MessageCircle aria-hidden /> Compartilhar pelo WhatsApp
            </BigButton>
            <p className="text-base text-muted-foreground">
              Os arquivos usam o período, os remédios e a situação escolhidos acima.
            </p>
            {msg ? msg.ok ? <Success>{msg.t}</Success> : <ErrorBox>{msg.t}</ErrorBox> : null}
          </div>

          <section className="mod-tint mod-edge space-y-2 rounded-2xl border-2 p-4">
            <h2 className="text-2xl font-bold">Resumo</h2>
            <p className="text-base text-muted-foreground">
              {brDate(f.from)} a {brDate(f.to)}
            </p>
            <dl className="grid grid-cols-2 gap-2 text-lg">
              <SumItem t="Doses previstas" v={s.expected} />
              <SumItem t="Tomadas" v={s.taken} />
              <SumItem t="Não tomadas" v={s.skipped} />
              <SumItem t="Não respondidas" v={s.missed} />
            </dl>
            <p className="text-2xl font-bold">Adesão: {fmtPct(s.adherence)}</p>
            <p className="text-base">
              Não tomadas: {fmtPct(s.skippedPct)} · Sem resposta: {fmtPct(s.missedPct)}. Doses
              futuras e as de hoje ainda no prazo não entram no cálculo.
            </p>
          </section>

          {days.length === 0 ? (
            <p className="text-xl">Nenhuma dose neste período e filtros.</p>
          ) : null}
          {days.map((day) => {
            const open = openDays[day.date] ?? false;
            return (
              <section key={day.date} className="rounded-2xl border-2 bg-card">
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenDays({ ...openDays, [day.date]: !open })}
                  className="press flex w-full items-center gap-3 p-4 text-left"
                >
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="block text-xl font-bold">{dayTitle(day.date, today)}</span>
                    <DayCounts doses={day.doses} />
                  </span>
                  {open ? (
                    <ChevronUp className="size-8 shrink-0" aria-hidden />
                  ) : (
                    <ChevronDown className="size-8 shrink-0" aria-hidden />
                  )}
                </button>
                {open ? (
                  <ul className="space-y-2 px-3 pb-3">
                    {day.doses.map((d) => (
                      <li key={d.key} className="space-y-1 rounded-xl border-2 p-3">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <p className="text-lg font-bold">
                            {d.asNeeded ? "" : `${brTime(d.time)} · `}
                            {d.name}
                          </p>
                          <StateBadge d={d} />
                        </div>
                        <p className="text-base">
                          {d.dosage}
                          {d.answeredAt ? ` — confirmado ${answerText(d)}` : ""}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            );
          })}
        </div>
      </DataState>
    </Screen>
  );
}

function SumItem({ t, v }: { t: string; v: ReactNode }) {
  return (
    <div className="rounded-xl border-2 bg-card p-2">
      <dt className="text-base">{t}</dt>
      <dd className="text-2xl font-bold">{v}</dd>
    </div>
  );
}
