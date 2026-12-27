import { useState } from "react";
import { Check, ChevronDown, ChevronUp, HandHelping, Pencil, Plus, X } from "lucide-react";
import { BigButton, ErrorBox } from "@/components/big-ui";
import { More, useFirst } from "@/components/compact";
import { DeleteButton } from "@/components/delete-button";
import { WhenPicker } from "@/components/when-picker";
import { brTime, dayTitle } from "@/lib/med-doses";
import { nowKey, type DoseLog } from "@/lib/med-schedule";
import { useDoseDelete, useDoseMove, type MedRow } from "@/lib/meds-data";
import { resolveWhen, whenFromDate, type When } from "@/lib/symptom-when";

/** "hoje às 14h35", "ontem às 22h10", "quinta, 24/12 às 08h00" */
const atText = (at: string, today: string) => {
  const day = dayTitle(at.slice(0, 10), today);
  const short = /^(Hoje|Ontem)/.test(day) ? (day.split(",")[0] ?? day) : day;
  return `${short.charAt(0).toLowerCase()}${short.slice(1)} às ${brTime(at.slice(11, 16))}`;
};
const up = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

type Say = (m: { ok: boolean; t: string } | null) => void;
type Take = (r: MedRow, at?: string) => Promise<boolean>;

/** Agenda: remédios "só quando precisar", agrupados. TOMEI anota agora; no nome, muda a hora. */
export function AsNeeded({
  rows,
  logs,
  today,
  isBusy,
  onTake,
  onSay,
}: {
  rows: MedRow[];
  logs: DoseLog[];
  today: string;
  isBusy: (key: string) => boolean;
  onTake: Take;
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
      icon={<HandHelping className="size-7 shrink-0" aria-hidden />}
      title="Só quando precisar"
      sub={`${rows.length === 1 ? rows[0]?.name : `${rows.length} remédios`}${n ? " · tomou hoje" : ""}`}
    >
      <ul className="-my-3 divide-y-2">
        {rows.map((r) => {
          const taken = takenOf(r.id);
          const open = openId === r.id;
          return (
            <li key={r.id} className="space-y-3 py-3">
              <div className="flex items-center gap-2 letrao:flex-col letrao:items-stretch">
                <button
                  type="button"
                  aria-expanded={open}
                  aria-label={`${r.name}: mudar quando tomou`}
                  className="press flex min-h-14 min-w-0 flex-1 items-center gap-1 text-left letrao:flex-none"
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
                  aria-label={`Tomei agora: ${r.name}`}
                  disabled={isBusy(`${r.id}|${nowKey(new Date())}`)}
                  className="press flex min-h-14 shrink-0 items-center justify-center gap-1 rounded-2xl bg-secondary px-3 text-base font-bold text-secondary-foreground disabled:opacity-60"
                  onClick={() => void onTake(r)}
                >
                  <Check className="size-6" aria-hidden /> TOMEI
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

/** Vezes já anotadas (últimos dias), para corrigir ou apagar, e anotar outra com hora certa. */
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
  const [first, more] = useFirst(taken, 3);
  // "novo" = anotar outra vez; data = corrigir aquela anotação; null = só a lista.
  const [edit, setEdit] = useState<string | null>(taken.length ? null : "novo");
  const [when, setWhen] = useState<When>({ mode: "ago", min: 0 });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const at = resolveWhen(when, new Date());

  const start = (key: string) => {
    setErr(null);
    onSay(null);
    setWhen(
      key === "novo" ? { mode: "ago", min: 0 } : whenFromDate(new Date(`${key}:00`), new Date()),
    );
    setEdit(key);
  };
  const save = async () => {
    const key = nowKey(resolveWhen(when, new Date()));
    setErr(null);
    if (key === edit) return setEdit(null);
    if (taken.includes(key)) return setErr("Já está anotado nesse horário. Escolha outro.");
    setBusy(true);
    try {
      if (edit === "novo") {
        if (!(await onTake(r, key))) throw new Error("não salvou");
      } else if (edit) await move(r.id, edit, key);
      onSay({ ok: true, t: `${r.name}: anotado que tomou ${atText(key, today)}.` });
      setEdit(null);
    } catch {
      setErr("Não consegui salvar. Confira a internet e tente de novo.");
    } finally {
      setBusy(false);
    }
  };

  if (edit === null)
    return (
      <div className="space-y-2">
        <p className="text-base font-bold">Toque para mudar a hora</p>
        {first.map((k) => (
          <button
            key={k}
            type="button"
            aria-label={`Mudar: ${atText(k, today)}`}
            className="press flex min-h-14 w-full items-center gap-2 rounded-xl border-2 bg-card px-3 text-left text-lg font-bold"
            onClick={() => start(k)}
          >
            <span className="min-w-0 flex-1">{up(atText(k, today))}</span>
            <Pencil className="size-6 shrink-0" aria-hidden />
          </button>
        ))}
        {more}
        <BigButton variant="outline" className="min-h-14" onClick={() => start("novo")}>
          <Plus aria-hidden /> Anotar outra vez
        </BigButton>
      </div>
    );

  return (
    <div className="space-y-3">
      <p className="text-lg font-bold">
        {edit === "novo" ? "Quando tomou?" : `Mudar: ${atText(edit, today)}`}
      </p>
      <WhenPicker when={when} onChange={setWhen} at={at} />
      {err ? <ErrorBox>{err}</ErrorBox> : null}
      <BigButton variant="secondary" loading={busy} onClick={() => void save()}>
        <Check aria-hidden /> Salvar
      </BigButton>
      {edit !== "novo" ? (
        <DeleteButton
          what={`o ${r.name} de ${atText(edit, today)}`}
          onDelete={async () => {
            await remove({
              medicationId: r.id,
              scheduledFor: edit,
              prev: "taken",
              pills: Number(r.pills) || 1,
            });
            onSay({ ok: true, t: "Apagado." });
            setEdit(null);
          }}
        />
      ) : null}
      {taken.length ? (
        <BigButton variant="outline" disabled={busy} onClick={() => setEdit(null)}>
          <X aria-hidden /> Cancelar
        </BigButton>
      ) : null}
    </div>
  );
}
