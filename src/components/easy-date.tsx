import { useState } from "react";
import { CalendarDays } from "lucide-react";
import { dayKey } from "@/lib/med-schedule";
import {
  ageText,
  finishDate,
  fullDate,
  maskDate,
  toBr,
  type DateSide,
  type Quick,
} from "@/lib/easy-date";

/**
 * Data fácil: campo grande com teclado de números (as barras entram sozinhas), atalhos de um
 * toque e o calendário do celular ao lado. Pode escrever só dia e mês: o ano é completado.
 * `value` e `onChange` usam "AAAA-MM-DD" (vazio = sem data).
 */
export function EasyDate({
  id,
  label,
  value,
  onChange,
  side = "any",
  quick,
  birth,
  min,
  max,
  name,
  readOnly,
  compact = false,
  hideLabel = false,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (iso: string) => void;
  side?: DateSide;
  quick?: Quick[];
  /** Nascimento: mostra a idade que a pessoa tinha no dia. */
  birth?: string | null | undefined;
  min?: string | undefined;
  max?: string | undefined;
  /** Para formulário comum (FormData). */
  name?: string;
  readOnly?: boolean;
  /** Dois lado a lado: letra um pouco menor e sem a linha de baixo. */
  compact?: boolean;
  hideLabel?: boolean;
}) {
  const [seen, setSeen] = useState(value);
  const [text, setText] = useState(toBr(value));
  const [err, setErr] = useState(false);
  // Mudou por fora (voz, atalho, outra pessoa): mostra o dia novo.
  if (value !== seen) {
    setSeen(value);
    if ((fullDate(text) ?? "") !== value || !value) setText(toBr(value));
    setErr(false);
  }
  const put = (iso: string) => {
    setText(toBr(iso));
    setErr(false);
    if (iso !== value) onChange(iso);
  };
  const type = (raw: string) => {
    const t = maskDate(raw);
    const iso = fullDate(t);
    if (iso) return put(iso);
    setText(t);
    setErr(t.length === 10);
    if (!t && value) put("");
  };
  /** Saiu do campo: completa o ano; se não existe esse dia, avisa e volta ao que estava. */
  const finish = () => {
    if (readOnly || text === toBr(value)) return;
    if (!text) return setText(toBr(value));
    const iso = finishDate(text, side, dayKey(new Date()));
    if (iso) return put(iso);
    if (value) setText(toBr(value));
    setErr(true);
  };
  const age = birth && value ? ageText(birth, value) : "";
  return (
    <div className="@container space-y-2">
      <label htmlFor={id} className={hideLabel ? "sr-only" : "block text-lg font-bold"}>
        {label}
      </label>
      {quick && !readOnly ? (
        <div role="group" aria-label={`Atalhos: ${label}`} className="flex flex-wrap gap-2">
          {quick.map((q) => (
            <button
              key={q.label}
              type="button"
              aria-pressed={value === q.day}
              onClick={() => put(value === q.day ? "" : q.day)}
              className={`press min-h-12 flex-1 whitespace-nowrap rounded-xl border-2 px-2 text-base font-bold ${value === q.day ? "mod-solid mod-edge" : "bg-card"}`}
            >
              {q.label}
            </button>
          ))}
        </div>
      ) : null}
      <div
        className={`flex items-stretch overflow-hidden rounded-xl border-2 bg-card focus-within:ring-2 focus-within:ring-ring ${err ? "border-destructive" : "border-input"}`}
      >
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="dia/mês/ano"
          readOnly={readOnly}
          aria-invalid={err || undefined}
          aria-describedby={err ? `${id}-err` : undefined}
          value={text}
          onChange={(e) => type(e.target.value)}
          onBlur={finish}
          onKeyDown={(e) => {
            if (e.key === "Enter") finish();
          }}
          className={`w-full min-w-0 flex-1 bg-transparent font-bold tabular-nums outline-none placeholder:font-normal placeholder:text-muted-foreground ${compact ? "min-h-14 px-2 text-[min(1.25rem,9.5cqw)]" : "min-h-16 px-3 text-[min(1.5rem,9.5cqw)]"}`}
        />
        {readOnly ? null : (
          <span
            className={`mod-tint relative flex shrink-0 items-center justify-center border-l-2 border-input ${compact ? "w-[min(3rem,22cqw)]" : "w-[min(4rem,22cqw)]"}`}
          >
            <CalendarDays className={compact ? "size-6" : "size-8"} aria-hidden />
            <input
              type="date"
              tabIndex={-1}
              aria-label="Abrir o calendário"
              className="absolute inset-0 size-full cursor-pointer opacity-0"
              value={value}
              min={min}
              max={max}
              onClick={(e) => {
                try {
                  e.currentTarget.showPicker();
                } catch {
                  // Celular antigo: o próprio toque já abre.
                }
              }}
              onChange={(e) => {
                if (e.target.value) put(e.target.value);
              }}
            />
          </span>
        )}
      </div>
      {name ? <input type="hidden" name={name} value={value} /> : null}
      {err ? (
        <p id={`${id}-err`} role="alert" className="font-semibold text-destructive">
          Esse dia não existe. Escreva assim: 05/03/2024
        </p>
      ) : value && !compact ? (
        <p className="text-lg leading-snug">
          <span className="inline-block first-letter:uppercase">
            {new Date(`${value}T12:00`).toLocaleDateString("pt-BR", {
              weekday: "long",
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </span>
          {age ? <b className="block">Idade: {age}</b> : null}
        </p>
      ) : null}
    </div>
  );
}
