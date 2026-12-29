import { useState } from "react";
import { Moon, Sun, Sunrise } from "lucide-react";
import { PERIOD_HOURS, periodOf, type DayPeriod } from "@/lib/easy-time";

/**
 * Horário fácil: no lugar do relógio do celular (difícil para idosos), botões grandes.
 * 1) Manhã, Tarde ou Noite → 2) a hora → 3) os minutos (:00, :15, :30, :45).
 * `value` e `onChange` usam "HH:MM" (vazio = ainda não escolhido).
 */
export function EasyTime({
  value,
  onChange,
  label = "Horário",
}: {
  value: string;
  onChange: (v: string) => void;
  label?: string;
}) {
  const [h0, m0] = value ? value.split(":").map(Number) : [undefined, undefined];
  const [period, setPeriod] = useState<DayPeriod>(h0 != null ? periodOf(h0) : "manha");
  const hour = h0;
  const minute = m0 ?? 0;
  const pad = (n: number) => String(n).padStart(2, "0");
  const set = (h: number, m: number) => onChange(`${pad(h)}:${pad(m)}`);
  const chip = (on: boolean) =>
    `press min-h-12 rounded-xl border-2 text-xl font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;
  const P: { k: DayPeriod; t: string; i: typeof Sun }[] = [
    { k: "manha", t: "Manhã", i: Sunrise },
    { k: "tarde", t: "Tarde", i: Sun },
    { k: "noite", t: "Noite", i: Moon },
  ];

  return (
    <fieldset className="space-y-2">
      <legend className="flex w-full items-baseline justify-between text-lg font-bold">
        {label}
        <span className={hour != null ? "text-2xl" : "text-base font-normal"} aria-live="polite">
          {hour != null ? `${hour}h${minute ? pad(minute) : ""}` : "toque para escolher"}
        </span>
      </legend>
      <div className="grid grid-cols-3 gap-2">
        {P.map(({ k, t, i: Icon }) => (
          <button
            type="button"
            key={k}
            aria-pressed={period === k}
            className={`${chip(period === k)} flex items-center justify-center gap-1 px-0.5 !text-base`}
            onClick={() => setPeriod(k)}
          >
            <Icon className="size-5 shrink-0 letrao:hidden" aria-hidden /> {t}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-4 gap-2" role="group" aria-label="Hora">
        {PERIOD_HOURS[period].map((h) => (
          <button
            type="button"
            key={h}
            aria-pressed={hour === h}
            aria-label={`${h} horas`}
            className={chip(hour === h)}
            onClick={() => (hour === h ? onChange("") : set(h, minute))}
          >
            {h}h
          </button>
        ))}
      </div>
      {/* Os minutos só aparecem depois da hora. */}
      <div
        className={hour == null ? "hidden" : "grid grid-cols-4 gap-2"}
        role="group"
        aria-label="Minutos"
      >
        {[0, 15, 30, 45].map((m) => (
          <button
            type="button"
            key={m}
            aria-pressed={hour != null && minute === m}
            aria-label={`${m} minutos`}
            disabled={hour == null}
            className={`${chip(hour != null && minute === m)} disabled:opacity-50`}
            onClick={() => hour != null && set(hour, minute === m ? 0 : m)}
          >
            :{pad(m)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
