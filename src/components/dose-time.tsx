import { brDate, shortTime, takenAt, type DoseEntry } from "@/lib/med-doses";

/** A hora em que tomou, em destaque. Não tomou: a hora prevista, mais fraca. */
export function DoseTime({ d, inline = false }: { d: DoseEntry; inline?: boolean }) {
  const t = takenAt(d);
  const day = t.day ? brDate(t.day).slice(0, 5) : null;
  if (inline)
    return t.time ? (
      <span>{`Tomou às ${shortTime(t.time)}${day ? ` de ${day}` : ""}`}</span>
    ) : (
      <span className="font-normal">{shortTime(d.time)}</span>
    );
  return (
    <span className="w-16 shrink-0 leading-tight">
      {t.time ? (
        <>
          <span className="block text-xl font-bold tabular-nums leading-tight">
            {shortTime(t.time)}
          </span>
          {day ? <span className="block text-base">{day}</span> : null}
        </>
      ) : (
        <span className="block text-base tabular-nums text-muted-foreground">
          {shortTime(d.time)}
        </span>
      )}
    </span>
  );
}
