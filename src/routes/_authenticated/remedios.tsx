import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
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
  CheckCheck,
  X,
} from "lucide-react";
import { BigButton, ErrorBox, Field, Screen, Success, bigBtn } from "@/components/big-ui";
import { ModuleTabs, ReportTabLabel, tabCls } from "@/components/module-tabs";
import { AreaReport } from "@/components/area-report";
import { EasyTime } from "@/components/easy-time";
import { DataState } from "@/components/data-state";
import { DoseGroupCard, DoseGroupScreen } from "@/components/dose-group";
import { VoiceWizard, type WizardStep } from "@/components/voice-wizard";
import { useSave } from "@/lib/db";
import { logEvent } from "@/lib/logger";
import { buildIcs, downloadIcs } from "@/lib/phone-links";
import { profileQuery } from "@/lib/profile";
import {
  addDays,
  dayKey,
  groupDone,
  groupsForDay,
  isAsNeededOn,
  LOW_STOCK_DAYS,
  nowKey,
  rruleFor,
  stockDaysLeft,
  timesForDay,
  usageOf,
  USAGE_LABEL,
  type DoseGroup,
  type Frequency,
  type Medication,
  type UsageKind,
} from "@/lib/med-schedule";
import { toMedication, useDoseActions, useMeds, type MedRow } from "@/lib/meds-data";
import { HIST_ICON, HIST_TEXT, alarmOn, doseHistory, withAlarm } from "@/lib/med-history";

export const Route = createFileRoute("/_authenticated/remedios")({
  validateSearch: z.object({
    v: z.enum(["hoje", "lista", "novo", "historico", "relatorio"]).optional(),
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
  const v = s.v ?? "hoje";
  if (v === "novo") return <MedForm editId={s.id} voz={s.voz === 1} />;
  if (v === "lista") return <MedList />;
  if (v === "historico") return <Historico />;
  if (v === "relatorio")
    return (
      <Screen title="Meus remédios" back mod="remedios" icon={Pill} tabs={<Tabs v="relatorio" />}>
        <AreaReport area="remedios" />
      </Screen>
    );
  return <Hoje group={s.g} voz={s.voz === 1} />;
}

function Tabs({ v }: { v: string }) {
  const items = [
    { v: "hoje", t: "Agenda", i: CalendarCheck },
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

function Hoje({ group, voz }: { group?: string | undefined; voz: boolean }) {
  const { meds, doses, medications, logs, rows } = useMeds(1);
  const { data: p } = useQuery(profileQuery);
  const act = useDoseActions();
  const nav = Route.useNavigate();
  const [msg, setMsg] = useState<string | null>(null);
  const [wizard, setWizard] = useState(voz);
  // Pedido por voz feito com a tela já aberta: abre o assistente.
  useEffect(() => {
    if (voz) setWizard(true);
  }, [voz]);
  const now = new Date();
  const groups = groupsForDay(medications, now, logs);
  const open = groups.find((g) => g.time === group);
  const asNeeded = rows.filter((r) => isAsNeededOn(toMed(r), now));
  // Grupo da vez: o primeiro já no horário e ainda não resolvido (para "tomei" por voz).
  const nowHM = nowKey(now).slice(11);
  const current = groups.find((g) => !groupDone(g) && g.time <= nowHM);

  const mark = async (
    ids: string[],
    status: "taken" | "skipped" | "snoozed",
    scheduledFor: string,
  ) => {
    await act.mark(ids.map((medicationId) => ({ medicationId, scheduledFor, status })));
    if (status === "taken")
      for (const id of ids) {
        const r = rows.find((x) => x.id === id);
        if (r) await act.consumeStock(r);
      }
    void logEvent(
      "info",
      status === "taken"
        ? "Ação: remédio marcado como tomado"
        : status === "skipped"
          ? "Ação: remédio marcado como não tomado"
          : "Ação: remédio adiado",
    );
    setMsg(
      status === "taken"
        ? "Pronto! Anotado que você tomou."
        : status === "skipped"
          ? "Anotado que não tomou."
          : "Vou lembrar de novo em 15 minutos.",
    );
    if (status === "snoozed" && "Notification" in window && Notification.permission === "granted") {
      setTimeout(
        () =>
          new Notification("Cuidar+: hora do remédio", {
            body: "Você pediu para lembrar de novo.",
          }),
        15 * 60000,
      );
    }
  };

  /** "Só quando precisar": registra a hora exata em que tomou. */
  const tookNow = (r: MedRow) => mark([r.id], "taken", nowKey(new Date()));

  const exportIcs = () => {
    const withBell = medications.filter((m) => alarmOn(m.frequency));
    const events = groupsForDay(withBell, now).map((g) => {
      const [h, m] = g.time.split(":").map(Number);
      const start = new Date();
      start.setHours(h ?? 8, m ?? 0, 0, 0);
      return {
        uid: `med-${g.time}`,
        title: `Cuidar+: ${g.label} — ${g.items.length} remédio(s)`,
        description: g.items.map((i) => `${i.med.name} ${i.med.dosage}`).join(", "),
        start,
        rrule: "FREQ=DAILY",
        alarmsMin: [0],
      };
    });
    if (!events.length) {
      setMsg("Todos os alarmes estão desligados. Ligue na aba Remédios.");
      return;
    }
    downloadIcs("cuidar-remedios", buildIcs(events));
    setMsg(
      "Toque em Adicionar no calendário do celular. Ele vai tocar em cada horário (só os remédios com alarme ligado).",
    );
  };

  const voiceGroup = open ?? current;
  const doseWizard = wizard ? (
    <DoseWizard
      group={voiceGroup}
      asNeeded={asNeeded}
      onTookGroup={(g, ids) => mark(ids, "taken", g.scheduledFor)}
      onSkipGroup={(g, ids) => mark(ids, "skipped", g.scheduledFor)}
      onTookAsNeeded={(r) => tookNow(r)}
      onClose={() => setWizard(false)}
    />
  ) : (
    <BigButton variant="outline" className="mb-4" onClick={() => setWizard(true)}>
      <Mic aria-hidden /> Responder falando: tomei ou não tomei
    </BigButton>
  );

  if (open) {
    return (
      <Screen title="Hora do remédio" back mod="remedios" icon={Pill} voice={!wizard}>
        {doseWizard}
        {msg ? (
          <div className="mb-4">
            <Success>{msg}</Success>
          </div>
        ) : null}
        <DoseGroupScreen
          group={open}
          now={now}
          elderName={p?.full_name?.split(" ")[0] ?? "Seu familiar"}
          familyPhone={p?.emergency_phone ?? null}
          onTakeAll={() =>
            void mark(
              open.items
                .filter((i) => i.status === "pending" || i.status === "snoozed")
                .map((i) => i.med.id),
              "taken",
              open.scheduledFor,
            )
          }
          onItem={(id, st) => void mark([id], st, open.scheduledFor)}
        />
        <BigButton
          variant="outline"
          className="mt-5"
          onClick={() => void nav({ search: { v: "hoje" } })}
        >
          Ver todos os horários
        </BigButton>
      </Screen>
    );
  }

  const low = rows.filter((r) => {
    const d = stockDaysLeft({ ...toMed(r) });
    return d !== undefined && d <= LOW_STOCK_DAYS;
  });

  return (
    <Screen
      title="Meus remédios"
      back
      mod="remedios"
      icon={Pill}
      voice={!wizard}
      tabs={<Tabs v="hoje" />}
    >
      <DataState
        q={{ isLoading: meds.isLoading || doses.isLoading, error: meds.error ?? doses.error }}
      >
        <div className="space-y-4">
          {groups.length || asNeeded.length ? doseWizard : null}
          {msg ? <Success>{msg}</Success> : null}
          {low.map((r) => (
            <ErrorBox key={r.id}>Está acabando: {r.name}. Peça para comprar mais.</ErrorBox>
          ))}
          {groups.length === 0 && asNeeded.length === 0 ? (
            <p className="text-xl">
              Nenhum remédio para hoje.{" "}
              {rows.length === 0 ? "Peça a um familiar para cadastrar." : ""}
            </p>
          ) : groups.length ? (
            <section aria-label="Hoje" className="space-y-3">
              <h2 className="text-2xl font-bold first-letter:uppercase">
                Hoje,{" "}
                {now.toLocaleDateString("pt-BR", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                })}
              </h2>
              {groups.map((g) => (
                <AgendaGroup
                  key={g.time}
                  g={g}
                  onOpen={() => void nav({ search: { v: "hoje", g: g.time } })}
                  onItem={(id, st) => void mark([id], st, g.scheduledFor)}
                  onAll={() =>
                    void mark(
                      g.items
                        .filter((i) => i.status === "pending" || i.status === "snoozed")
                        .map((i) => i.med.id),
                      "taken",
                      g.scheduledFor,
                    )
                  }
                />
              ))}
            </section>
          ) : null}
          {asNeeded.length ? (
            <section className="space-y-3 rounded-2xl border-2 p-4">
              <h2 className="flex items-center gap-2 text-2xl font-bold">
                <HandHelping className="size-8" aria-hidden /> Só quando precisar
              </h2>
              {asNeeded.map((r) => {
                const last = logs
                  .filter((l) => l.medicationId === r.id && l.status === "taken")
                  .map((l) => l.scheduledFor)
                  .sort()
                  .at(-1);
                return (
                  <div key={r.id} className="space-y-2 rounded-xl border-2 bg-card p-3">
                    <p className="text-xl font-bold">
                      {r.name} — {r.dosage}
                    </p>
                    {r.purpose ? <p className="text-lg">Para: {r.purpose}</p> : null}
                    {last ? (
                      <p className="text-lg text-muted-foreground">
                        Tomou hoje às {last.slice(11).replace(":", "h")}
                      </p>
                    ) : null}
                    <BigButton variant="secondary" onClick={() => void tookNow(r)}>
                      <Check aria-hidden /> TOMEI AGORA
                    </BigButton>
                  </div>
                );
              })}
            </section>
          ) : null}
          <ProximosDias medications={medications} now={now} />
          {groups.length ? (
            <BigButton variant="secondary" onClick={exportIcs}>
              <CalendarPlus aria-hidden /> Colocar alarmes no meu celular
            </BigButton>
          ) : null}
          <Link to="/remedios" search={{ v: "novo" }} className={bigBtn("outline")}>
            <Plus aria-hidden /> Cadastrar remédio
          </Link>
        </div>
      </DataState>
    </Screen>
  );
}

/** Um horário da Agenda: cada remédio com TOMEI / NÃO TOMEI (confirmação individual). */
function AgendaGroup({
  g,
  onOpen,
  onItem,
  onAll,
}: {
  g: DoseGroup;
  onOpen: () => void;
  onItem: (medicationId: string, status: "taken" | "skipped") => void;
  onAll: () => void;
}) {
  const pend = g.items.filter((i) => i.status === "pending" || i.status === "snoozed");
  const done = groupDone(g);
  const pick = (on: boolean, good: boolean) =>
    `press flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 px-2 text-lg font-bold [&_svg]:size-6 ${
      on
        ? good
          ? "border-success bg-success text-white"
          : "border-destructive bg-destructive text-destructive-foreground"
        : "bg-card"
    }`;
  return (
    <section
      aria-label={`${g.label}, ${g.time.replace(":", "h")}`}
      className={`space-y-3 rounded-2xl border-2 p-4 ${done ? "border-success bg-success-soft" : "border-primary bg-card"}`}
    >
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-4 text-left">
        <span className="text-3xl font-bold tabular-nums">{g.time.replace(":", "h")}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-xl font-bold">{g.label}</span>
          <span className="block text-lg">
            {done ? "Tudo anotado ✓" : `${pend.length} para confirmar`}
          </span>
        </span>
        <Clock className="size-8 shrink-0 text-primary" aria-hidden />
      </button>
      <ul className="space-y-3">
        {g.items.map(({ med, status }) => (
          <li key={med.id} className="space-y-2 rounded-xl border-2 bg-card p-3">
            <p className="text-xl font-bold">{med.name}</p>
            <p className="text-lg">
              {med.dosage} — {med.pills} {med.pills === 1 ? "comprimido" : "comprimidos"}
              {status === "snoozed" ? " — adiado" : ""}
            </p>
            <div
              role="group"
              aria-label={`Confirmar ${med.name}`}
              className="grid grid-cols-2 gap-2"
            >
              <button
                type="button"
                aria-pressed={status === "taken"}
                className={pick(status === "taken", true)}
                onClick={() => status !== "taken" && onItem(med.id, "taken")}
              >
                <Check aria-hidden /> Tomei
              </button>
              <button
                type="button"
                aria-pressed={status === "skipped"}
                className={pick(status === "skipped", false)}
                onClick={() => status !== "skipped" && onItem(med.id, "skipped")}
              >
                <X aria-hidden /> Não tomei
              </button>
            </div>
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

/** Próximos 3 dias da Agenda, agrupados por horário (só para ver). */
function ProximosDias({ medications, now }: { medications: Medication[]; now: Date }) {
  const days = [1, 2, 3].map((i) => {
    const d = new Date(now);
    d.setDate(d.getDate() + i);
    return { i, d, groups: groupsForDay(medications, d) };
  });
  if (!days.some((x) => x.groups.length)) return null;
  return (
    <section aria-label="Próximos dias" className="space-y-3">
      <h2 className="flex items-center gap-2 text-2xl font-bold">
        <CalendarRange className="size-8" aria-hidden /> Próximos dias
      </h2>
      {days.map(({ i, d, groups }) => (
        <div key={i} className="space-y-2 rounded-2xl border-2 bg-card p-4">
          <h3 className="text-xl font-bold first-letter:uppercase">
            {i === 1 ? "Amanhã, " : ""}
            {d.toLocaleDateString("pt-BR", {
              weekday: i === 1 ? undefined : "long",
              day: "numeric",
              month: "long",
            })}
          </h3>
          {groups.length ? (
            <ul className="space-y-2">
              {groups.map((g) => (
                <li key={g.time} className="flex gap-3 text-lg">
                  <span className="w-16 shrink-0 font-bold tabular-nums">
                    {g.time.replace(":", "h")}
                  </span>
                  <span>{g.items.map((it) => `${it.med.name} (${it.med.dosage})`).join(", ")}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-lg text-muted-foreground">Nenhum remédio.</p>
          )}
        </div>
      ))}
    </section>
  );
}

/** Assistente por voz da hora do remédio: "Você tomou?" SIM / NÃO. */
function DoseWizard({
  group,
  asNeeded,
  onTookGroup,
  onSkipGroup,
  onTookAsNeeded,
  onClose,
}: {
  group: DoseGroup | undefined;
  asNeeded: MedRow[];
  onTookGroup: (g: DoseGroup, ids: string[]) => Promise<void>;
  onSkipGroup: (g: DoseGroup, ids: string[]) => Promise<void>;
  onTookAsNeeded: (r: MedRow) => Promise<void>;
  onClose: () => void;
}) {
  const pend = group?.items.filter((i) => i.status === "pending" || i.status === "snoozed") ?? [];
  const [ans, setAns] = useState<{ took?: boolean; extra?: string }>({});
  const steps: WizardStep[] = [];
  if (group && pend.length)
    steps.push({
      id: "took",
      kind: "yesno",
      ask: `${group.label}, ${group.time.replace(":", "h")}: ${lista(pend.map((i) => i.med.name))}. Você tomou ${pend.length > 1 ? "todos" : ""}?`,
      show: (v) => (v ? "tomei" : "não tomei"),
    });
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
        <Success>Nenhum remédio esperando agora.</Success>
        <BigButton variant="outline" onClick={onClose}>
          Fechar
        </BigButton>
      </div>
    );
  return (
    <VoiceWizard
      title="Remédios de agora"
      steps={steps}
      finishAsk="Posso anotar?"
      onValue={(id, v) =>
        setAns((a) => (id === "took" ? { ...a, took: v === true } : { ...a, extra: String(v) }))
      }
      onFinish={async () => {
        const ids = pend.map((i) => i.med.id);
        if (group && ids.length && ans.took !== undefined)
          await (ans.took ? onTookGroup(group, ids) : onSkipGroup(group, ids));
        const r = asNeeded.find((x) => x.id === ans.extra);
        if (r) await onTookAsNeeded(r);
        onClose();
      }}
      onClose={onClose}
    />
  );
}

const toMed = (r: MedRow) => ({
  id: r.id,
  name: r.name,
  dosage: r.dosage,
  pills: Number(r.pills) || 1,
  times: r.times,
  frequency: r.frequency ?? ({ type: "daily" } as Frequency),
  startDate: r.start_date,
  endDate: r.end_date,
  stock: r.stock == null ? null : Number(r.stock),
  active: r.active,
});

function MedList() {
  const { meds, rows } = useMeds(1);
  const { save, remove } = useSave("medications");
  const [confirm, setConfirm] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const toggleAlarm = async (r: MedRow) => {
    const on = !alarmOn(r.frequency);
    try {
      await save.mutateAsync({ id: r.id, frequency: withAlarm(r.frequency, on) });
      void logEvent(
        "info",
        on ? "Ação: alarme do remédio ligado" : "Ação: alarme do remédio desligado",
      );
      setMsg({
        ok: true,
        t: `Alarme de ${r.name} ${on ? "ligado" : "desligado"}. Para o celular saber, toque em "Colocar alarmes no meu celular" na Agenda.`,
      });
    } catch {
      setMsg({ ok: false, t: "Não consegui mudar o alarme. Tente de novo." });
    }
  };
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
            const m = toMed(r);
            const uso = usageOf(m);
            return (
              <li key={r.id} className="space-y-2 rounded-2xl border-2 bg-card p-4">
                <p className="text-2xl font-bold">
                  {r.name}{" "}
                  {r.is_example ? (
                    <span className="text-base text-muted-foreground">(EXEMPLO)</span>
                  ) : null}
                </p>
                <p className="text-lg">
                  {r.dosage} — {r.pills} por vez —{" "}
                  {uso === "as_needed"
                    ? "quando precisar"
                    : timesForDay(m, new Date()).join(", ") || "sem horário hoje"}
                </p>
                <p className="text-lg font-semibold">
                  {USAGE_LABEL[uso]}
                  {uso === "period" && r.end_date
                    ? ` — até ${r.end_date.split("-").reverse().join("/")}`
                    : ""}
                </p>
                {r.purpose ? (
                  <p className="text-lg text-muted-foreground">Para: {r.purpose}</p>
                ) : null}
                {r.stock != null ? <p className="text-lg">Estoque: {r.stock}</p> : null}
                {uso !== "as_needed" ? (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={alarmOn(r.frequency)}
                    disabled={save.isPending}
                    onClick={() => void toggleAlarm(r)}
                    className={`press flex min-h-14 w-full items-center gap-3 rounded-xl border-2 px-4 text-left text-lg font-bold [&_svg]:size-7 ${
                      alarmOn(r.frequency) ? "mod-tint mod-edge" : "bg-muted"
                    }`}
                  >
                    {alarmOn(r.frequency) ? <Bell aria-hidden /> : <BellOff aria-hidden />}
                    <span className="flex-1">
                      Alarme {alarmOn(r.frequency) ? "ligado" : "desligado"}
                    </span>
                    <span className="text-base font-semibold underline">
                      {alarmOn(r.frequency) ? "Desligar" : "Ligar"}
                    </span>
                  </button>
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
              </li>
            );
          })}
        </ul>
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
            Sem horário fixo. Na tela Hoje vai aparecer o botão TOMEI AGORA, que anota a hora.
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

function Historico() {
  const { meds, doses, medications, logs, rows: medRows } = useMeds(30);
  const [days, setDays] = useState(7);
  const now = new Date();
  const rows = doseHistory(medRows.map(toMedication), medications, logs, days, now);
  const taken = rows.filter((r) => r.status === "taken").length;
  const chip = (on: boolean) =>
    `press flex min-h-14 items-center justify-center rounded-xl border-2 px-2 text-lg font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;
  return (
    <Screen title="Meus remédios" back mod="remedios" icon={Pill} tabs={<Tabs v="historico" />}>
      <DataState
        q={{ isLoading: meds.isLoading || doses.isLoading, error: meds.error ?? doses.error }}
      >
        <div className="space-y-4">
          <div role="group" aria-label="Período" className="grid grid-cols-3 gap-2">
            {[1, 7, 30].map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={days === n}
                onClick={() => setDays(n)}
                className={chip(days === n)}
              >
                {n === 1 ? "Hoje" : `${n} dias`}
              </button>
            ))}
          </div>
          <p className="text-2xl font-bold">
            {days === 1 ? "Hoje" : `Últimos ${days} dias`}: tomou {taken} de {rows.length}.
          </p>
          {rows.length ? (
            <>
              <p className="text-base text-muted-foreground">
                Da mais antiga para a mais recente. Arraste para o lado para ver todas as colunas.
              </p>
              <div className="overflow-x-auto rounded-2xl border-2 bg-card">
                <table className="w-full min-w-[32rem] border-collapse text-left text-base">
                  <caption className="sr-only">Histórico dos remédios</caption>
                  <thead className="mod-tint">
                    <tr>
                      {["Medicamento", "Dose", "Data", "Horário", "Situação"].map((h) => (
                        <th key={h} scope="col" className="px-3 py-3 font-bold">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.key} className="border-t-2 align-top">
                        <td className="px-3 py-3 font-bold">{r.name}</td>
                        <td className="px-3 py-3">{r.dosage}</td>
                        <td className="whitespace-nowrap px-3 py-3">
                          {r.date.split("-").reverse().join("/")}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 tabular-nums">
                          {r.time.replace(":", "h")}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 font-bold">
                          <span aria-hidden>{HIST_ICON[r.status]} </span>
                          {HIST_TEXT[r.status]}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p className="text-xl">Nenhuma dose neste período.</p>
          )}
        </div>
      </DataState>
    </Screen>
  );
}
