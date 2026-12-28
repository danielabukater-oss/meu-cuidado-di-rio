import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useRef, useState, type ReactNode } from "react";
import {
  BellRing,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  Check,
  Pencil,
  Plus,
  Syringe,
  X,
} from "lucide-react";
import { z } from "zod";
import { BigButton, ErrorBox, Field, Loading, Screen, Success, bigBtn } from "@/components/big-ui";
import { More, useFirst } from "@/components/compact";
import { DayRow, Pick, ROWS } from "@/components/day-rows";
import { EasyDate } from "@/components/easy-date";
import { EasyTime } from "@/components/easy-time";
import { DataState } from "@/components/data-state";
import { DeleteButton } from "@/components/delete-button";
import { PaidField } from "@/components/paid-field";
import { SpendCard } from "@/components/spend-card";
import { VoiceWizard, type Values, type WizardStep } from "@/components/voice-wizard";
import { fmtMoney } from "@/lib/appointments";
import {
  NO_DAY,
  VACCINE_OPTIONS,
  fillVaccine,
  parseDoseName,
  parseSpokenMoney,
} from "@/lib/voice-fill";
import { useVoiceHere } from "@/lib/voice-here";
import { normalize } from "@/lib/voice-parser";
import { parseDate, parsePastDate } from "@/lib/voice-tools";
import { useList, useSave } from "@/lib/db";
import { quickFuture, quickPast, type Quick } from "@/lib/easy-date";
import { NO_PAID, badPaid, paidCols, paidFrom, paidLabel, type Paid } from "@/lib/paid";
import { inRange, pastRange, vaccineSpend, type PastRange } from "@/lib/spend";
import { buildIcs, downloadIcs } from "@/lib/phone-links";
import { logEvent } from "@/lib/logger";
import { useActivePerson } from "@/lib/person-data";
import { titularQuery } from "@/lib/profile";
import {
  CALENDAR_DATE,
  CALENDAR_URL,
  OTHERS,
  baseOf,
  brHour,
  codeFor,
  inDays,
  optionGroups,
  visits,
  brDay,
  brMonth,
  bulkOf,
  isPending,
  isoDay,
  schedule,
  split,
  type Dose,
  type Group,
  type Item,
  type Option,
  type OptionGroup,
  type Visit,
  type RepeatItem,
  type VaccineRow,
} from "@/lib/vaccines";

// Vacinas, igual a Consultas: Agendar | Registrar | Histórico (src/lib/nav.ts).
// Agendar aceita dia para trás: aí já entra como tomada.
export const Route = createFileRoute("/_authenticated/vacinas")({
  validateSearch: z.object({
    // "calendario" é o nome antigo de Registrar.
    v: z.enum(["agendar", "registrar", "historico", "calendario"]).optional(),
    /** 1 = já abre o formulário de agendar. */
    nova: z.number().optional(),
    /** 1 = abrir já com o assistente guiado por voz. */
    voz: z.number().optional(),
  }),
  head: () => ({ meta: [{ title: "Vacinas — Cuidar+" }] }),
  component: Vacinas,
});

type Msg = { ok: boolean; t: string } | null;
const FAIL = "Não consegui salvar. Confira a internet e tente de novo.";
const failText = (e: unknown) =>
  /duplicate|unique/i.test(String(e)) ? "Essa vacina já está anotada nesse dia." : FAIL;
const small = (on: boolean) =>
  `press flex min-h-14 flex-1 items-center justify-center gap-1 rounded-xl border-2 px-2 text-lg font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;

const useVaccines = () =>
  useList<VaccineRow>("vaccines", { order: "taken_on", ascending: false, limit: 500 });

function Vacinas() {
  const { v, nova, voz } = Route.useSearch();
  const q = useVaccines();
  return (
    <Screen title="Vacinas" back mod="vacinas" icon={Syringe}>
      <DataState q={q}>
        {v === "historico" ? (
          <Historico rows={q.data ?? []} />
        ) : v === "registrar" || v === "calendario" ? (
          <ComVoz key={`r${voz}`} rows={q.data ?? []} voz={!!voz} futuro={false}>
            <Registrar rows={q.data ?? []} />
          </ComVoz>
        ) : (
          <ComVoz key={`a${voz}`} rows={q.data ?? []} voz={!!voz} futuro>
            <Agendar key={String(nova)} rows={q.data ?? []} abrir={!!nova} />
          </ComVoz>
        )}
      </DataState>
    </Screen>
  );
}

/** Nome e nascimento de quem está na tela (pessoa escolhida ou titular). */
function useWho() {
  const person = useActivePerson();
  const { data: me } = useQuery(titularQuery());
  return {
    ready: !!person || !!me,
    id: person?.id ?? "eu",
    birth: (person ? person.birth_date : me?.birth_date) ?? null,
    name: (person ? person.name : me?.full_name)?.split(" ")[0] ?? "",
  };
}

function FaltaData({ who }: { who: ReturnType<typeof useWho> }) {
  return (
    <div className="space-y-3 rounded-2xl border-2 bg-card p-3">
      <p className="text-xl font-bold">
        Falta a data de nascimento{who.name ? ` de ${who.name}` : ""}.
      </p>
      <p className="text-lg">É por ela que o app sabe quais vacinas são da idade.</p>
      <Link to="/configuracoes" search={{ quem: who.id }} className={bigBtn("primary")}>
        <CalendarDays aria-hidden /> Colocar a data
      </Link>
    </div>
  );
}

// ---------- Voz: a mesma frase serve para marcar ou para anotar a que já tomou ----------

function ComVoz({
  rows,
  voz,
  futuro,
  children,
}: {
  rows: VaccineRow[];
  voz: boolean;
  /** Aba Agendar: "sexta" é a próxima. Em Registrar, é a que passou. */
  futuro: boolean;
  children: ReactNode;
}) {
  const [on, setOn] = useState(voz);
  const [msg, setMsg] = useState<string | null>(null);
  const v = futuro ? "agendar" : "registrar";
  useVoiceHere({
    to: "/vacinas",
    v,
    open: () => {
      setMsg(null);
      setOn(true);
    },
  });
  return (
    <div className="space-y-3">
      {msg ? <Success>{msg}</Success> : null}
      {on ? (
        <VacinaVoz
          rows={rows}
          futuro={futuro}
          onDone={(t) => {
            setMsg(t);
            setOn(false);
          }}
          onClose={() => setOn(false)}
        />
      ) : (
        children
      )}
    </div>
  );
}

function VacinaVoz({
  rows,
  futuro,
  onDone,
  onClose,
}: {
  rows: VaccineRow[];
  futuro: boolean;
  onDone: (t: string) => void;
  onClose: () => void;
}) {
  const who = useWho();
  const { save } = useSave("vaccines");
  const today = isoDay(new Date());
  const got = useRef<Values>({});
  const later = (v: Values) => typeof v["day"] === "string" && v["day"] > today;
  const salvar = async (): Promise<string | undefined> => {
    const g = got.current;
    const names = Array.isArray(g["vac"]) ? g["vac"] : [];
    if (!names.length) return "Falta dizer qual vacina.";
    const day = String(g["day"] ?? "");
    const real = day && day !== NO_DAY ? day : null;
    if (who.birth && real && real < who.birth) return "Esse dia é antes do nascimento.";
    const ahead = !!real && real > today;
    const said = String(g["dose"] ?? "");
    const price = typeof g["price"] === "number" ? g["price"] : undefined;
    const options = optionGroups(who.birth, rows, today).flatMap((x) => x.options);
    try {
      for (const name of names) {
        // A dose que a pessoa disse; senão a marcada; senão a primeira que falta no calendário.
        const mine = options.filter((o) => o.name === name);
        const o =
          (said ? mine.find((x) => sameDose(x.dose, said)) : undefined) ??
          mine.find((x) => x.row?.status === "marcada") ??
          mine.slice().sort((a, b) => doseOrder(a.dose) - doseOrder(b.dose))[0];
        const exact = !said || !o?.dose || sameDose(o.dose, said);
        // Repete (gripe) sem dia certo não tem como ter código do dia.
        const code = o && exact && (real || !o.base) ? codeFor(o, ahead ? null : real) : null;
        await save.mutateAsync({
          ...(o?.row && exact ? { id: o.row.id } : {}),
          code,
          name,
          dose: said || (o?.dose ?? null),
          place: String(g["place"] ?? "").trim() || null,
          ...(ahead
            ? {
                status: "marcada",
                taken_on: null,
                due_on: real,
                due_time: Array.isArray(g["time"]) ? (g["time"][0] ?? null) : null,
              }
            : {
                status: "tomou",
                taken_on: real,
                due_on: null,
                due_time: null,
                paid: price === undefined ? null : price > 0,
                price: price ? price : null,
              }),
        });
      }
    } catch (e) {
      return failText(e);
    }
    void logEvent("info", "Ação: vacina por voz");
    onDone(
      ahead ? `Vacina marcada para ${brDay(real ?? "")}.` : "Vacina anotada! Está no Histórico.",
    );
    return undefined;
  };
  // As da idade aparecem primeiro na lista de tocar.
  const byAge = optionGroups(who.birth, rows, today).flatMap((g) => g.options.map((o) => o.name));
  const rank = (n: string) => (byAge.includes(n) ? byAge.indexOf(n) : 999);
  const ordered = VACCINE_OPTIONS.slice().sort((a, b) => rank(a.value) - rank(b.value));
  const steps: WizardStep[] = [
    {
      id: "vac",
      label: "Vacina",
      words: ["qual"],
      kind: "multi",
      ask: "Qual vacina? Por exemplo: gripe, ou tríplice viral.",
      options: ordered,
    },
    {
      id: "day",
      label: "Dia",
      words: ["data"],
      kind: "text",
      ...(futuro ? {} : { optional: true, assume: () => today }),
      ask: futuro ? "Que dia vai ser?" : "Que dia tomou? Por exemplo: hoje, ou ontem.",
      parse: (t) =>
        futuro
          ? parseDate(t, new Date())
          : /\b(nao lembro|nao sei|sem data)\b/.test(normalize(t))
            ? NO_DAY
            : parsePastDate(t, new Date()),
      show: (v) => (v === NO_DAY ? "Sem data" : v === today ? "Hoje" : brDay(String(v))),
    },
    {
      id: "dose",
      label: "Dose",
      kind: "text",
      optional: true,
      ask: "Qual dose? Por exemplo: segunda dose, ou reforço.",
      parse: parseDoseName,
    },
    {
      id: "time",
      label: "Horário",
      words: ["hora", "horas"],
      kind: "times",
      single: true,
      optional: true,
      when: later,
      ask: "Que horas?",
    },
    {
      id: "place",
      label: "Lugar",
      words: ["local", "posto", "clinica", "onde"],
      kind: "text",
      optional: true,
      ask: "Onde? Por exemplo: posto do bairro.",
    },
    {
      id: "price",
      label: "Quanto pagou",
      words: ["valor", "preco", "paguei"],
      kind: "number",
      optional: true,
      when: (v) => !later(v),
      ask: "Quanto pagou? Se foi de graça, diga: de graça.",
      parse: parseSpokenMoney,
      show: (v) => (v ? fmtMoney(Number(v)) : "De graça"),
      check: (v) => (Number(v) >= 0 && Number(v) <= 99999 ? undefined : "Confira o valor."),
    },
  ];
  if (!who.ready) return <Loading />;
  return (
    <VoiceWizard
      title={futuro ? "Marcar vacina" : "Anotar vacina"}
      example={
        futuro
          ? "gripe, dia dez às nove da manhã, no posto."
          : "tomou a da gripe ontem, no posto, de graça."
      }
      steps={steps}
      extract={(t) => fillVaccine(t, new Date(), futuro)}
      onValue={(id, v) => {
        got.current = { ...got.current, [id]: v };
      }}
      onFinish={salvar}
      onClose={onClose}
    />
  );
}

const plain = (s: string) => normalize(s).replace(/[^a-z0-9]/g, "");
/** "1ª dose" = "1ª dose da vida"; "Reforço" = "1º reforço". */
const sameDose = (a: string | null, b: string) => {
  if (!a) return false;
  const [x, y] = [plain(a), plain(b)];
  return x.startsWith(y) || (y === "reforco" && x.endsWith("reforco"));
};
const doseOrder = (d: string | null) =>
  /^\d/.test(d ?? "") ? Number((d ?? "")[0]) + (/refor/i.test(d ?? "") ? 5 : 0) : 5;

// ---------- Agendar ----------

const sayDay = (d: string) =>
  new Date(`${d}T12:00`).toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
const title = (r: Pick<VaccineRow, "name" | "dose">) =>
  r.dose ? `${r.name} (${r.dose.toLowerCase()})` : r.name;

function Agendar({ rows, abrir }: { rows: VaccineRow[]; abrir: boolean }) {
  const { save, removeMany } = useSave("vaccines");
  const today = isoDay(new Date());
  const list = visits(rows);
  const [form, setForm] = useState(abrir || !list.length);
  const [edit, setEdit] = useState<Visit | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);

  /** Tomou no dia marcado (ou hoje, se tomou antes do dia). */
  const took = async (v: Visit, paid: Paid) => {
    const day = v.day > today ? today : v.day;
    setBusy(true);
    setMsg(null);
    try {
      for (const r of v.rows) {
        const b = baseOf(r.code);
        await save.mutateAsync({
          id: r.id,
          status: "tomou",
          taken_on: day,
          ...paidCols(paid, r.id),
          ...(b ? { code: `${b}@${day}` } : {}),
        });
      }
      void logEvent("info", "Ação: vacina marcada foi tomada");
      setMsg({ ok: true, t: "Pronto! Está no Histórico." });
    } catch (e) {
      setMsg({ ok: false, t: failText(e) });
    } finally {
      setBusy(false);
    }
  };

  if (form || edit)
    return (
      <AgendarForm
        rows={rows}
        edit={edit}
        onClose={
          list.length || edit
            ? () => {
                setForm(false);
                setEdit(null);
              }
            : undefined
        }
        onDone={(t) => {
          setForm(false);
          setEdit(null);
          setMsg({ ok: true, t });
          window.scrollTo({ top: 0 });
        }}
      />
    );
  return (
    <div className="space-y-4">
      {msg ? msg.ok ? <Success>{msg.t}</Success> : <ErrorBox>{msg.t}</ErrorBox> : null}
      <BigButton
        variant="secondary"
        onClick={() => {
          setMsg(null);
          setForm(true);
        }}
      >
        <Plus aria-hidden /> Agendar vacina
      </BigButton>
      {list.length ? (
        <section className="space-y-2">
          <h2 className="text-xl font-bold">
            {list.length === 1 ? "1 dia marcado" : `${list.length} dias marcados`}
          </h2>
          <ul className={ROWS} aria-label="Vacinas marcadas">
            {list.map((v, i) => (
              <DayRow
                key={v.key}
                at={new Date(`${v.day}T12:00`)}
                title={v.rows.map((r) => r.name).join(", ")}
                sub={[inDays(v.day, today), brHour(v.time)].filter(Boolean).join(" · ")}
                line={v.day < today ? <b className="text-base">Tomou?</b> : null}
                warn={v.day < today}
                strong={i === 0}
                open={openKey === v.key}
                onToggle={() => setOpenKey(openKey === v.key ? null : v.key)}
              >
                <p className="first-letter:uppercase">
                  {sayDay(v.day)}
                  {v.time ? `, às ${brHour(v.time)}` : ""}
                </p>
                {v.place ? <p>📍 {v.place}</p> : null}
                <ul className="list-disc pl-6">
                  {v.rows.map((r) => (
                    <li key={r.id}>{title(r)}</li>
                  ))}
                </ul>
                <div className="grid gap-2">
                  <TookButton v={v} busy={busy} onTook={(p) => void took(v, p)} />
                  {v.day >= today ? (
                    <BigButton variant="outline" onClick={() => remind(v)}>
                      <BellRing aria-hidden /> Lembrar no celular
                    </BigButton>
                  ) : null}
                  <BigButton variant="outline" onClick={() => setEdit(v)}>
                    <Pencil aria-hidden /> Mudar
                  </BigButton>
                  <DeleteButton
                    label="Desmarcar"
                    ask="Desmarcar esta vacina?"
                    onDelete={() => removeMany.mutateAsync(v.rows.map((r) => r.id))}
                  />
                </div>
              </DayRow>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** "Já tomou" → pergunta se pagou (pode pular) → salva. */
function TookButton({ v, busy, onTook }: { v: Visit; busy: boolean; onTook: (p: Paid) => void }) {
  const [ask, setAsk] = useState(false);
  const [paid, setPaid] = useState<Paid>(NO_PAID);
  const [err, setErr] = useState<string | null>(null);
  const items = itemsOf(v.rows);
  if (!ask)
    return (
      <BigButton onClick={() => setAsk(true)}>
        <Check aria-hidden /> Já tomou
      </BigButton>
    );
  return (
    <div className="space-y-3 rounded-2xl border-2 mod-edge p-3">
      <PaidField id={`pago-${v.key}`} value={paid} onChange={setPaid} items={items} />
      {err ? <ErrorBox>{err}</ErrorBox> : null}
      <BigButton
        loading={busy}
        onClick={() => {
          const e = badPaid(
            paid,
            items.map((i) => i.key),
          );
          setErr(e);
          if (!e) onTook(paid);
        }}
      >
        <Check aria-hidden /> Salvar como tomada
      </BigButton>
    </div>
  );
}

const itemsOf = (rows: VaccineRow[]) => rows.map((r) => ({ key: r.id, name: r.name }));

/** Põe na agenda do celular: avisa 1 dia antes e na hora (sem hora, às 8h). */
function remind(v: Visit) {
  downloadIcs(
    "vacina",
    buildIcs([
      {
        uid: `vacina-${v.rows[0]?.id ?? v.key}`,
        title: `Vacina: ${v.rows.map((r) => r.name).join(", ")}`,
        description: "Levar a caderneta de vacinação.",
        ...(v.place ? { location: v.place } : {}),
        start: new Date(`${v.day}T${v.time ?? "08:00"}`),
        durationMin: 30,
        alarmsMin: v.time ? [1440, 120] : [1440, 0],
      },
    ]),
  );
}

function AgendarForm({
  rows,
  edit,
  onClose,
  onDone,
}: {
  rows: VaccineRow[];
  edit: Visit | null;
  onClose?: (() => void) | undefined;
  onDone: (msg: string) => void;
}) {
  const who = useWho();
  const { save } = useSave("vaccines");
  const today = isoDay(new Date());
  const [picked, setPicked] = useState<Option[]>([]);
  const [other, setOther] = useState("");
  const [day, setDay] = useState(edit?.day ?? "");
  const [tookToday, setTookToday] = useState(false);
  const [time, setTime] = useState(edit?.time ?? "");
  const [place, setPlace] = useState(edit?.place ?? "");
  const [paid, setPaid] = useState<Paid>(NO_PAID);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!who.ready) return <Loading />;
  const past = !!day && (day < today || (day === today && tookToday));
  const groups = edit ? [] : optionGroups(who.birth, rows, today);
  const n = edit ? edit.rows.length : picked.length + (other.trim() ? 1 : 0);

  const payItems = edit
    ? itemsOf(edit.rows)
    : [
        ...picked.map((o) => ({ key: o.key, name: o.name })),
        ...(other.trim() ? [{ key: "outra", name: other.trim() }] : []),
      ];

  const submit = async () => {
    const extra = other.trim();
    const e = !n
      ? "Escolha pelo menos uma vacina."
      : extra && extra.length < 2
        ? "Escreva o nome da outra vacina."
        : !day
          ? "Escolha o dia."
          : who.birth && day < who.birth
            ? "Esse dia é antes do nascimento. Confira."
            : past
              ? badPaid(
                  paid,
                  payItems.map((i) => i.key),
                )
              : null;
    setErr(e);
    if (e) return;
    setBusy(true);
    const when = past
      ? { status: "tomou", taken_on: day, due_on: null, due_time: null }
      : { status: "marcada", taken_on: null, due_on: day, due_time: time || null };
    const money = (key: string) => (past ? paidCols(paid, key) : {});
    const list = edit
      ? edit.rows.map((r) => {
          const b = baseOf(r.code);
          return {
            id: r.id,
            ...money(r.id),
            ...(b ? { code: codeFor({ code: null, base: b }, past ? day : null) } : {}),
          };
        })
      : [
          ...picked.map((o) => ({
            ...(o.row ? { id: o.row.id } : {}),
            code: codeFor(o, past ? day : null),
            name: o.name,
            dose: o.dose,
            ...money(o.key),
          })),
          ...(extra ? [{ code: null, name: extra, dose: null, ...money("outra") }] : []),
        ];
    try {
      for (const r of list) await save.mutateAsync({ ...r, ...when, place: place.trim() || null });
      void logEvent("info", past ? "Ação: vacina registrada" : "Ação: vacina marcada");
      onDone(
        past
          ? "Pronto! Como o dia já passou, foi para o Histórico."
          : `Vacina marcada para ${brDay(day)}.`,
      );
    } catch (x) {
      setErr(failText(x));
      setBusy(false);
    }
  };

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {edit ? (
        <p className="text-xl font-bold leading-tight">
          Mudar: {edit.rows.map((r) => title(r)).join(", ")}
        </p>
      ) : (
        <fieldset className="space-y-2">
          <legend className="mb-2 text-xl font-bold">
            Qual vacina?{" "}
            <span className="text-base font-normal">
              {n ? `${n} ${n === 1 ? "escolhida" : "escolhidas"}` : "Pode ser mais de uma"}
            </span>
          </legend>
          {!who.birth ? <FaltaData who={who} /> : null}
          {groups.map((g) => (
            <OptionBox
              key={g.key}
              g={g}
              picked={picked}
              onFlip={(o) =>
                setPicked((p) =>
                  p.some((x) => x.key === o.key) ? p.filter((x) => x.key !== o.key) : [...p, o],
                )
              }
            >
              {g.key === "outras" ? (
                <Field
                  id="ag-outra"
                  label="Não achou? Escreva o nome"
                  value={other}
                  maxLength={80}
                  onChange={(e) => setOther(e.target.value)}
                />
              ) : null}
            </OptionBox>
          ))}
        </fieldset>
      )}

      <EasyDate
        id="ag-dia"
        label="Dia (pode ser um que já passou)"
        quick={quickFuture(today)}
        birth={past ? who.birth : null}
        value={day}
        onChange={setDay}
      />
      {day === today ? (
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Hoje">
          <button
            type="button"
            aria-pressed={!tookToday}
            className={small(!tookToday)}
            onClick={() => setTookToday(false)}
          >
            Ainda vai
          </button>
          <button
            type="button"
            aria-pressed={tookToday}
            className={small(tookToday)}
            onClick={() => setTookToday(true)}
          >
            Já tomou
          </button>
        </div>
      ) : null}
      {past ? (
        <p className="rounded-2xl border-2 mod-edge mod-tint p-3 text-lg">
          Vai para o <b>Histórico</b> como tomada.
        </p>
      ) : null}
      {past ? (
        <PaidField
          id="ag-pago"
          value={paid}
          onChange={setPaid}
          items={payItems.length ? payItems : [{ key: "", name: "" }]}
        />
      ) : null}
      <More
        title={past ? "Onde tomou" : "Horário e lugar"}
        sub={[past ? "" : brHour(time), place].filter(Boolean).join(" · ") || "Se quiser"}
      >
        {past ? null : <EasyTime value={time} onChange={setTime} />}
        <Field
          id="ag-lugar"
          label="Posto ou clínica"
          value={place}
          maxLength={80}
          onChange={(e) => setPlace(e.target.value)}
        />
      </More>
      {err ? <ErrorBox>{err}</ErrorBox> : null}
      <BigButton type="submit" loading={busy}>
        <Check aria-hidden /> {past ? "Salvar como tomada" : edit ? "Salvar" : "Agendar"}
      </BigButton>
      {onClose ? (
        <BigButton type="button" variant="outline" disabled={busy} onClick={onClose}>
          <X aria-hidden /> Cancelar
        </BigButton>
      ) : null}
    </form>
  );
}

/** Grupo de vacinas para escolher: fechado, com quantas já estão escolhidas. */
function OptionBox({
  g,
  picked,
  onFlip,
  children,
}: {
  g: OptionGroup;
  picked: Option[];
  onFlip: (o: Option) => void;
  children?: ReactNode;
}) {
  const [list, more] = useFirst(g.options, 8, 20);
  const on = g.options.filter((o) => picked.some((p) => p.key === o.key));
  return (
    <More
      title={g.title}
      sub={on.length ? on.map((o) => o.name).join(", ") : `${g.options.length} vacinas`}
    >
      {children}
      <ul className="space-y-2">
        {list.map((o) => {
          const sel = on.includes(o);
          return (
            <li key={o.key}>
              <button
                type="button"
                aria-pressed={sel}
                onClick={() => onFlip(o)}
                className={`press flex min-h-14 w-full items-center gap-3 rounded-xl border-2 px-3 py-1.5 text-left leading-tight ${sel ? "mod-solid mod-edge" : "bg-card"}`}
              >
                <span
                  aria-hidden
                  className="flex size-7 shrink-0 items-center justify-center rounded-md border-2 border-current"
                >
                  {sel ? <Check className="size-5" strokeWidth={3} /> : null}
                </span>
                <span className="min-w-0 flex-1 text-lg">
                  <b>{o.name}</b>
                  {o.dose ? ` · ${o.dose}` : ""}
                  {o.row?.status === "marcada" && o.row.due_on ? (
                    <span className="block text-base">Marcada para {brDay(o.row.due_on)}</span>
                  ) : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {more}
    </More>
  );
}

// ---------- Registrar: por idade ----------

function Registrar({ rows }: { rows: VaccineRow[] }) {
  const who = useWho();
  const { save, remove, removeMany } = useSave("vaccines");
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  // Grupo em que a pessoa está mexendo não some da lista ao marcar a última dose dele.
  const [keep, setKeep] = useState<number[]>([]);
  if (!who.ready) return <Loading />;
  const { birth, name } = who;
  if (!birth)
    return (
      <div className="space-y-3">
        <FaltaData who={who} />
        <OutraVacina rows={rows} startOpen />
      </div>
    );

  const today = isoDay(new Date());
  const { groups, repeats } = schedule(birth, rows, today);
  const s = split(groups);
  const kept = [...s.before, ...s.done].filter((g) => keep.includes(g.at));
  const todo = [...s.todo, ...kept].sort((a, b) => a.at - b.at);
  const before = s.before.filter((g) => !kept.includes(g));
  const done = s.done.filter((g) => !kept.includes(g));
  const pend = groups.flatMap((g) => g.items).filter((i) => isPending(i.state)).length;
  const repTodo = repeats.filter((r) => r.state !== "proxima");
  const repPend = repeats.filter((r) => isPending(r.state)).length;
  const repNext = repeats.filter((r) => r.state === "proxima");
  const total = pend + repPend;

  const run = async (f: () => Promise<unknown>) => {
    setBusy(true);
    setMsg(null);
    try {
      await f();
      return true;
    } catch {
      setMsg({ ok: false, t: FAIL });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const mark = (i: Item, status: "tomou" | "nao") =>
    run(async () => {
      setKeep((k) => (k.includes(i.at) ? k : [...k, i.at]));
      if (i.row?.status === status) await remove.mutateAsync(i.row.id);
      else
        await save.mutateAsync({
          ...(i.row ? { id: i.row.id } : {}),
          ...base(i),
          status,
          // Estava marcada: vale o dia marcado, se já chegou.
          taken_on:
            status === "tomou" && i.row?.due_on && i.row.due_on <= today ? i.row.due_on : null,
          due_on: null,
          due_time: null,
        });
    });
  const bulk = (gs: Group[]) =>
    run(async () => {
      const list = bulkOf(gs);
      const old = list.flatMap((i) => (i.row ? [i.row.id] : []));
      if (old.length) await removeMany.mutateAsync(old);
      for (const i of list) await save.mutateAsync({ ...base(i), status: "tomou" });
      void logEvent("info", "Ação: vacinas marcadas em grupo", { extra: { quantas: list.length } });
      setMsg({ ok: true, t: `Pronto! ${list.length} doses marcadas.` });
    });

  const group = (g: Group, extra?: string) => (
    <GroupCard
      key={g.at}
      g={g}
      extra={extra}
      busy={busy}
      today={today}
      birth={birth}
      onMark={(i, st) => void mark(i, st)}
      onAll={() => {
        setKeep((k) => [...k, g.at]);
        void bulk([g]);
      }}
      onEdit={(id, p) => run(() => save.mutateAsync({ id, ...p }))}
      onSameDay={(ids, d) =>
        run(async () => {
          for (const id of ids) await save.mutateAsync({ id, taken_on: d });
        })
      }
    />
  );
  const past = [...s.todo, ...s.before];
  const toMark = bulkOf(past).length;

  return (
    <div className="space-y-3">
      <div className="mod-tint rounded-2xl border-2 mod-edge p-3">
        <p className="text-xl font-bold leading-tight">
          {total
            ? `${total} ${total === 1 ? "vacina" : "vacinas"} para conferir`
            : "Nada pendente na lista"}
        </p>
        <p className="text-base leading-snug">
          {total
            ? `Pegue a caderneta${name ? ` de ${name}` : ""} e marque o que já tomou.`
            : "Veja abaixo quais são as próximas."}
        </p>
        {toMark > 3 && !all ? (
          <BigButton variant="outline" className="mt-3 min-h-14" onClick={() => setAll(true)}>
            <Check aria-hidden /> Já tomou todas
          </BigButton>
        ) : null}
        {all ? (
          <div role="alert" className="mt-3 space-y-2">
            <p className="text-lg font-bold leading-snug">
              As {toMark} doses até a idade de hoje estão mesmo na caderneta?
            </p>
            <p className="text-base leading-snug">
              Gripe e covid-19 ficam de fora. Depois dá para corrigir uma a uma.
            </p>
            <BigButton loading={busy} onClick={() => void bulk(past).then(() => setAll(false))}>
              <Check aria-hidden /> Sim, estão
            </BigButton>
            <BigButton variant="outline" disabled={busy} onClick={() => setAll(false)}>
              <X aria-hidden /> Não
            </BigButton>
          </div>
        ) : null}
      </div>
      {msg ? msg.ok ? <Success>{msg.t}</Success> : <ErrorBox>{msg.t}</ErrorBox> : null}

      {todo.map((g) => group(g))}
      {repTodo.map((r) => (
        <RepeatCard key={r.base} r={r} today={today} birth={birth} run={run} />
      ))}

      {s.next.length || repNext.length ? (
        <More
          title="Próximas"
          sub={
            s.next[0]
              ? `${s.next[0].title}: ${s.next[0].items.map((i) => i.name).join(", ")}`
              : repNext[0]?.name
          }
          icon={<CalendarClock className="mod-text size-7 shrink-0" aria-hidden />}
        >
          <ul className="divide-y-2">
            {s.next.map((g) => (
              <li key={g.at} className="py-2 first:pt-0">
                <p className="text-lg font-bold">
                  {g.title} · a partir de {brMonth(g.items[0]?.due ?? today)}
                </p>
                {g.items.map((i) => (
                  <p key={i.code} className="text-lg leading-snug">
                    {i.name}, {i.dose.toLowerCase()}{" "}
                    <span className="text-base text-muted-foreground">({i.against})</span>
                  </p>
                ))}
              </li>
            ))}
            {repNext.map((r) => (
              <li key={r.base} className="py-2">
                <p className="text-lg font-bold">
                  {r.name} · a partir de {brMonth(r.due ?? today)}
                </p>
                <p className="text-lg leading-snug">
                  {r.everyText}
                  {r.last ? `, a última foi em ${brDay(r.last)}` : ""}
                </p>
              </li>
            ))}
          </ul>
          <Link to="/vacinas" search={{ v: "agendar", nova: 1 }} className={bigBtn("outline")}>
            <CalendarPlus aria-hidden /> Agendar
          </Link>
        </More>
      ) : null}

      <OutraVacina rows={rows} />

      {before.length ? (
        <More
          title="De quando era menor"
          sub={"Confira na caderneta"}
          icon={<Syringe className="mod-text size-7 shrink-0" aria-hidden />}
        >
          <p className="text-lg leading-snug">
            Marque as que estão na caderneta. Se faltou alguma, pergunte no posto se ainda precisa.
          </p>
          {before.map((g) => group(g))}
        </More>
      ) : null}

      {done.length ? (
        <More
          title="Idades completas"
          sub={done.map((g) => g.title).join(", ")}
          icon={<Check className="size-7 shrink-0 text-secondary" aria-hidden />}
        >
          {done.map((g) => group(g))}
        </More>
      ) : null}

      <p className="text-base leading-snug text-muted-foreground">
        <a href={CALENDAR_URL} target="_blank" rel="noreferrer" className="underline">
          Calendário do SUS
        </a>{" "}
        ({CALENDAR_DATE}). Ele muda, e dose atrasada tem regra própria: quem decide é o posto de
        saúde. Gestante, prematuro e quem tem doença crônica têm vacinas a mais.
      </p>
    </div>
  );
}

const base = (d: Pick<Dose, "code" | "name" | "dose">) => ({
  code: d.code,
  name: d.name,
  dose: d.dose,
});

function GroupCard({
  g,
  extra,
  busy,
  today,
  birth,
  onMark,
  onAll,
  onEdit,
  onSameDay,
}: {
  g: Group;
  extra?: string | undefined;
  busy: boolean;
  today: string;
  birth: string;
  onMark: (i: Item, s: "tomou" | "nao") => void;
  onAll: () => void;
  onEdit: (id: string, p: RowPatch) => Promise<boolean>;
  onSameDay: (ids: string[], d: string) => Promise<boolean>;
}) {
  const took = g.items.filter((i) => i.state === "tomou").length;
  const left = bulkOf([g]).length;
  const rows = g.items.flatMap((i) => (i.row?.status === "tomou" ? [i.row] : []));
  const undated = rows.filter((r) => !r.taken_on).map((r) => r.id);
  // Doses da mesma idade costumam ser no mesmo dia: os dias já usados viram atalho.
  const quick: Quick[] = [
    ...(g.at === 0 ? [{ label: "Dia do nascimento", day: birth }] : []),
    ...[...new Set(rows.flatMap((r) => (r.taken_on ? [r.taken_on] : [])))]
      .filter((d) => g.at !== 0 || d !== birth)
      .slice(0, 2)
      .map((d) => ({ label: brDay(d), day: d })),
  ];
  return (
    <More
      title={g.title}
      sub={extra ?? (took ? `${took} de ${g.items.length} tomadas` : `${g.items.length} doses`)}
    >
      {left > 1 ? (
        <BigButton variant="outline" className="min-h-14" disabled={busy} onClick={onAll}>
          <Check aria-hidden /> Tomou todas
        </BigButton>
      ) : null}
      {undated.length > 1 ? (
        <SameDay
          key={g.at}
          n={undated.length}
          id={`mesmo-${g.at}`}
          quick={quick}
          birth={birth}
          today={today}
          onSave={(d) => onSameDay(undated, d)}
        />
      ) : null}
      <ul className="-mb-3 divide-y-2">
        {g.items.map((i) => (
          <li key={i.code} className="space-y-2 py-3 first:pt-0">
            <div>
              <p className="text-lg font-bold leading-tight">
                {i.name} <span className="font-normal">· {i.dose}</span>
              </p>
              <p className="text-base leading-snug text-muted-foreground">{i.against}</p>
              {i.note ? <p className="text-base leading-snug">{i.note}</p> : null}
              {i.row?.status === "marcada" && i.row.due_on ? (
                <p className="mod-text text-base font-bold leading-snug">
                  Marcada para {brDay(i.row.due_on)}
                </p>
              ) : null}
              {i.state === "nao" ? (
                <p className="text-base font-bold leading-snug">
                  Leve a caderneta ao posto para colocar em dia.
                </p>
              ) : null}
            </div>
            <div className="flex gap-2 letrao:flex-col">
              <button
                type="button"
                aria-pressed={i.row?.status === "tomou"}
                aria-label={`Tomou: ${i.name}, ${i.dose}`}
                disabled={busy}
                className={small(i.row?.status === "tomou")}
                onClick={() => onMark(i, "tomou")}
              >
                {i.row?.status === "tomou" ? <Check className="size-6" aria-hidden /> : null}
                Tomou
              </button>
              <button
                type="button"
                aria-pressed={i.row?.status === "nao"}
                aria-label={`Não tomou: ${i.name}, ${i.dose}`}
                disabled={busy}
                className={`press flex min-h-14 flex-1 items-center justify-center gap-1 rounded-xl border-2 px-2 text-lg font-bold ${i.row?.status === "nao" ? "border-foreground bg-foreground text-background" : "bg-card"}`}
                onClick={() => onMark(i, "nao")}
              >
                Não tomou
              </button>
            </div>
            {i.row?.status === "tomou" ? (
              <DoseLine
                label={`${i.name}, ${i.dose}`}
                r={i.row}
                birth={birth}
                quick={quick}
                onSave={(p) => onEdit(i.row?.id ?? "", p)}
              />
            ) : null}
          </li>
        ))}
      </ul>
    </More>
  );
}

type RowPatch = Record<string, string | number | boolean | null>;

/** "Em 12/03/2024 · R$ 150,00" ou "Colocar dia e valor": abre ali mesmo. */
function DoseLine({
  label,
  r,
  birth,
  quick,
  onSave,
}: {
  label: string;
  r: VaccineRow;
  birth: string;
  quick: Quick[];
  onSave: (p: RowPatch) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const info = [r.taken_on ? `Em ${brDay(r.taken_on)}` : "", paidLabel(r)]
    .filter(Boolean)
    .join(" · ");
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-label={`Dia e valor de ${label}`}
        className="press flex min-h-12 items-center gap-2 text-left text-lg font-bold text-primary underline"
        onClick={() => setOpen(!open)}
      >
        <Pencil className="size-5 shrink-0" aria-hidden />
        {info || "Colocar dia e valor (se quiser)"}
      </button>
      {open ? (
        <EditRow
          r={r}
          birth={birth}
          quick={quick}
          onSave={async (p) => {
            if (await onSave(p)) setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

/** Várias doses marcadas sem data: põe o mesmo dia em todas de uma vez. */
function SameDay({
  id,
  n,
  quick,
  birth,
  today,
  onSave,
}: {
  id: string;
  n: number;
  quick: Quick[];
  birth: string;
  today: string;
  onSave: (d: string) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [d, setD] = useState("");
  const [err, setErr] = useState<string | null>(null);
  if (!open)
    return (
      <BigButton variant="outline" className="min-h-14" onClick={() => setOpen(true)}>
        <CalendarDays aria-hidden /> Mesmo dia nas {n}
      </BigButton>
    );
  return (
    <div className="space-y-3 rounded-2xl border-2 mod-edge p-3">
      <DayField id={id} value={d} onChange={setD} birth={birth} quick={quick} />
      {err ? <ErrorBox>{err}</ErrorBox> : null}
      <BigButton
        className="min-h-14"
        onClick={async () => {
          const e = badDay(d, birth, today, false);
          setErr(e);
          if (!e && (await onSave(d))) setOpen(false);
        }}
      >
        <Check aria-hidden /> Salvar nas {n}
      </BigButton>
    </div>
  );
}

function DayField({
  id,
  value,
  onChange,
  birth,
  quick,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  birth?: string | null | undefined;
  quick?: Quick[] | undefined;
}) {
  const today = isoDay(new Date());
  return (
    <EasyDate
      id={id}
      label="Dia em que tomou"
      side="past"
      quick={quick?.length ? quick : quickPast(today)}
      birth={birth}
      max={today}
      value={value}
      onChange={onChange}
    />
  );
}
function badDay(d: string, min: string | null, max: string, optional: boolean): string | null {
  if (!d) return optional ? null : "Escolha o dia em que tomou.";
  if (d > max) return "Esse dia ainda não chegou.";
  if (min && d < min) return "Esse dia é antes do nascimento. Confira.";
  return null;
}

/** Gripe, covid-19 e dT: cada vez que toma vira um registro, e a próxima conta da última. */
function RepeatCard({
  r,
  today,
  birth,
  run,
}: {
  r: RepeatItem;
  today: string;
  birth: string;
  run: (f: () => Promise<unknown>) => Promise<boolean>;
}) {
  const { save, remove } = useSave("vaccines");
  const [open, setOpen] = useState(false);
  const due = r.marked?.due_on ?? null;
  const [d, setD] = useState(due && due <= today ? due : today);
  const [err, setErr] = useState<string | null>(null);
  const [paid, setPaid] = useState<Paid>(NO_PAID);
  const no = r.state === "nao";
  return (
    <More
      title={r.name}
      sub={
        due
          ? `Marcada para ${brDay(due)}`
          : r.last
            ? `Última: ${brDay(r.last)}`
            : `Repete ${r.everyText}`
      }
    >
      <p className="text-lg leading-snug">
        {r.against}. Repete {r.everyText}.
        {no ? <b> Leve a caderneta ao posto para colocar em dia.</b> : null}
      </p>
      {open ? (
        <>
          <DayField id={`rep-${r.base}`} value={d} onChange={setD} birth={birth} />
          <PaidField id={`rep-pago-${r.base}`} value={paid} onChange={setPaid} />
          {err ? <ErrorBox>{err}</ErrorBox> : null}
          <BigButton
            onClick={async () => {
              const e = badDay(d, birth, today, false) ?? badPaid(paid);
              setErr(e);
              if (e) return;
              await run(async () => {
                await save.mutateAsync({
                  ...(r.marked ? { id: r.marked.id } : {}),
                  code: `${r.base}@${d}`,
                  name: r.name,
                  dose: null,
                  status: "tomou",
                  taken_on: d,
                  ...paidCols(paid),
                });
                if (r.noRow) await remove.mutateAsync(r.noRow.id);
              });
            }}
          >
            <Check aria-hidden /> Salvar
          </BigButton>
        </>
      ) : (
        <div className="flex gap-2 letrao:flex-col">
          <button
            type="button"
            aria-label={`Tomou: ${r.name}`}
            className={small(false)}
            onClick={() => setOpen(true)}
          >
            Tomou
          </button>
          <button
            type="button"
            aria-label={`Não tomou: ${r.name}`}
            aria-pressed={no}
            className={`press flex min-h-14 flex-1 items-center justify-center rounded-xl border-2 px-2 text-lg font-bold ${no ? "border-foreground bg-foreground text-background" : "bg-card"}`}
            onClick={() =>
              void run(() =>
                r.noRow
                  ? remove.mutateAsync(r.noRow.id)
                  : save.mutateAsync({
                      ...(r.marked ? { id: r.marked.id } : {}),
                      code: `${r.base}@nao`,
                      name: r.name,
                      status: "nao",
                      due_on: null,
                      due_time: null,
                    }),
              )
            }
          >
            Não tomou
          </button>
        </div>
      )}
    </More>
  );
}

/** Vacina de campanha, viagem ou clínica, ou mais uma de gripe, covid-19 e dT. */
function OutraVacina({ rows, startOpen = false }: { rows: VaccineRow[]; startOpen?: boolean }) {
  const { save } = useSave("vaccines");
  const today = isoDay(new Date());
  const [pick, setPick] = useState("");
  const [name, setName] = useState("");
  const [dose, setDose] = useState("");
  const [place, setPlace] = useState("");
  const [d, setD] = useState(today);
  const [paid, setPaid] = useState<Paid>(NO_PAID);
  const [msg, setMsg] = useState<Msg>(null);
  const known = OTHERS.find((x) => x.name === pick);
  const submit = async () => {
    const n = (known?.name ?? name).trim();
    const e = !pick
      ? "Escolha qual vacina."
      : n.length < 2
        ? "Escreva o nome da vacina."
        : (badDay(d, null, today, false) ?? badPaid(paid));
    if (e) return setMsg({ ok: false, t: e });
    const marked = known?.base ? rows.find((r) => r.code === `${known.base}@marcada`) : undefined;
    try {
      await save.mutateAsync({
        ...(marked ? { id: marked.id } : {}),
        code: known?.base ? `${known.base}@${d}` : null,
        name: n,
        dose: dose.trim() || null,
        place: place.trim() || null,
        status: "tomou",
        taken_on: d,
        ...paidCols(paid),
      });
      void logEvent("info", "Ação: vacina registrada");
      setPick("");
      setName("");
      setDose("");
      setPaid(NO_PAID);
      setMsg({ ok: true, t: `${n}: anotada em ${brDay(d)}.` });
    } catch (x) {
      setMsg({ ok: false, t: failText(x) });
    }
  };
  return (
    <More
      title="Outra vacina"
      sub="Campanha, viagem ou clínica"
      icon={<Plus className="mod-text size-7 shrink-0" aria-hidden />}
      startOpen={startOpen}
    >
      <form
        noValidate
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Pick
          label="Qual vacina?"
          value={pick}
          empty=""
          options={[
            { key: "", label: "Toque para escolher" },
            ...OTHERS.map((x) => ({ key: x.name, label: x.name })),
            { key: "outra", label: "Outra (escrever)" },
          ]}
          onChange={setPick}
        />
        {pick === "outra" ? (
          <Field
            id="vac-nome"
            label="Nome da vacina"
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
          />
        ) : null}
        <DayField id="vac-dia" value={d} onChange={setD} />
        <PaidField id="vac-pago" value={paid} onChange={setPaid} />
        <More title="Dose e lugar" sub="Se quiser">
          <Field
            id="vac-dose"
            label="Dose (ex.: 2ª dose)"
            value={dose}
            maxLength={40}
            onChange={(e) => setDose(e.target.value)}
          />
          <Field
            id="vac-lugar"
            label="Onde tomou"
            value={place}
            maxLength={80}
            onChange={(e) => setPlace(e.target.value)}
          />
        </More>
        {msg ? msg.ok ? <Success>{msg.t}</Success> : <ErrorBox>{msg.t}</ErrorBox> : null}
        <BigButton type="submit" loading={save.isPending}>
          <Check aria-hidden /> Salvar vacina
        </BigButton>
      </form>
    </More>
  );
}

// ---------- Histórico ----------

const PAST: { key: PastRange; label: string; say: string }[] = [
  { key: "tudo", label: "Tudo", say: "ao todo" },
  { key: "6m", label: "Últimos 6 meses", say: "nos últimos 6 meses" },
  { key: "1a", label: "Último ano", say: "no último ano" },
  { key: "antes", label: "Há mais de 1 ano", say: "há mais de 1 ano" },
  { key: "datas", label: "Outras datas", say: "nas datas escolhidas" },
];

function Historico({ rows }: { rows: VaccineRow[] }) {
  const { save, remove } = useSave("vaccines");
  const who = useWho();
  const [openId, setOpenId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const took = rows
    .filter((r) => r.status === "tomou")
    .sort(
      (a, b) =>
        (b.taken_on ?? "").localeCompare(a.taken_on ?? "") || a.name.localeCompare(b.name, "pt-BR"),
    );
  const today = isoDay(new Date());
  const [range, setRange] = useState<PastRange>("tudo");
  const [dates, setDates] = useState(pastRange("1a", today));
  const [vac, setVac] = useState("*");
  const { from, to } = range === "datas" ? dates : pastRange(range, today);
  const names = [...new Set(took.map((r) => r.name))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const only = names.includes(vac) ? vac : "*";
  const ofVac = took.filter((r) => only === "*" || r.name === only);
  const shown = ofVac.filter((r) => inRange(r.taken_on ?? "", from, to));
  const undated = range === "tudo" ? 0 : ofVac.filter((r) => !r.taken_on).length;
  const [list, more] = useFirst(shown, 8);
  if (!took.length)
    return (
      <div className="space-y-3">
        <p className="text-xl font-bold">Nenhuma vacina marcada ainda.</p>
        <Link to="/vacinas" search={{ v: "registrar" }} className={bigBtn("primary")}>
          <Syringe aria-hidden /> Marcar pela caderneta
        </Link>
      </div>
    );
  return (
    <div className="space-y-3">
      <h2 className="text-xl font-bold">
        {shown.length} {shown.length === 1 ? "dose tomada" : "doses tomadas"}
      </h2>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-2">
        <Pick
          label="Período"
          value={range}
          empty="tudo"
          options={PAST.map((p) => ({ key: p.key, label: p.label }))}
          onChange={(v) => setRange(PAST.find((p) => p.key === v)?.key ?? "tudo")}
        />
        <Pick
          label="Vacina"
          all="Todas"
          value={only}
          options={names.map((n) => ({
            key: n,
            label: `${n} (${took.filter((r) => r.name === n).length})`,
          }))}
          onChange={setVac}
        />
      </div>
      {range === "datas" ? (
        <div className="space-y-2">
          <EasyDate
            id="hist-de"
            label="De"
            compact
            side="past"
            value={dates.from}
            onChange={(d) => d && setDates({ from: d, to: d > dates.to ? d : dates.to })}
          />
          <EasyDate
            id="hist-ate"
            label="Até"
            compact
            side="past"
            value={dates.to}
            onChange={(d) => d && setDates({ from: d < dates.from ? d : dates.from, to: d })}
          />
        </div>
      ) : null}
      <SpendCard
        items={vaccineSpend(shown)}
        by="Por vacina"
        period={PAST.find((p) => p.key === range)?.say ?? ""}
      />
      {!shown.length ? <p className="text-lg">Nenhuma vacina neste filtro.</p> : null}
      {undated ? (
        <p className="text-base text-muted-foreground">
          {undated === 1 ? "1 dose sem data só aparece" : `${undated} doses sem data só aparecem`}{" "}
          em “Tudo”.
        </p>
      ) : null}
      {err ? <ErrorBox>{err}</ErrorBox> : null}
      <ul className="space-y-2">
        {list.map((r) => {
          const open = openId === r.id;
          return (
            <li key={r.id} className="rounded-2xl border-2 bg-card">
              <button
                type="button"
                aria-expanded={open}
                className="press flex min-h-14 w-full items-center gap-2 px-3 py-2 text-left"
                onClick={() => setOpenId(open ? null : r.id)}
              >
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-lg font-bold leading-tight">
                    {r.name}
                    {r.dose ? <span className="font-normal"> · {r.dose}</span> : null}
                  </span>
                  <span className="block text-base">
                    {[r.taken_on ? brDay(r.taken_on) : "Sem data", r.place, paidLabel(r)]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <Pencil className="size-6 shrink-0 text-primary" aria-hidden />
              </button>
              {open ? (
                <div className="space-y-3 border-t-2 p-3">
                  <EditRow
                    r={r}
                    birth={who.birth}
                    onSave={async (p) => {
                      setErr(null);
                      try {
                        await save.mutateAsync({ id: r.id, ...p });
                        setOpenId(null);
                      } catch {
                        setErr(FAIL);
                      }
                    }}
                  />
                  <DeleteButton
                    what={`${r.name}${r.dose ? `, ${r.dose.toLowerCase()}` : ""}`}
                    onDelete={() => remove.mutateAsync(r.id)}
                  />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {more}
    </div>
  );
}

/** Dia, valor e lugar de uma dose já tomada (Registrar e Histórico). */
function EditRow({
  r,
  birth = null,
  quick,
  onSave,
}: {
  r: VaccineRow;
  birth?: string | null;
  quick?: Quick[];
  onSave: (p: RowPatch) => Promise<void>;
}) {
  const [d, setD] = useState(r.taken_on ?? "");
  const [place, setPlace] = useState(r.place ?? "");
  const [paid, setPaid] = useState<Paid>(paidFrom(r));
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const rep = baseOf(r.code);
  return (
    <div className="space-y-3">
      <DayField id={`ed-${r.id}`} value={d} onChange={setD} birth={birth} quick={quick} />
      <PaidField id={`pago-${r.id}`} value={paid} onChange={setPaid} />
      <Field
        id={`lugar-${r.id}`}
        label="Onde tomou"
        value={place}
        maxLength={80}
        onChange={(e) => setPlace(e.target.value)}
      />
      {err ? <ErrorBox>{err}</ErrorBox> : null}
      <BigButton
        className="min-h-14"
        loading={busy}
        onClick={() => {
          const e = badDay(d, birth, isoDay(new Date()), !rep) ?? badPaid(paid);
          setErr(e);
          if (e) return;
          setBusy(true);
          void onSave({
            taken_on: d || null,
            place: place.trim() || null,
            ...paidCols(paid),
            ...(rep ? { code: `${rep}@${d}` } : {}),
          }).finally(() => setBusy(false));
        }}
      >
        <Check aria-hidden /> Salvar
      </BigButton>
    </div>
  );
}
