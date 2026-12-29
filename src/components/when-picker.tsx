import { Clock } from "lucide-react";
import { addDays, dayKey } from "@/lib/med-schedule";
import { AGO, DAY_PARTS, hhmm, whenText, type When } from "@/lib/symptom-when";

const smallChip = (on: boolean) =>
  `press flex min-h-14 items-center justify-center gap-1 rounded-xl border-2 px-2 text-lg font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;
const inputCls = "min-h-14 w-full rounded-xl border-2 border-input bg-card px-3 text-lg";

/** Quando foi: atalhos (agora, há 30 min…) ou dia e hora certa. */
export function WhenPicker({
  when,
  onChange,
  at,
}: {
  when: When;
  onChange: (w: When) => void;
  at: Date;
}) {
  const now = new Date();
  const today = dayKey(now);
  const dayMode = when.mode === "day" ? when : null;
  const custom = dayMode && dayMode.day !== "hoje" && dayMode.day !== "ontem";
  const setDay = (day: string) => onChange({ mode: "day", day, time: dayMode?.time ?? hhmm(now) });
  // Tocar de novo no que está marcado desmarca: volta para "Agora".
  const none = () => onChange({ mode: "ago", min: 0 });
  return (
    <section className="space-y-3">
      <div role="group" aria-label="Há quanto tempo" className="grid grid-cols-3 gap-2">
        {AGO.map((w) => {
          const on = when.mode === "ago" && when.min === w.min;
          return (
            <button
              key={w.min}
              type="button"
              aria-pressed={on}
              className={`${smallChip(on)} !min-h-12 !px-1 !text-base`}
              onClick={() => onChange({ mode: "ago", min: on ? 0 : w.min })}
            >
              {w.label}
            </button>
          );
        })}
      </div>
      <div role="group" aria-label="Dia" className="grid grid-cols-3 gap-2">
        <button
          type="button"
          aria-pressed={dayMode?.day === "hoje"}
          className={`${smallChip(dayMode?.day === "hoje")} !text-base`}
          onClick={() => (dayMode?.day === "hoje" ? none() : setDay("hoje"))}
        >
          Hoje
        </button>
        <button
          type="button"
          aria-pressed={dayMode?.day === "ontem"}
          className={`${smallChip(dayMode?.day === "ontem")} !text-base`}
          onClick={() => (dayMode?.day === "ontem" ? none() : setDay("ontem"))}
        >
          Ontem
        </button>
        <button
          type="button"
          aria-pressed={!!custom}
          className={`${smallChip(!!custom)} !px-1 !text-base`}
          onClick={() => (custom ? none() : setDay(addDays(today, -2)))}
        >
          Outro dia
        </button>
      </div>
      {dayMode ? (
        <div role="group" aria-label="Parte do dia" className="grid grid-cols-3 gap-2">
          {DAY_PARTS.map((x) => (
            <button
              key={x.time}
              type="button"
              aria-pressed={dayMode.time === x.time}
              className={`${smallChip(dayMode.time === x.time)} !px-1 !text-base`}
              onClick={() =>
                onChange({ ...dayMode, time: dayMode.time === x.time ? hhmm(now) : x.time })
              }
            >
              {x.label}
            </button>
          ))}
        </div>
      ) : null}
      {dayMode ? (
        <div className="grid grid-cols-2 gap-2">
          {custom ? (
            <label className="text-lg font-bold">
              Dia
              <input
                type="date"
                className={inputCls}
                value={dayMode.day}
                max={today}
                onChange={(e) => e.target.value && setDay(e.target.value)}
              />
            </label>
          ) : null}
          <label className={`text-lg font-bold ${custom ? "" : "col-span-2"}`}>
            Hora certa
            <input
              type="time"
              className={inputCls}
              value={dayMode.time}
              onChange={(e) => e.target.value && onChange({ ...dayMode, time: e.target.value })}
            />
          </label>
        </div>
      ) : null}
      <p className="flex items-center gap-2 text-xl font-bold">
        <Clock className="size-6" aria-hidden /> Vai ficar: {whenText(at)}
      </p>
    </section>
  );
}
