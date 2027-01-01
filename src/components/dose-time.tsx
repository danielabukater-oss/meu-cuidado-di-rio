import { brDate, shortTime, takenAt, type DoseEntry } from "@/lib/med-doses";

/** A hora em destaque: a em que tomou ou, se não tomou, a prevista. */
export function DoseTime({ d }: { d: DoseEntry }) {
  const t = takenAt(d);
  return (
    <>
      {shortTime(t.time ?? d.time)}
      {t.day ? (
        <span className="block text-base font-normal">{brDate(t.day).slice(0, 5)}</span>
      ) : null}
    </>
  );
}
