import { useState } from "react";
import { Wallet } from "lucide-react";
import { More, useFirst } from "@/components/compact";
import { EasyDate } from "@/components/easy-date";
import { fmtMoney } from "@/lib/appointments";
import { dayKey } from "@/lib/med-schedule";
import { rangeDays, spendSummary, type Spend, type SpendRange } from "@/lib/spend";

const RANGES: { k: SpendRange; label: string; say: string }[] = [
  { k: "mes", label: "Este mês", say: "neste mês" },
  { k: "ano", label: "Este ano", say: "neste ano" },
  { k: "tudo", label: "Tudo", say: "ao todo" },
  { k: "datas", label: "Outras datas", say: "nas datas escolhidas" },
];
const monthName = (ym: string) =>
  ym
    ? new Date(`${ym}-15T12:00`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" })
    : "Sem data";

/** Quanto gastou no período: fechado mostra a soma; aberto, por mês e por médico ou vacina. */
export function SpendCard({
  items,
  by,
  period,
}: {
  items: Spend[];
  by: string;
  /** Quando a tela já tem o filtro de período: soma o que veio, sem escolher de novo. */
  period?: string;
}) {
  const today = dayKey(new Date());
  const [range, setRange] = useState<SpendRange>("ano");
  const [dates, setDates] = useState(rangeDays("ano", today));
  const { from, to } =
    range === "datas" ? dates : rangeDays(period === undefined ? range : "tudo", today);
  const s = spendSummary(items, from, to);
  const say = period ?? RANGES.find((r) => r.k === range)?.say ?? "";
  return (
    <More
      title="Quanto gastou"
      sub={
        items.length
          ? `${fmtMoney(s.total)} ${say}`
          : (period ?? "")
            ? `Nada pago ${period}`
            : "Nenhum valor anotado ainda"
      }
      icon={<Wallet className="mod-text size-7 shrink-0" aria-hidden />}
    >
      {items.length ? (
        <>
          {period === undefined ? (
            <div role="group" aria-label="Período do gasto" className="grid grid-cols-2 gap-2">
              {RANGES.map((r) => (
                <button
                  key={r.k}
                  type="button"
                  aria-pressed={range === r.k}
                  className={`press min-h-12 rounded-xl border-2 px-2 text-base font-bold ${range === r.k ? "mod-solid mod-edge" : "bg-card"}`}
                  onClick={() => {
                    if (r.k === "datas" && range !== "tudo") setDates({ from, to });
                    setRange(r.k);
                  }}
                >
                  {r.label}
                </button>
              ))}
            </div>
          ) : null}
          {range === "datas" ? (
            <div className="grid gap-2">
              <EasyDate
                id="gasto-de"
                label="De"
                compact
                side="past"
                value={dates.from}
                onChange={(d) => d && setDates({ from: d, to: d > dates.to ? d : dates.to })}
              />
              <EasyDate
                id="gasto-ate"
                label="Até"
                compact
                side="past"
                value={dates.to}
                onChange={(d) => d && setDates({ from: d < dates.from ? d : dates.from, to: d })}
              />
            </div>
          ) : null}
          <p className="mod-tint rounded-2xl border-2 mod-edge p-3 text-3xl font-bold">
            {fmtMoney(s.total)}
            <span className="block text-base font-normal">
              {s.n === 1 ? "1 pagamento" : `${s.n} pagamentos`} {say}
            </span>
          </p>
          {s.n > 1 ? (
            <>
              <Lines title={by} rows={s.byName} />
              {s.byMonth.length > 1 ? (
                <Lines
                  title="Por mês"
                  rows={s.byMonth.map((m) => ({ ...m, label: monthName(m.label) }))}
                />
              ) : null}
            </>
          ) : null}
        </>
      ) : (
        <p className="text-lg">Ao registrar, diga quanto pagou. A soma aparece aqui.</p>
      )}
    </More>
  );
}

function Lines({ title, rows }: { title: string; rows: { label: string; value: number }[] }) {
  const [list, more] = useFirst(rows, 5);
  const top = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section aria-label={title}>
      <h3 className="text-lg font-bold">{title}</h3>
      <ul className="divide-y-2">
        {list.map((r) => (
          <li key={r.label} className="py-2 text-lg">
            <span className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 break-words first-letter:uppercase">{r.label}</span>
              <b className="shrink-0">{fmtMoney(r.value)}</b>
            </span>
            <span aria-hidden className="mt-1 block h-3 overflow-hidden rounded-full bg-muted">
              <span
                className="mod-solid block h-full rounded-full"
                style={{ width: `${Math.max(2, (100 * r.value) / top)}%` }}
              />
            </span>
          </li>
        ))}
      </ul>
      {more}
    </section>
  );
}
