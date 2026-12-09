import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import {
  Pill,
  Plus,
  CalendarPlus,
  Pencil,
  Trash2,
  Minus,
  ListChecks,
  BarChart3,
} from "lucide-react";
import { BigButton, ErrorBox, Field, Screen, Success, bigBtn } from "@/components/big-ui";
import { DataState } from "@/components/data-state";
import { DoseGroupCard, DoseGroupScreen } from "@/components/dose-group";
import { useSave } from "@/lib/db";
import { logEvent } from "@/lib/logger";
import { buildIcs, downloadIcs } from "@/lib/phone-links";
import { profileQuery } from "@/lib/profile";
import {
  dayKey,
  groupsForDay,
  LOW_STOCK_DAYS,
  rruleFor,
  stockDaysLeft,
  timesForDay,
  type Frequency,
} from "@/lib/med-schedule";
import { useDoseActions, useMeds, type MedRow } from "@/lib/meds-data";

export const Route = createFileRoute("/_authenticated/remedios")({
  validateSearch: z.object({
    v: z.enum(["hoje", "lista", "novo", "historico"]).optional(),
    id: z.string().optional(),
    g: z.string().optional(),
  }),
  head: () => ({ meta: [{ title: "Meus remédios — Cuidar+" }] }),
  component: Remedios,
});

function Remedios() {
  const s = Route.useSearch();
  const v = s.v ?? "hoje";
  if (v === "novo") return <MedForm editId={s.id} />;
  if (v === "lista") return <MedList />;
  if (v === "historico") return <Historico />;
  return <Hoje group={s.g} />;
}

function Tabs({ v }: { v: string }) {
  const items = [
    { v: "hoje", t: "Hoje", i: ListChecks },
    { v: "lista", t: "Remédios", i: Pill },
    { v: "historico", t: "Histórico", i: BarChart3 },
  ] as const;
  return (
    <div className="mb-5 grid grid-cols-3 gap-2">
      {items.map((x) => (
        <Link
          key={x.v}
          to="/remedios"
          search={{ v: x.v }}
          aria-current={v === x.v ? "page" : undefined}
          className={`press flex min-h-14 flex-col items-center justify-center rounded-xl border-2 text-base font-bold ${v === x.v ? "mod-solid mod-edge" : "bg-card"}`}
        >
          <x.i className="size-6" aria-hidden /> {x.t}
        </Link>
      ))}
    </div>
  );
}

function Hoje({ group }: { group?: string | undefined }) {
  const { meds, doses, medications, logs, rows } = useMeds(1);
  const { data: p } = useQuery(profileQuery);
  const act = useDoseActions();
  const nav = Route.useNavigate();
  const [msg, setMsg] = useState<string | null>(null);
  const now = new Date();
  const groups = groupsForDay(medications, now, logs);
  const open = groups.find((g) => g.time === group);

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

  const exportIcs = () => {
    const events = groupsForDay(medications, now).map((g) => {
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
    downloadIcs("cuidar-remedios", buildIcs(events));
    setMsg("Toque em Adicionar no calendário do celular. Ele vai tocar em cada horário.");
  };

  if (open) {
    return (
      <Screen title="Hora do remédio" back mod="remedios" icon={Pill}>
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
    <Screen title="Meus remédios" back mod="remedios" icon={Pill}>
      <Tabs v="hoje" />
      <DataState
        q={{ isLoading: meds.isLoading || doses.isLoading, error: meds.error ?? doses.error }}
      >
        <div className="space-y-4">
          {msg ? <Success>{msg}</Success> : null}
          {low.map((r) => (
            <ErrorBox key={r.id}>Está acabando: {r.name}. Peça para comprar mais.</ErrorBox>
          ))}
          {groups.length === 0 ? (
            <p className="text-xl">
              Nenhum remédio para hoje.{" "}
              {rows.length === 0 ? "Peça a um familiar para cadastrar." : ""}
            </p>
          ) : (
            groups.map((g) => (
              <DoseGroupCard
                key={g.time}
                group={g}
                onOpen={() => void nav({ search: { v: "hoje", g: g.time } })}
              />
            ))
          )}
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

const toMed = (r: MedRow) => ({
  id: r.id,
  name: r.name,
  dosage: r.dosage,
  pills: Number(r.pills) || 1,
  times: r.times,
  frequency: r.frequency,
  startDate: r.start_date,
  endDate: r.end_date,
  stock: r.stock == null ? null : Number(r.stock),
  active: r.active,
});

function MedList() {
  const { meds, rows } = useMeds(1);
  const { remove } = useSave("medications");
  const [confirm, setConfirm] = useState<string | null>(null);
  return (
    <Screen title="Meus remédios" back mod="remedios" icon={Pill}>
      <Tabs v="lista" />
      <DataState q={meds}>
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.id} className="space-y-2 rounded-2xl border-2 bg-card p-4">
              <p className="text-2xl font-bold">
                {r.name}{" "}
                {r.is_example ? (
                  <span className="text-base text-muted-foreground">(EXEMPLO)</span>
                ) : null}
              </p>
              <p className="text-lg">
                {r.dosage} — {r.pills} por vez —{" "}
                {timesForDay(toMed(r), new Date()).join(", ") || "sem horário hoje"}
              </p>
              {r.purpose ? (
                <p className="text-lg text-muted-foreground">Para: {r.purpose}</p>
              ) : null}
              {r.stock != null ? <p className="text-lg">Estoque: {r.stock}</p> : null}
              <div className="grid grid-cols-2 gap-2">
                <Link to="/remedios" search={{ v: "novo", id: r.id }} className={bigBtn("outline")}>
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
          ))}
        </ul>
        <Link to="/remedios" search={{ v: "novo" }} className={`${bigBtn("primary")} mt-4`}>
          <Plus aria-hidden /> Cadastrar remédio
        </Link>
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

/** Cadastro feito normalmente pelo familiar (aqui pode digitar). */
function MedForm({ editId }: { editId?: string | undefined }) {
  const { rows } = useMeds(1);
  const { save } = useSave("medications");
  const nav = Route.useNavigate();
  const r = rows.find((x) => x.id === editId);
  const [times, setTimes] = useState<string[]>(r?.times ?? ["08:00"]);
  const [pills, setPills] = useState<number>(Number(r?.pills ?? 1));
  const [freq, setFreq] = useState<Frequency>(r?.frequency ?? { type: "daily" });
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const name = String(f.get("name") ?? "").trim();
    const dosage = String(f.get("dosage") ?? "").trim();
    if (!name || !dosage) return setErr("Preencha o nome e a dose.");
    if (freq.type !== "interval" && times.length === 0)
      return setErr("Escolha pelo menos um horário.");
    if (freq.type === "weekdays" && freq.days.length === 0)
      return setErr("Escolha os dias da semana.");
    const stock = String(f.get("stock") ?? "").trim();
    try {
      await save.mutateAsync({
        ...(r ? { id: r.id } : {}),
        name,
        dosage,
        pills,
        times: [...times].sort(),
        frequency: freq,
        purpose: String(f.get("purpose") ?? "").trim() || null,
        doctor: String(f.get("doctor") ?? "").trim() || null,
        start_date: String(f.get("start") || dayKey(new Date())),
        end_date: String(f.get("end") ?? "") || null,
        stock: stock ? Number(stock) : null,
        active: true,
      });
      void logEvent("info", r ? "Ação: remédio editado" : "Ação: remédio cadastrado");
      void nav({ search: { v: "lista" } });
    } catch {
      setErr("Não consegui salvar. Tente de novo.");
    }
  };

  const chip = (on: boolean) =>
    `press min-h-14 rounded-xl border-2 text-lg font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;

  return (
    <Screen title={r ? "Editar remédio" : "Cadastrar remédio"} back mod="remedios" icon={Pill}>
      <p className="mb-4 text-lg">Para o familiar preencher, olhando a caixa ou a receita.</p>
      <form onSubmit={(e) => void submit(e)} className="space-y-6" noValidate>
        <Field id="name" name="name" label="Nome do remédio" defaultValue={r?.name ?? ""} />
        <Field id="dosage" name="dosage" label="Dose (ex.: 50 mg)" defaultValue={r?.dosage ?? ""} />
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
            <p className="text-center text-4xl font-bold">{pills}</p>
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
          name="purpose"
          label="Para que serve (opcional, ex.: pressão)"
          defaultValue={r?.purpose ?? ""}
        />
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
                {t === "daily" ? "Todo dia" : t === "weekdays" ? "Alguns dias" : "De X em X horas"}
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
          ) : (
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
              <label className="block text-lg">
                Outro horário:
                <input
                  type="time"
                  className="ml-2 min-h-12 rounded-xl border-2 bg-card px-2 text-lg"
                  onChange={(e) =>
                    e.target.value &&
                    !times.includes(e.target.value) &&
                    setTimes([...times, e.target.value])
                  }
                />
              </label>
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
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field
            id="start"
            name="start"
            type="date"
            label="Começa em"
            defaultValue={r?.start_date ?? dayKey(new Date())}
          />
          <Field
            id="end"
            name="end"
            type="date"
            label="Termina em (opcional)"
            defaultValue={r?.end_date ?? ""}
          />
        </div>
        <Field
          id="stock"
          name="stock"
          type="number"
          inputMode="numeric"
          label="Comprimidos em casa (opcional)"
          defaultValue={r?.stock ?? ""}
        />
        <Field
          id="doctor"
          name="doctor"
          label="Médico que receitou (opcional)"
          defaultValue={r?.doctor ?? ""}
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
  const { meds, doses, medications, logs } = useMeds(7);
  const days = [...Array(7)].map((_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - i);
    return d;
  });
  const rows = days.map((d) => {
    const gs = groupsForDay(medications, d, logs);
    const all = gs.flatMap((g) => g.items);
    return {
      d,
      total: all.length,
      taken: all.filter((i) => i.status === "taken").length,
      missed: all.filter((i) => i.status === "skipped").length,
    };
  });
  const total = rows.reduce((a, r) => a + r.total, 0);
  const taken = rows.reduce((a, r) => a + r.taken, 0);
  return (
    <Screen title="Meus remédios" back mod="remedios" icon={Pill}>
      <Tabs v="historico" />
      <DataState
        q={{ isLoading: meds.isLoading || doses.isLoading, error: meds.error ?? doses.error }}
      >
        <p className="mb-4 text-2xl font-bold">
          Últimos 7 dias: tomou {taken} de {total}.
        </p>
        <ul className="space-y-2">
          {rows.map((r) => (
            <li
              key={r.d.toISOString()}
              className="flex items-center gap-3 rounded-xl border-2 bg-card p-3 text-lg"
            >
              <span className="w-28 shrink-0 font-bold first-letter:uppercase">
                {r.d.toLocaleDateString("pt-BR", { weekday: "short", day: "numeric" })}
              </span>
              <span className="h-5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                <span
                  className="mod-solid block h-full"
                  style={{ width: `${r.total ? (r.taken / r.total) * 100 : 0}%` }}
                />
              </span>
              <span className="w-20 shrink-0 text-right">
                {r.taken}/{r.total}
              </span>
            </li>
          ))}
        </ul>
      </DataState>
    </Screen>
  );
}
