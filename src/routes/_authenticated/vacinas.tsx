import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { CalendarClock, CalendarDays, Check, Pencil, Syringe, X } from "lucide-react";
import { z } from "zod";
import { BigButton, ErrorBox, Field, Loading, Screen, Success, bigBtn } from "@/components/big-ui";
import { More, useFirst } from "@/components/compact";
import { DataState } from "@/components/data-state";
import { DeleteButton } from "@/components/delete-button";
import { useList, useSave } from "@/lib/db";
import { logEvent } from "@/lib/logger";
import { useActivePerson } from "@/lib/person-data";
import { titularQuery } from "@/lib/profile";
import {
  CALENDAR_DATE,
  CALENDAR_URL,
  QUICK,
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
  type RepeatItem,
  type VaccineRow,
} from "@/lib/vaccines";

// Vacinas: a caderneta de cada pessoa. Calendário | Registrar | Histórico (src/lib/nav.ts).
export const Route = createFileRoute("/_authenticated/vacinas")({
  validateSearch: z.object({ v: z.enum(["calendario", "registrar", "historico"]).optional() }),
  head: () => ({ meta: [{ title: "Vacinas — Cuidar+" }] }),
  component: Vacinas,
});

type Msg = { ok: boolean; t: string } | null;
const FAIL = "Não consegui salvar. Confira a internet e tente de novo.";
const small = (on: boolean) =>
  `press flex min-h-14 flex-1 items-center justify-center gap-1 rounded-xl border-2 px-2 text-lg font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;

const useVaccines = () =>
  useList<VaccineRow>("vaccines", { order: "taken_on", ascending: false, limit: 500 });

function Vacinas() {
  const { v } = Route.useSearch();
  const q = useVaccines();
  return (
    <Screen title="Vacinas" back mod="vacinas" icon={Syringe}>
      <DataState q={q}>
        {v === "registrar" ? (
          <Registrar />
        ) : v === "historico" ? (
          <Historico rows={q.data ?? []} />
        ) : (
          <Calendario rows={q.data ?? []} />
        )}
      </DataState>
    </Screen>
  );
}

function Calendario({ rows }: { rows: VaccineRow[] }) {
  const person = useActivePerson();
  const { data: me } = useQuery(titularQuery());
  const { save, remove, removeMany } = useSave("vaccines");
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  // Grupo em que a pessoa está mexendo não some da lista ao marcar a última dose dele.
  const [keep, setKeep] = useState<number[]>([]);
  if (!person && !me) return <Loading />;
  const birth = person ? person.birth_date : me?.birth_date;
  const name = (person ? person.name : me?.full_name)?.split(" ")[0] ?? "";

  if (!birth)
    return (
      <div className="space-y-3">
        <p className="text-xl font-bold">Falta a data de nascimento{name ? ` de ${name}` : ""}.</p>
        <p className="text-lg">É por ela que o app sabe quais vacinas já são da idade.</p>
        <Link
          to="/configuracoes"
          search={{ quem: person?.id ?? "eu" }}
          className={bigBtn("primary")}
        >
          <CalendarDays aria-hidden /> Colocar a data
        </Link>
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
  const repNext = repeats.filter((r) => r.state === "proxima");
  const total = pend + repTodo.length;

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
          ...(status === "nao" ? { taken_on: null } : {}),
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
      onDate={(i, d) => run(() => save.mutateAsync({ id: i.row?.id, taken_on: d }))}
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
        </More>
      ) : null}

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
  onDate,
}: {
  g: Group;
  extra?: string | undefined;
  busy: boolean;
  today: string;
  birth: string;
  onMark: (i: Item, s: "tomou" | "nao") => void;
  onAll: () => void;
  onDate: (i: Item, d: string | null) => Promise<boolean>;
}) {
  const took = g.items.filter((i) => i.state === "tomou").length;
  const left = bulkOf([g]).length;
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
      <ul className="-mb-3 divide-y-2">
        {g.items.map((i) => (
          <li key={i.code} className="space-y-2 py-3 first:pt-0">
            <div>
              <p className="text-lg font-bold leading-tight">
                {i.name} <span className="font-normal">· {i.dose}</span>
              </p>
              <p className="text-base leading-snug text-muted-foreground">{i.against}</p>
              {i.note ? <p className="text-base leading-snug">{i.note}</p> : null}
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
              <DateLine
                label={`${i.name}, ${i.dose}`}
                value={i.row.taken_on}
                min={birth}
                max={today}
                onSave={(d) => onDate(i, d)}
              />
            ) : null}
          </li>
        ))}
      </ul>
    </More>
  );
}

/** "Colocar a data" / "Em 12/03/2024": abre a data ali mesmo. */
function DateLine({
  label,
  value,
  min,
  max,
  onSave,
}: {
  label: string;
  value: string | null;
  min: string;
  max: string;
  onSave: (d: string | null) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [d, setD] = useState(value ?? "");
  const [err, setErr] = useState<string | null>(null);
  if (!open)
    return (
      <button
        type="button"
        aria-label={`Data de ${label}`}
        className="press flex min-h-12 items-center gap-2 text-lg font-bold text-primary underline"
        onClick={() => {
          setD(value ?? "");
          setErr(null);
          setOpen(true);
        }}
      >
        <Pencil className="size-5" aria-hidden />
        {value ? `Em ${brDay(value)}` : "Colocar a data (se souber)"}
      </button>
    );
  return (
    <div className="space-y-2">
      <DayField id={`data-${label}`} value={d} onChange={setD} />
      {err ? <ErrorBox>{err}</ErrorBox> : null}
      <BigButton
        className="min-h-14"
        onClick={async () => {
          const e = badDay(d, min, max, true);
          setErr(e);
          if (!e && (await onSave(d || null))) setOpen(false);
        }}
      >
        <Check aria-hidden /> Salvar data
      </BigButton>
    </div>
  );
}

function DayField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block" htmlFor={id}>
      <span className="mb-1 block text-lg font-bold">Dia em que tomou</span>
      <input
        id={id}
        type="date"
        value={value}
        max={isoDay(new Date())}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-14 w-full rounded-xl border-2 border-input bg-card px-3 text-lg"
      />
    </label>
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
  const [d, setD] = useState(today);
  const [err, setErr] = useState<string | null>(null);
  const no = r.state === "nao";
  return (
    <More title={r.name} sub={r.last ? `Última: ${brDay(r.last)}` : `Repete ${r.everyText}`}>
      <p className="text-lg leading-snug">
        {r.against}. Repete {r.everyText}.
        {no ? <b> Leve a caderneta ao posto para colocar em dia.</b> : null}
      </p>
      {open ? (
        <>
          <DayField id={`rep-${r.base}`} value={d} onChange={setD} />
          {err ? <ErrorBox>{err}</ErrorBox> : null}
          <BigButton
            onClick={async () => {
              const e = badDay(d, birth, today, false);
              setErr(e);
              if (e) return;
              await run(async () => {
                await save.mutateAsync({
                  code: `${r.base}@${d}`,
                  name: r.name,
                  dose: null,
                  status: "tomou",
                  taken_on: d,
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
                  : save.mutateAsync({ code: `${r.base}@nao`, name: r.name, status: "nao" }),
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

/** Vacina fora da lista (campanha, viagem, clínica) ou mais uma de gripe, covid-19 e dT. */
function Registrar() {
  const navigate = useNavigate();
  const { save } = useSave("vaccines");
  const [pick, setPick] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [dose, setDose] = useState("");
  const [place, setPlace] = useState("");
  const [d, setD] = useState(isoDay(new Date()));
  const [err, setErr] = useState<string | null>(null);
  const quick = QUICK.find((x) => x.name === pick);
  const other = pick === "outra";
  const submit = async () => {
    const n = (quick?.name ?? name).trim();
    const e = !pick
      ? "Escolha qual vacina."
      : n.length < 2
        ? "Escreva o nome da vacina."
        : badDay(d, null, isoDay(new Date()), false);
    setErr(e);
    if (e) return;
    try {
      await save.mutateAsync({
        code: quick?.base ? `${quick.base}@${d}` : null,
        name: n,
        dose: dose.trim() || null,
        place: place.trim() || null,
        status: "tomou",
        taken_on: d,
      });
      void logEvent("info", "Ação: vacina registrada");
      void navigate({ to: "/vacinas", search: { v: "historico" } });
    } catch (x) {
      setErr(/duplicate|unique/i.test(String(x)) ? "Essa vacina já está anotada nesse dia." : FAIL);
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
      <p className="text-lg leading-snug">
        As vacinas da idade se marcam em <b>Calendário</b>. Aqui entram as outras.
      </p>
      <fieldset className="space-y-2">
        <legend className="text-lg font-bold">Qual vacina?</legend>
        <div className="grid grid-cols-2 gap-2 letrao:grid-cols-1">
          {QUICK.map((x) => (
            <button
              key={x.name}
              type="button"
              aria-pressed={pick === x.name}
              className={small(pick === x.name)}
              onClick={() => setPick(x.name)}
            >
              {x.name}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={other}
            className={small(other)}
            onClick={() => setPick("outra")}
          >
            Outra
          </button>
        </div>
      </fieldset>
      {other ? (
        <Field
          id="vac-nome"
          label="Nome da vacina"
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
        />
      ) : null}
      <DayField id="vac-dia" value={d} onChange={setD} />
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
      {err ? <ErrorBox>{err}</ErrorBox> : null}
      <BigButton type="submit" loading={save.isPending}>
        <Check aria-hidden /> Salvar vacina
      </BigButton>
    </form>
  );
}

function Historico({ rows }: { rows: VaccineRow[] }) {
  const { save, remove } = useSave("vaccines");
  const [openId, setOpenId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const took = rows
    .filter((r) => r.status === "tomou")
    .sort(
      (a, b) =>
        (b.taken_on ?? "").localeCompare(a.taken_on ?? "") || a.name.localeCompare(b.name, "pt-BR"),
    );
  const [list, more] = useFirst(took, 8);
  if (!took.length)
    return (
      <div className="space-y-3">
        <p className="text-xl font-bold">Nenhuma vacina marcada ainda.</p>
        <Link to="/vacinas" search={{ v: "calendario" }} className={bigBtn("primary")}>
          <Syringe aria-hidden /> Marcar pela caderneta
        </Link>
      </div>
    );
  return (
    <div className="space-y-3">
      <h2 className="text-xl font-bold">
        {took.length} {took.length === 1 ? "dose tomada" : "doses tomadas"}
      </h2>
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
                    {[r.taken_on ? brDay(r.taken_on) : "Sem data", r.place]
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

function EditRow({
  r,
  onSave,
}: {
  r: VaccineRow;
  onSave: (p: Record<string, string | null>) => Promise<void>;
}) {
  const [d, setD] = useState(r.taken_on ?? "");
  const [place, setPlace] = useState(r.place ?? "");
  const [err, setErr] = useState<string | null>(null);
  const rep = /^(gripe|covid|dt)@/.exec(r.code ?? "")?.[1];
  return (
    <>
      <DayField id={`ed-${r.id}`} value={d} onChange={setD} />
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
        onClick={() => {
          const e = badDay(d, null, isoDay(new Date()), !rep);
          setErr(e);
          if (!e)
            void onSave({
              taken_on: d || null,
              place: place.trim() || null,
              ...(rep ? { code: `${rep}@${d}` } : {}),
            });
        }}
      >
        <Check aria-hidden /> Salvar
      </BigButton>
    </>
  );
}
