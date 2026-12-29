import { useState } from "react";
import { Check, Pencil, X } from "lucide-react";
import { BigButton, ErrorBox } from "@/components/big-ui";
import { DeleteButton } from "@/components/delete-button";
import { brTime, dayTitle, type DoseEntry } from "@/lib/med-doses";
import { nowKey } from "@/lib/med-schedule";
import { useDoseMove, useDoseRemove, useDoseRetime } from "@/lib/meds-data";
import { dayOptions, hourOptions, minuteOptions, partsOf, withPart } from "@/lib/taken-when";

export const slim = "min-h-12 gap-2 px-2 py-1 text-base [&_svg]:size-6";

/** "hoje às 14h35", "ontem às 22h10", "quinta, 24/12 às 08h00" */
export const atText = (at: string, today: string) => {
  const day = dayTitle(at.slice(0, 10), today);
  const short = /^(Hoje|Ontem)/.test(day) ? (day.split(",")[0] ?? day) : day;
  return `${short.charAt(0).toLowerCase()}${short.slice(1)} às ${brTime(at.slice(11, 16))}`;
};

/** Dia, hora e minutos em três listas: sem digitar e sem o relógio do celular. */
export function TimeLists({
  at,
  onChange,
  also,
  edge = "mod-edge",
}: {
  at: string;
  onChange: (at: string) => void;
  /** Dia que também precisa aparecer (o da dose, quando é antigo). */
  also?: string;
  edge?: string;
}) {
  const now = new Date();
  const p = partsOf(at);
  const set = (part: Partial<typeof p>) => onChange(withPart(at, part, new Date()));
  const pick = `min-h-12 min-w-0 rounded-xl border-2 bg-card px-2 text-lg font-bold ${edge}`;
  return (
    <div className="flex flex-wrap gap-2">
      <select
        aria-label="Dia"
        className={`${pick} min-w-32 flex-[2]`}
        value={p.day}
        onChange={(e) => set({ day: e.target.value })}
      >
        {dayOptions(at, now, also).map((d) => (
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
  );
}

/** "Editar a hora" de uma dose já marcada como tomada (Registro e Histórico). */
export function EditTaken({
  d,
  today,
  onTake,
  onSay,
}: {
  d: DoseEntry;
  today: string;
  /** Dose ainda sem resposta: anota que tomou, já com a hora certa. */
  onTake?: () => Promise<boolean>;
  onSay: (m: { ok: boolean; t: string } | null) => void;
}) {
  const move = useDoseMove();
  const retime = useDoseRetime();
  const [at, setAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  const taken = d.state === "taken";
  if (!taken && !onTake) return null;
  // "Só quando precisar" guarda a hora na própria anotação; as outras, na resposta.
  const old = d.asNeeded || !d.answeredAt ? d.scheduledFor : nowKey(new Date(d.answeredAt));

  const save = async (key: string) => {
    if (taken && key === old && (d.asNeeded || d.answeredAt)) return setAt(null);
    setErr(false);
    setBusy(true);
    try {
      if (!taken && !(await onTake?.())) throw new Error("não salvou");
      if (d.asNeeded) await move(d.medId, old, key);
      else await retime(d.medId, d.scheduledFor, new Date(`${key}:00`).toISOString());
      onSay({ ok: true, t: `${d.name}: anotado que tomou ${atText(key, today)}.` });
      setAt(null);
    } catch {
      setErr(true);
    } finally {
      setBusy(false);
    }
  };

  if (at === null)
    return (
      <BigButton
        type="button"
        variant="outline"
        className={slim}
        aria-label={`${taken ? "Editar a hora" : "Tomei em outra hora"}: ${d.name}`}
        onClick={() => {
          onSay(null);
          setErr(false);
          setAt(old);
        }}
      >
        <Pencil aria-hidden /> {taken ? "Editar a hora" : "Tomei em outra hora"}
      </BigButton>
    );
  const onTime = !d.asNeeded && d.scheduledFor !== old && d.scheduledFor <= nowKey(new Date());
  return (
    <div role="group" aria-label={`Que horas tomou: ${d.name}`} className="space-y-2">
      <p className="text-base font-bold">Que horas tomou?</p>
      {onTime ? (
        <button
          type="button"
          disabled={busy}
          className="press min-h-12 w-full rounded-xl border-2 bg-card px-2 text-base font-bold disabled:opacity-60"
          onClick={() => void save(d.scheduledFor)}
        >
          Na hora certa: {brTime(d.time)}
        </button>
      ) : null}
      <TimeLists at={at} onChange={setAt} also={d.date} />
      {err ? (
        <ErrorBox>
          Não consegui salvar. Confira a internet
          {d.asNeeded ? " e se já não há outra anotação nesse horário." : " e tente de novo."}
        </ErrorBox>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        <BigButton
          type="button"
          variant="secondary"
          className={slim}
          loading={busy}
          onClick={() => void save(at)}
        >
          <Check aria-hidden /> Salvar
        </BigButton>
        <BigButton
          type="button"
          variant="outline"
          className={slim}
          disabled={busy}
          onClick={() => setAt(null)}
        >
          <X aria-hidden /> Voltar
        </BigButton>
      </div>
    </div>
  );
}

/** Excluir a dose inteira (respondida ou não): o lançamento que não era para existir. */
export function ExcludeDose({
  d,
  today,
  onSay,
}: {
  d: DoseEntry;
  today: string;
  onSay: (m: { ok: boolean; t: string } | null) => void;
}) {
  const remove = useDoseRemove();
  // "Só quando precisar" não tem dose prevista: lá é "Apagar" a anotação.
  if (d.asNeeded) return null;
  return (
    <DeleteButton
      label="Excluir"
      ask={`Excluir ${d.name} de ${atText(d.scheduledFor, today)}?`}
      note={`Some da lista e do histórico. Os outros dias continuam iguais.${d.state === "taken" ? " Os comprimidos voltam para o estoque." : ""}`}
      className={slim}
      onDelete={async () => {
        await remove({
          medicationId: d.medId,
          scheduledFor: d.scheduledFor,
          prev: d.state,
          pills: d.pills,
        });
        onSay({ ok: true, t: `Excluído: ${d.name} de ${atText(d.scheduledFor, today)}.` });
      }}
    />
  );
}

/** Dose sem resposta: dizer a hora certa ou excluir. */
export function EditPending({
  d,
  today,
  onTake,
  onSay,
}: {
  d: DoseEntry;
  today: string;
  onTake: () => Promise<boolean>;
  onSay: (m: { ok: boolean; t: string } | null) => void;
}) {
  if (d.asNeeded || d.state === "taken" || d.state === "skipped") return null;
  return (
    <div className="space-y-2">
      <EditTaken d={d} today={today} onTake={onTake} onSay={onSay} />
      <ExcludeDose d={d} today={today} onSay={onSay} />
    </div>
  );
}
