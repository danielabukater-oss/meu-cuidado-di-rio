import { brDate, shortTime, takenAt, type DoseEntry } from "@/lib/med-doses";

/** A hora em destaque: a em que tomou ou, se não tomou, a prevista. */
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
    <>
      {shortTime(t.time ?? d.time)}
      {day ? <span className="block text-base font-normal">{day}</span> : null}
    </>
  );
}
