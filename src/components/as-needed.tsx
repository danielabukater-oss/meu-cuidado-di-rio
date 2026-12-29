import { useState } from "react";
import { Check, ChevronDown, ChevronUp, HandHelping, Pencil, X } from "lucide-react";
import { BigButton, ErrorBox } from "@/components/big-ui";
import { More, useFirst } from "@/components/compact";
import { DeleteButton } from "@/components/delete-button";
import { brTime, dayTitle } from "@/lib/med-doses";
import { nowKey, type DoseLog } from "@/lib/med-schedule";
import { useDoseDelete, useDoseMove, type MedRow } from "@/lib/meds-data";
import {
  agoKey,
  justTaken,
  dayOptions,
  hourOptions,
  minuteOptions,
  partsOf,
  QUICK_AGO,
  withPart,
} from "@/lib/taken-when";

/** "hoje às 14h35", "ontem às 22h10", "quinta, 24/12 às 08h00" */
const atText = (at: string, today: string) => {
  const day = dayTitle(at.slice(0, 10), today);
  const short = /^(Hoje|Ontem)/.test(day) ? (day.split(",")[0] ?? day) : day;
  return `${short.charAt(0).toLowerCase()}${short.slice(1)} às ${brTime(at.slice(11, 16))}`;
};
const up = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const chip =
  "press min-h-12 rounded-xl border-2 border-violet-300 bg-card px-2 text-base font-bold disabled:opacity-60";
const pick =
  "min-h-12 min-w-0 rounded-xl border-2 border-violet-600 bg-card px-2 text-lg font-bold";
const slim = "min-h-12 gap-2 px-2 py-1 text-base [&_svg]:size-6";

type Say = (m: { ok: boolean; t: string } | null) => void;
type Take = (r: MedRow, at?: string) => Promise<boolean>;

/** Primeiro item da Agenda, em roxo (as outras cores já dizem se tomou). Remédios "só quando precisar": TOMEI anota agora; no nome, muda a hora. */
export function AsNeeded({
  rows,
  logs,
  today,
  isBusy,
  onTake,
  onUndo,
  onSay,
}: {
  rows: MedRow[];
  logs: DoseLog[];
  today: string;
  isBusy: (key: string) => boolean;
  onTake: Take;
  /** Tocou de novo: apaga a anotação que acabou de fazer. */
  onUndo: (r: MedRow, at: string) => void;
  onSay: Say;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const takenOf = (id: string) =>
    logs
      .filter((l) => l.medicationId === id && l.status === "taken")
      .map((l) => l.scheduledFor)
      .sort()
      .reverse();
  const n = rows.filter((r) => takenOf(r.id)[0]?.startsWith(today)).length;
  return (
    <More
      remember="quando-precisar"
      startOpen={rows.length <= 2}
      tone="border-violet-600 !bg-violet-50"
      icon={
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-violet-700 text-white">
          <HandHelping className="size-6" aria-hidden />
        </span>
      }
      title="Só quando precisar"
      sub={`${rows.length === 1 ? rows[0]?.name : `${rows.length} remédios`}${n ? " · tomou hoje" : ""}`}
    >
      <ul className="-my-3 divide-y-2 divide-violet-200">
        {rows.map((r) => {
          const taken = takenOf(r.id);
          const open = openId === r.id;
          // Tomou há menos de 1 hora: marcado; tocar de novo desmarca (nunca vira dose repetida).
          const on = justTaken(taken[0], new Date());
          return (
            <li key={r.id} className="space-y-2 py-2">
              <div className="flex items-center gap-2 letrao:flex-col letrao:items-stretch">
                <button
                  type="button"
                  aria-expanded={open}
                  aria-label={`${r.name}: mudar quando tomou`}
                  className="press flex min-h-12 min-w-0 flex-1 items-center gap-1 text-left letrao:flex-none"
                  onClick={() => setOpenId(open ? null : r.id)}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-lg font-bold leading-tight">
                      {r.name}
                    </span>
                    <span className="block text-base leading-tight">
                      {taken[0]
                        ? `Tomou ${atText(taken[0], today)}`
                        : [r.dosage, r.purpose].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  {open ? (
                    <ChevronUp className="size-6 shrink-0" aria-hidden />
                  ) : (
                    <ChevronDown className="size-6 shrink-0" aria-hidden />
                  )}
                </button>
                <button
                  type="button"
                  aria-pressed={on}
                  aria-label={on ? `Desmarcar: ${r.name}` : `Tomei agora: ${r.name}`}
                  disabled={isBusy(`${r.id}|${nowKey(new Date())}`)}
                  className={`press flex min-h-12 shrink-0 items-center justify-center gap-1 rounded-xl border-2 border-success px-3 text-base font-bold disabled:opacity-60 ${on ? "bg-success text-white" : "bg-card"}`}
                  onClick={() => {
                    if (on && taken[0]) onUndo(r, taken[0]);
                    else void onTake(r);
                  }}
                >
                  {on ? <Check className="size-6" aria-hidden /> : null} {on ? "TOMOU" : "TOMEI"}
                </button>
              </div>
              {open ? (
                <WhenTaken r={r} taken={taken} today={today} onTake={onTake} onSay={onSay} />
              ) : null}
            </li>
          );
        })}
      </ul>
    </More>
  );
}

/** Um toque anota há pouco; "Outra hora" ou uma anotação abre dia, hora e minutos numa linha só. */
function WhenTaken({
  r,
  taken,
  today,
  onTake,
  onSay,
}: {
  r: MedRow;
  taken: string[];
  today: string;
  onTake: Take;
  onSay: Say;
}) {
  const move = useDoseMove();
  const remove = useDoseDelete();
  const [first, more] = useFirst(taken, 2);
  // "novo" = anotar outra vez; data = corrigir aquela anotação; null = só as opções.
  const [edit, setEdit] = useState<string | null>(null);
  const [at, setAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const start = (key: string) => {
    setErr(null);
    onSay(null);
    setAt(key === "novo" ? nowKey(new Date()) : key);
    setEdit(key);
  };
  const save = async (key: string, old: string | null) => {
    setErr(null);
    if (key === old) return setEdit(null);
    if (taken.includes(key)) return setErr("Já está anotado nesse horário. Escolha outro.");
    setBusy(true);
    try {
      if (old) await move(r.id, old, key);
      else if (!(await onTake(r, key))) throw new Error("não salvou");
      onSay({ ok: true, t: `${r.name}: anotado que tomou ${atText(key, today)}.` });
      setEdit(null);
    } catch {
      setErr("Não consegui salvar. Confira a internet e tente de novo.");
    } finally {
      setBusy(false);
    }
  };
  const error = err ? <ErrorBox>{err}</ErrorBox> : null;

  if (edit === null)
    return (
      <div className="space-y-2">
        <p className="text-base font-bold">Tomou antes? Toque em quando foi:</p>
        <div className="grid grid-cols-2 gap-2">
          {QUICK_AGO.map((q) => (
            <button
              key={q.min}
              type="button"
              disabled={busy}
              className={chip}
              onClick={() => void save(agoKey(q.min, new Date()), null)}
            >
              {q.label}
            </button>
          ))}
          <button type="button" disabled={busy} className={chip} onClick={() => start("novo")}>
            Outra hora
          </button>
        </div>
        {error}
        {first.length ? (
          <p className="pt-1 text-base font-bold">Corrigir o que já anotou:</p>
        ) : null}
        {first.map((k) => (
          <button
            key={k}
            type="button"
            aria-label={`Mudar: ${atText(k, today)}`}
            className={`${chip} flex w-full items-center gap-2 !px-3 text-left`}
            onClick={() => start(k)}
          >
            <span className="min-w-0 flex-1">{up(atText(k, today))}</span>
            <Pencil className="size-5 shrink-0" aria-hidden />
          </button>
        ))}
        {more}
      </div>
    );

  const now = new Date();
  const p = partsOf(at);
  const old = edit === "novo" ? null : edit;
  const set = (part: Partial<typeof p>) => setAt(withPart(at, part, new Date()));
  return (
    <div className="space-y-2">
      <p className="text-base font-bold">
        {old ? `Mudar: ${atText(old, today)}` : "Quando tomou?"}
      </p>
      <div className="flex flex-wrap gap-2">
        <select
          aria-label="Dia"
          className={`${pick} min-w-32 flex-[2]`}
          value={p.day}
          onChange={(e) => set({ day: e.target.value })}
        >
          {dayOptions(at, now).map((d) => (
            <option key={d.value} value={d.value}>
              {d.label}
            </option>
          ))}
        </select>
        <div className="flex min-w-36 flex-[2] gap-2">
          <select
            aria-label="Hora"
            className={`${pick} flex-1`}
            value={p.hour}
            onChange={(e) => set({ hour: e.target.value })}
          >
            {hourOptions(at, now).map((h) => (
              <option key={h} value={h}>
                {h}h
              </option>
            ))}
          </select>
          <select
            aria-label="Minutos"
            className={`${pick} flex-1`}
            value={p.min}
            onChange={(e) => set({ min: e.target.value })}
          >
            {minuteOptions(at, now).map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </div>
      </div>
      {error}
      <div className="grid grid-cols-2 gap-2">
        <BigButton
          variant="secondary"
          className={slim}
          loading={busy}
          onClick={() => void save(at, old)}
        >
          <Check aria-hidden /> Salvar
        </BigButton>
        <BigButton
          variant="outline"
          className={slim}
          disabled={busy}
          onClick={() => {
            setErr(null);
            setEdit(null);
          }}
        >
          <X aria-hidden /> Voltar
        </BigButton>
      </div>
      {old ? (
        <DeleteButton
          what={`o ${r.name} de ${atText(old, today)}`}
          className={slim}
          onDelete={async () => {
            await remove({
              medicationId: r.id,
              scheduledFor: old,
              prev: "taken",
              pills: Number(r.pills) || 1,
            });
            onSay({ ok: true, t: "Apagado." });
            setEdit(null);
          }}
        />
      ) : null}
    </div>
  );
}
