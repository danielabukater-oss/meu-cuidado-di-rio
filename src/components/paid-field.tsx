import type { Paid } from "@/lib/paid";

/** Pagou? Não / Sim. No Sim, quanto (um campo por item). */
export function PaidField({
  id,
  value,
  onChange,
  items = [{ key: "", name: "" }],
}: {
  id: string;
  value: Paid;
  onChange: (p: Paid) => void;
  items?: { key: string; name: string }[];
}) {
  const many = items.length > 1;
  return (
    <div className="space-y-2">
      <fieldset>
        <legend className="mb-2 text-lg font-bold">Pagou?</legend>
        <div className="grid grid-cols-2 gap-2">
          {([false, true] as const).map((x) => (
            <button
              key={String(x)}
              type="button"
              aria-pressed={value.paid === x}
              onClick={() => onChange({ ...value, paid: value.paid === x ? null : x })}
              className={`press min-h-14 rounded-xl border-2 px-2 text-lg font-bold leading-tight ${value.paid === x ? "mod-solid mod-edge" : "bg-card"}`}
            >
              {x ? "Sim" : "Não"}
            </button>
          ))}
        </div>
      </fieldset>
      {value.paid
        ? items.map((it) => (
            <label key={it.key} className="block space-y-1 text-lg font-bold">
              <span className="block">{many ? it.name : "Quanto pagou?"}</span>
              <span className="flex items-center rounded-xl border-2 border-input bg-card focus-within:ring-2 focus-within:ring-ring">
                <span className="pl-4 text-2xl" aria-hidden>
                  R$
                </span>
                <input
                  id={`${id}-${it.key}`}
                  aria-label={many ? `Quanto pagou: ${it.name}` : "Quanto pagou?"}
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={12}
                  placeholder="0,00"
                  value={value.vals[it.key] ?? ""}
                  onChange={(e) =>
                    onChange({ ...value, vals: { ...value.vals, [it.key]: e.target.value } })
                  }
                  className="min-h-16 w-full min-w-0 flex-1 bg-transparent px-3 text-2xl font-bold outline-none placeholder:font-normal placeholder:text-muted-foreground"
                />
              </span>
            </label>
          ))
        : null}
    </div>
  );
}
