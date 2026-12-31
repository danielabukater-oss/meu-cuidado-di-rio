import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle,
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
import { ALL_FIRST, More, useFirst, useOpenAll } from "@/components/compact";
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
import { ageText, quickFuture, quickPast, type Quick } from "@/lib/easy-date";
import { NO_PAID, badPaid, paidCols, paidFrom, paidLabel, type Paid } from "@/lib/paid";
import { inRange, pastRange, vaccineSpend, type PastRange } from "@/lib/spend";
import { vaccineAlertSpec } from "@/lib/appt-alert";
import {
  AgeFilter,
  CalPicker,
  HoldCell,
  PickedBar,
  RegisterForm,
  VaccineGrid,
} from "@/components/vaccine-matrix";
import { isDoubleTap } from "@/lib/taken-when";
import {
  ADULT_AT,
  matrix,
  nowAt,
  onlyAges,
  optionOf,
  repeatOption,
  rowToSave,
  suggested,
  type Cell,
  type Mode,
} from "@/lib/vaccine-matrix";
import { CalendarButton } from "@/components/calendar-button";
import { logEvent } from "@/lib/logger";
import { useActivePerson } from "@/lib/person-data";
import { titularQuery } from "@/lib/profile";
import {
  CALENDAR_DATE,
  CALENDAR_URL,
  PRIVATE_DATE,
  PRIVATE_URL,
  voiceOptions,
  type Cal,
  baseOf,
  brHour,
  codeFor,
  inDays,
  optionGroups,
  visits,
  brDay,
  brMonth,
  bulkOf,
  isoDay,
  schedule,
  split,
  type Option,
  type OptionGroup,
  type Visit,
  type VaccineRow,
} from "@/lib/vaccines";
import { UndoToast, type UndoMsg } from "@/components/undo-toast";
import { readCal, saveCal } from "@/lib/vaccine-cal";

// Vacinas: Agenda (marcadas) | Caderneta e registro (matriz, com filtro por idade) | Histórico.
// Marcada respondida sai da Agenda e vai para o Histórico; passou o dia sem resposta: "Não respondidas".
export const Route = createFileRoute("/_authenticated/vacinas")({
  validateSearch: z.object({
    // "agendar" = Agenda; "registrar" = Caderneta. "um" e "calendario" são nomes antigos.
    v: z.enum(["caderneta", "um", "agendar", "registrar", "historico", "calendario"]).optional(),
    /** 1 = já abre o formulário de outra vacina. */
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
  const { v = "agendar", nova, voz } = Route.useSearch();
  const q = useVaccines();
  const rows = q.data ?? [];
  const agenda = v === "agendar";
  return (
    <Screen title="Vacinas" back mod="vacinas" icon={Syringe}>
      <DataState q={q}>
        {v === "historico" ? (
          <Historico rows={rows} />
        ) : (
          <ComVoz key={`${agenda}${voz}`} rows={rows} voz={!!voz} futuro={agenda}>
            <Lancar key={String(nova)} rows={rows} abrir={!!nova} agenda={agenda} />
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
  /** Pediu para marcar: "sexta" é a próxima. Anotando a que tomou, é a que passou. */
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
    const options = voiceOptions(who.birth, rows, today, readCal(who.id));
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

// ---------- Dias marcados ----------

const sayDay = (d: string) =>
  new Date(`${d}T12:00`).toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
const title = (r: Pick<VaccineRow, "name" | "dose">) =>
  r.dose ? `${r.name} (${r.dose.toLowerCase()})` : r.name;

/** Idas ao posto já marcadas: tomou, mudar, desmarcar e pôr no calendário. */
function Marcadas({
  rows,
  list,
  today,
  onEdit,
  onMsg,
}: {
  rows: VaccineRow[];
  list: Visit[];
  today: string;
  onEdit: (v: Visit) => void;
  onMsg: (m: Msg) => void;
}) {
  const { save, removeMany } = useSave("vaccines");
  // Chegou o dia: já vem aberta, perguntando se tomou.
  const [openKey, setOpenKey] = useState<string | null>(
    list[0] && list[0].day <= today ? list[0].key : null,
  );
  const [busy, setBusy] = useState(false);

  /** Não tomou: sai da Agenda e fica no Histórico, com o dia que estava marcado. */
  const skipped = async (v: Visit) => {
    setBusy(true);
    onMsg(null);
    try {
      for (const r of v.rows) {
        const b = baseOf(r.code);
        const code = b ? `${b}@nao` : r.code;
        // Gripe, covid-19 e dT têm um "não tomou" só: vale o mais novo.
        const old = b ? rows.find((x) => x.code === code && x.id !== r.id) : undefined;
        if (old) await removeMany.mutateAsync([old.id]);
        await save.mutateAsync({ id: r.id, code, status: "nao", taken_on: null, due_time: null });
      }
      void logEvent("info", "Ação: vacina marcada não foi tomada");
      onMsg({ ok: true, t: "Anotado: não tomou. Está no Histórico." });
    } catch (e) {
      onMsg({ ok: false, t: failText(e) });
    } finally {
      setBusy(false);
    }
  };

  /** Tomou no dia marcado (ou hoje, se tomou antes do dia). */
  const took = async (v: Visit, paid: Paid) => {
    const day = v.day > today ? today : v.day;
    setBusy(true);
    onMsg(null);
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
      onMsg({ ok: true, t: "Pronto! Está no Histórico." });
    } catch (e) {
      onMsg({ ok: false, t: failText(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <ul className={ROWS} aria-label="Vacinas marcadas">
      {list.map((v, i) => (
        <DayRow
          key={v.key}
          at={new Date(`${v.day}T12:00`)}
          title={v.rows.map((r) => r.name).join(", ")}
          sub={[inDays(v.day, today), brHour(v.time)].filter(Boolean).join(" · ")}
          line={v.day <= today ? <b className="text-base">Tomou?</b> : null}
          warn={v.day <= today}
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
            <BigButton variant="outline" disabled={busy} onClick={() => void skipped(v)}>
              <X aria-hidden /> Não tomou
            </BigButton>
            {v.day >= today ? <VisitCalendar v={v} /> : null}
            <BigButton variant="outline" onClick={() => onEdit(v)}>
              <Pencil aria-hidden /> Mudar dia ou local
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
  );
}

const VisitCalendar = ({ v }: { v: Visit }) => (
  <CalendarButton
    spec={vaccineAlertSpec(v)}
    when={v.time ? "1 dia e 2 horas antes" : "1 dia antes e às 8h do dia"}
    variant="outline"
  />
);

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

/** Outra vacina, ou várias de uma vez: escolhe, diz o dia, e o dia decide se tomou ou se vai tomar. */
function VacinaForm({
  rows,
  edit,
  agenda = false,
  onClose,
  onDone,
}: {
  rows: VaccineRow[];
  edit: Visit | null;
  /** Aberto pela Agenda: atalhos para a frente e o local à vista. */
  agenda?: boolean;
  onClose?: (() => void) | undefined;
  /** `day` = dia marcado (para oferecer o calendário do celular). */
  onDone: (msg: string, day?: string) => void;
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
  const [dose, setDose] = useState("");
  const [paid, setPaid] = useState<Paid>(NO_PAID);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!who.ready) return <Loading />;
  // Só pergunta a dose quando a vacina escolhida não é do calendário.
  const asksDose = !edit && (!!other.trim() || picked.some((o) => !o.dose));
  const said = asksDose ? dose.trim() || null : null;
  const past = !!day && (day < today || (day === today && tookToday));
  const groups = edit ? [] : optionGroups(who.birth, rows, today, readCal(who.id));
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
            dose: o.dose ?? said,
            ...money(o.key),
          })),
          ...(extra ? [{ code: null, name: extra, dose: said, ...money("outra") }] : []),
        ];
    try {
      for (const r of list) await save.mutateAsync({ ...r, ...when, place: place.trim() || null });
      void logEvent("info", past ? "Ação: vacina registrada" : "Ação: vacina marcada");
      onDone(
        past
          ? "Pronto! Como o dia já passou, foi para o Histórico."
          : `Vacina marcada para ${brDay(day)}.`,
        past ? undefined : day,
      );
    } catch (x) {
      setErr(failText(x));
      setBusy(false);
    }
  };

  const local = (
    <Field
      id="ag-lugar"
      label={agenda ? "Local (se quiser)" : "Posto ou clínica"}
      placeholder={agenda ? "Posto ou clínica" : undefined}
      value={place}
      maxLength={80}
      onChange={(e) => setPlace(e.target.value)}
    />
  );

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
        label={agenda ? "Que dia vai tomar?" : "Que dia? Pode ser um que já passou"}
        quick={
          agenda
            ? quickFuture(today)
            : [
                { label: "Ontem", day: quickPast(today)[1]?.day ?? today },
                ...quickFuture(today).slice(0, 2),
              ]
        }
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
            onClick={() => setTookToday(!tookToday)}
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
      {agenda ? local : null}
      <More
        title={
          agenda
            ? asksDose
              ? "Horário e dose"
              : "Horário"
            : past
              ? "Dose e lugar"
              : "Horário e lugar"
        }
        sub={
          [past ? "" : brHour(time), said, agenda ? "" : place].filter(Boolean).join(" · ") ||
          "Se quiser"
        }
      >
        {past ? null : <EasyTime value={time} onChange={setTime} />}
        {asksDose ? (
          <Field
            id="ag-dose"
            label="Dose (ex.: 2ª dose)"
            value={dose}
            maxLength={40}
            onChange={(e) => setDose(e.target.value)}
          />
        ) : null}
        {agenda ? null : local}
      </More>
      {err ? <ErrorBox>{err}</ErrorBox> : null}
      <BigButton type="submit" loading={busy}>
        <Check aria-hidden /> {past ? "Salvar como tomada" : edit ? "Salvar" : "Marcar"}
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

// ---------- Caderneta ----------

/** Agenda e Caderneta: as duas usam o mesmo formulário, o mesmo aviso e o mesmo calendário. */
function Lancar({ rows, abrir, agenda }: { rows: VaccineRow[]; abrir: boolean; agenda: boolean }) {
  const who = useWho();
  const today = isoDay(new Date());
  const [form, setForm] = useState(abrir);
  const [edit, setEdit] = useState<Visit | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [marked, setMarked] = useState<string | null>(null);
  const say = (m: Msg, day?: string) => {
    setMsg(m);
    setMarked(day ?? null);
    if (m) window.scrollTo({ top: 0 });
  };
  if (!who.ready) return <Loading />;

  if (form || edit)
    return (
      <VacinaForm
        rows={rows}
        edit={edit}
        agenda={agenda}
        onClose={() => {
          setForm(false);
          setEdit(null);
        }}
        onDone={(t, day) => {
          setForm(false);
          setEdit(null);
          say({ ok: true, t }, day);
        }}
      />
    );

  const list = visits(rows);
  const fresh = marked ? list.find((v) => v.day === marked) : undefined;
  const openForm = () => {
    say(null);
    setForm(true);
    window.scrollTo({ top: 0 });
  };
  return (
    <div className="space-y-3">
      {msg ? msg.ok ? <Success>{msg.t}</Success> : <ErrorBox>{msg.t}</ErrorBox> : null}
      {fresh ? <VisitCalendar v={fresh} /> : null}
      {agenda ? (
        <Agenda
          rows={rows}
          list={list}
          today={today}
          onMsg={say}
          onForm={openForm}
          onEdit={(v) => {
            say(null);
            setEdit(v);
            window.scrollTo({ top: 0 });
          }}
        />
      ) : who.birth ? (
        <Matriz
          key={who.id}
          person={who.id}
          rows={rows}
          birth={who.birth}
          name={who.name}
          today={today}
          onMsg={say}
          onForm={openForm}
        />
      ) : (
        <>
          <FaltaData who={who} />
          <OutraButton onClick={openForm} />
        </>
      )}
    </div>
  );
}

/** Marcadas: as que passaram do dia sem resposta e as que ainda vão chegar. */
function Agenda({
  rows,
  list,
  today,
  onMsg,
  onForm,
  onEdit,
}: {
  rows: VaccineRow[];
  list: Visit[];
  today: string;
  onMsg: (m: Msg) => void;
  onForm: () => void;
  onEdit: (v: Visit) => void;
}) {
  const late = list.filter((v) => v.day < today);
  const next = list.filter((v) => v.day >= today);
  const props = { rows, today, onMsg, onEdit };
  return (
    <>
      <BigButton variant="secondary" onClick={onForm}>
        <CalendarPlus aria-hidden /> Agendar vacina
      </BigButton>
      {late.length ? (
        <More
          tone="border-amber-600 !bg-amber-50"
          icon={<AlertTriangle className="size-7 shrink-0 text-amber-700" aria-hidden />}
          title="Não respondidas"
          sub={late.length === 1 ? "O dia já passou: tomou?" : `${late.length} dias já passaram`}
          startOpen
        >
          <Marcadas key={late[0]?.key} list={late} {...props} />
        </More>
      ) : null}
      {next.length ? (
        <section className="space-y-2">
          <h2 className="text-xl font-bold">
            {next.length === 1 ? "1 dia marcado" : `${next.length} dias marcados`}
          </h2>
          <Marcadas key={next[0]?.key} list={next} {...props} />
        </section>
      ) : (
        <p className="text-lg">
          Nenhuma vacina marcada. Toque em Agendar vacina, ou veja a sugestão da idade em{" "}
          <Link
            to="/vacinas"
            search={{ v: "caderneta" }}
            className="inline-flex min-h-12 items-center font-bold underline"
          >
            Caderneta e registro
          </Link>
          .
        </p>
      )}
    </>
  );
}

const OutraButton = ({ onClick }: { onClick: () => void }) => (
  <BigButton variant="outline" className="border-dashed" onClick={onClick}>
    <Plus aria-hidden /> Outra vacina
  </BigButton>
);

/** Caderneta em matriz: escolhe uma ou várias e registra juntas; segurar abre o detalhe de uma. */
function Matriz({
  person,
  rows: all,
  birth,
  name,
  today,
  onMsg,
  onForm,
}: {
  person: string;
  rows: VaccineRow[];
  birth: string;
  name: string;
  today: string;
  onMsg: (m: Msg, day?: string) => void;
  onForm: () => void;
}) {
  const { save, remove } = useSave("vaccines");
  const [toast, setToast] = useState<UndoMsg | null>(null);
  /** Desmarcadas agora: somem na hora, sem esperar o banco. */
  const [gone, setGone] = useState<string[]>([]);
  const lastOff = useRef(new Map<string, number>());
  const rows = all.filter((r) => !gone.includes(r.id));
  const [picked, setPicked] = useState<Option[]>([]);
  const [form, setForm] = useState<{ picks: Option[]; mode: Mode; detail: boolean } | null>(null);
  /** Idades escolhidas no filtro (vazio = caderneta inteira). */
  const [ages, setAges] = useState<number[]>([]);
  const [cal, setCal] = useState<Cal>(() => readCal(person));
  const { age, groups, repeats } = schedule(birth, rows, today, cal);
  const { cols, rows: grid } = onlyAges(matrix(groups, age), ages);
  const hints = suggested(groups, repeats, age);
  const at = nowAt(groups, age);
  const next = split(groups).next[0];
  const empty = bulkOf(groups).filter(
    (i) => i.state !== "falta" || (i.at !== at && i.at < ADULT_AT),
  );
  const keys = picked.map((o) => o.key);
  // Botão embaixo da tabela: com filtro, as da idade escolhida; sem, as de antes sem anotação.
  const bunch = ages.length
    ? grid.flatMap((x) =>
        x.cells.flatMap((c) => (c && c.kind !== "tomou" ? [optionOf(c.item)] : [])),
      )
    : empty.map(optionOf);

  const flip = (o: Option) => {
    onMsg(null);
    setPicked((p) =>
      p.some((x) => x.key === o.key) ? p.filter((x) => x.key !== o.key) : [...p, o],
    );
  };
  /** Tocar numa já tomada desmarca (apaga a anotação); o aviso deixa desfazer. */
  const unmark = async (row: VaccineRow, what: string) => {
    onMsg(null);
    if (row.code) lastOff.current.set(row.code, Date.now());
    setGone((g) => [...g, row.id]);
    try {
      await remove.mutateAsync(row.id);
    } catch (e) {
      setGone((g) => g.filter((x) => x !== row.id));
      setToast({ ok: false, t: failText(e) });
      return;
    }
    void logEvent("info", "Ação: vacina desmarcada na caderneta");
    let undone = false;
    setToast({
      ok: true,
      t: `Desmarcada: ${what}.`,
      undo: async () => {
        if (undone) return;
        undone = true;
        // Volta igual: mesmo dia, local, valor e pessoa.
        const { id: _id, ...same } = row;
        try {
          await save.mutateAsync(same);
          setToast({ ok: true, t: `Voltou: ${what}.` });
        } catch (e) {
          undone = false;
          setToast({ ok: false, t: failText(e) });
        }
      },
    });
  };
  const tap = (c: Cell) => {
    const row = c.item.row;
    if (c.kind === "tomou" && row) return void unmark(row, `${c.item.name}, ${c.item.dose}`);
    // Toque duplo sem querer: não escolhe a que acabou de desmarcar.
    if (isDoubleTap(lastOff.current.get(c.item.code), Date.now())) return;
    flip(optionOf(c.item));
  };
  /** Acrescenta todas; se já estavam todas, tira. */
  const flipAll = (list: Option[]) => {
    const has = list.every((o) => keys.includes(o.key));
    const rest = picked.filter((p) => !list.some((o) => o.key === p.key));
    setPicked(has ? rest : [...rest, ...list]);
  };
  const open = (picks: Option[], mode: Mode, detail: boolean) => {
    onMsg(null);
    setForm({ picks, mode, detail });
    window.scrollTo({ top: 0 });
  };
  const detail = (o: Option) => open([o], o.row?.status === "marcada" ? "vai" : "tomou", true);
  const done = (t: string, day?: string) => {
    setForm(null);
    setPicked([]);
    onMsg({ ok: true, t }, day);
  };

  if (form) {
    const o = form.detail ? form.picks[0] : undefined;
    const row = o?.row;
    const erase = async () => {
      if (row) await remove.mutateAsync(row.id);
    };
    return (
      <RegisterForm
        picks={form.picks}
        mode={form.mode}
        today={today}
        birth={birth}
        onClose={() => {
          setForm(null);
          window.scrollTo({ top: 0 });
        }}
        onSave={async (list, mode, time) => {
          try {
            for (const x of list) await save.mutateAsync(rowToSave(x.o, x.l, mode, time));
          } catch (e) {
            return failText(e);
          }
          void logEvent(
            "info",
            mode === "vai" ? "Ação: vacina marcada" : "Ação: vacina registrada",
            {
              extra: { quantas: list.length },
            },
          );
          const what = list.length > 1 ? `${list.length} vacinas` : (list[0]?.o.name ?? "");
          const day = list[0]?.l.day;
          done(
            mode === "vai"
              ? `Marcado: ${what}${day && list.every((x) => x.l.day === day) ? ` para ${brDay(day)}` : ""}. Está na Agenda vacina.`
              : `Anotado como tomada: ${what}. Está no Histórico.`,
            mode === "vai" ? day : undefined,
          );
          return null;
        }}
        onNo={
          o && row?.status !== "tomou"
            ? async () => {
                try {
                  if (row?.status === "nao") await erase();
                  else
                    await save.mutateAsync({
                      ...(row ? { id: row.id } : {}),
                      code: o.code ?? `${o.base}@nao`,
                      name: o.name,
                      dose: o.dose,
                      status: "nao",
                      taken_on: null,
                      due_on: null,
                      due_time: null,
                    });
                  done(row?.status === "nao" ? "Desmarcado." : `Anotado: não tomou ${o.name}.`);
                } catch (e) {
                  onMsg({ ok: false, t: failText(e) });
                }
              }
            : undefined
        }
        onDelete={
          row && row.status !== "nao"
            ? async () => {
                await erase();
                done(row.status === "marcada" ? "Dia desmarcado." : "Apagado.");
              }
            : undefined
        }
      />
    );
  }

  return (
    <>
      <CalPicker
        cal={cal}
        onChange={(c) => {
          saveCal(person, c);
          setCal(c);
          setAges([]);
          setPicked([]);
        }}
      />
      <section
        aria-label="Sugestão"
        className="space-y-2 rounded-2xl border-2 border-yellow-600 bg-yellow-50 p-3"
      >
        <p className="text-xl font-bold leading-tight">
          {[name, ageText(birth, today)].filter(Boolean).join(", ")}
        </p>
        {hints.length ? (
          <>
            <p className="text-lg leading-snug">
              <b>Sugestão agora:</b> {[...new Set(hints.map((o) => o.name))].join(", ")}.
            </p>
            <button
              type="button"
              aria-pressed={hints.every((o) => keys.includes(o.key))}
              className={mini(hints.every((o) => keys.includes(o.key))) + " w-full"}
              onClick={() => flipAll(hints)}
            >
              <Check className="size-5 shrink-0" aria-hidden /> Escolher{" "}
              {hints.length === 1 ? "esta" : `estas ${hints.length}`}
            </button>
          </>
        ) : (
          <p className="text-lg leading-snug">Nenhuma da idade de agora está faltando.</p>
        )}
        {next ? (
          <p className="text-base leading-snug">
            Depois: {next.title.toLowerCase()}, a partir de {brMonth(next.items[0]?.due ?? today)}.
          </p>
        ) : null}
      </section>

      <OutraButton onClick={onForm} />

      {groups.length > 1 ? <AgeFilter groups={groups} picked={ages} onChange={setAges} /> : null}
      <p className="text-base leading-snug">
        Toque para escolher; <b>toque de novo para desmarcar</b>, também as já tomadas.{" "}
        <b>Segure 2 segundos</b> para ver ou mudar o dia, o local e o valor.
      </p>
      {repeats.length && !ages.length ? (
        <ul aria-label="Vacinas que se repetem" className={ROWS}>
          {repeats.map((r) => {
            const o = repeatOption(r);
            // A última que tomou: é ela que abre ao segurar, quando não há dia marcado.
            const last = rows.find(
              (x) => x.status === "tomou" && x.taken_on === r.last && baseOf(x.code) === r.base,
            );
            const due = r.marked?.due_on;
            return (
              <li key={r.base} className="flex items-center gap-2 px-3 py-1.5">
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block text-lg font-bold leading-tight">{r.name}</span>
                  <span className="block text-base">
                    {r.last ? `Última: ${brDay(r.last)}` : r.everyText}
                    {r.state === "proxima" && r.due ? ` · próxima: ${brMonth(r.due)}` : ""}
                  </span>
                </span>
                <HoldCell
                  wide
                  label={r.name}
                  kind={due ? "marcada" : r.state === "proxima" ? "proxima" : "agora"}
                  text={
                    due
                      ? `${due.slice(8)}/${due.slice(5, 7)}`
                      : r.state === "proxima"
                        ? "Mais uma"
                        : r.state === "nao"
                          ? "Falta"
                          : "Agora"
                  }
                  on={keys.includes(o.key)}
                  onTap={() => flip(o)}
                  onHold={() => detail(!r.marked && last ? { ...o, row: last } : o)}
                />
              </li>
            );
          })}
        </ul>
      ) : null}
      <VaccineGrid
        cols={cols}
        rows={grid}
        picked={keys}
        onFlip={tap}
        onOpen={(c) => detail(optionOf(c.item))}
      />
      <p className="text-base leading-snug text-muted-foreground">
        ✓ tomou · <b>Agora</b> é da idade · <b>?</b> sem anotação · <b>9 a</b> é a idade em que
        chega
      </p>
      {bunch.length > 1 ? (
        <button
          type="button"
          aria-pressed={bunch.every((o) => keys.includes(o.key))}
          className={mini(bunch.every((o) => keys.includes(o.key))) + " w-full"}
          onClick={() => flipAll(bunch)}
        >
          {ages.length
            ? `Escolher as ${bunch.length} da tabela`
            : `Escolher as ${bunch.length} de antes, sem anotação`}
        </button>
      ) : null}
      <Aviso cal={cal} />
      {toast ? (
        <UndoToast msg={toast} onClose={() => setToast(null)} high={picked.length > 0} />
      ) : null}
      {picked.length ? (
        <>
          <div aria-hidden className="h-36" />
          <PickedBar
            n={picked.length}
            onClear={() => setPicked([])}
            onMode={(m) => open(picked, m, false)}
          />
        </>
      ) : null}
    </>
  );
}

const Aviso = ({ cal }: { cal: Cal }) => (
  <p className="text-base leading-snug text-muted-foreground">
    <a
      href={cal === "sus" ? CALENDAR_URL : PRIVATE_URL}
      target="_blank"
      rel="noreferrer"
      className="underline"
    >
      {cal === "sus" ? "Calendário do SUS" : "Calendário da SBIm"}
    </a>{" "}
    ({cal === "sus" ? CALENDAR_DATE : PRIVATE_DATE}). Ele muda, e dose atrasada tem regra própria:
    quem decide é {cal === "sus" ? "o posto de saúde" : "o médico ou a clínica"}. Gestante,
    prematuro e quem tem doença crônica têm vacinas a mais.
    {cal === "sus" ? null : " O que você anota aqui vale também na caderneta pública."}
  </p>
);

const mini = (on: boolean) =>
  `press flex min-h-12 flex-1 items-center justify-center gap-1 rounded-xl border-2 px-2 text-base font-bold disabled:opacity-60 ${on ? "mod-solid mod-edge" : "bg-card"}`;

type RowPatch = Record<string, string | number | boolean | null>;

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
  const hist = useOpenAll();
  // Com tudo aberto, o formulário só aparece na que a pessoa for editar.
  const [editId, setEditId] = useState<string | null>(null);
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
  const [list, more] = useFirst(shown, hist.all ? ALL_FIRST : 8);
  const nao = rows
    .filter((r) => r.status === "nao")
    .sort((a, b) => (b.due_on ?? "").localeCompare(a.due_on ?? ""));
  const naoBox = nao.length ? (
    <More
      key={`nao-${hist.all}`}
      startOpen={hist.all}
      title="Não tomou"
      sub={`${nao.length} ${nao.length === 1 ? "vacina" : "vacinas"}`}
      icon={<X className="size-7 shrink-0" aria-hidden />}
    >
      <p className="text-base">Tomou depois? Registre na aba Caderneta e registro.</p>
      <ul className="space-y-3">
        {nao.map((r) => (
          <li key={r.id} className="space-y-1">
            <p className="text-lg font-bold leading-tight">{title(r)}</p>
            {r.due_on ? <p className="text-base">Estava marcada para {brDay(r.due_on)}</p> : null}
            <DeleteButton
              what={`o “não tomou” de ${r.name}`}
              onDelete={() => remove.mutateAsync(r.id)}
            />
          </li>
        ))}
      </ul>
    </More>
  ) : null;
  if (!took.length)
    return (
      <div className="space-y-3">
        {naoBox}
        <p className="text-xl font-bold">Nenhuma vacina tomada anotada ainda.</p>
        <Link to="/vacinas" search={{ v: "caderneta" }} className={bigBtn("primary")}>
          <Syringe aria-hidden /> Abrir a caderneta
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
      {shown.length ? hist.button : null}
      <ul className="space-y-2">
        {list.map((r) => {
          const open = hist.isOpen(r.id);
          const form = !hist.all || editId === r.id;
          return (
            <li key={r.id} className="rounded-2xl border-2 bg-card">
              <button
                type="button"
                aria-expanded={open}
                className="press flex min-h-14 w-full items-center gap-2 px-3 py-2 text-left"
                onClick={() => {
                  setEditId(null);
                  hist.toggle(r.id);
                }}
              >
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-lg font-bold leading-tight">
                    {r.name}
                    {r.dose ? <span className="font-normal"> · {r.dose}</span> : null}
                  </span>
                  <span className="block text-base">
                    <b>{r.taken_on ? brDay(r.taken_on) : "Sem data"}</b>
                    {[r.place, paidLabel(r)]
                      .filter(Boolean)
                      .map((x) => ` · ${x}`)
                      .join("")}
                  </span>
                </span>
                <Pencil className="size-6 shrink-0 text-primary" aria-hidden />
              </button>
              {open ? (
                <div className="space-y-3 border-t-2 p-3">
                  {form ? null : (
                    <BigButton variant="outline" onClick={() => setEditId(r.id)}>
                      <Pencil aria-hidden /> Editar
                    </BigButton>
                  )}
                  {form ? (
                    <EditRow
                      r={r}
                      birth={who.birth}
                      onSave={async (p) => {
                        setErr(null);
                        try {
                          await save.mutateAsync({ id: r.id, ...p });
                          setEditId(null);
                          if (!hist.all) hist.toggle(r.id);
                        } catch {
                          setErr(FAIL);
                        }
                      }}
                    />
                  ) : null}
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
      {naoBox}
    </div>
  );
}

/** Dia, valor e lugar de uma dose já tomada (Histórico). */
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
