import { useState } from "react";
import { CalendarDays, Check, ChevronDown, ChevronUp, ListFilter, X } from "lucide-react";
import { BigButton, ErrorBox, Field } from "@/components/big-ui";
import { useFirst } from "@/components/compact";
import { DeleteButton } from "@/components/delete-button";
import { EasyDate } from "@/components/easy-date";
import { EasyTime } from "@/components/easy-time";
import { fmtMoney } from "@/lib/appointments";
import { quickFuture, quickPast } from "@/lib/easy-date";
import { paidFrom } from "@/lib/paid";
import { useHold } from "@/lib/use-hold";
import {
  COLS,
  NO_LINE,
  lineError,
  lineOf,
  linesTotal,
  type Cell,
  type CellKind,
  type Line,
  type MatrixRow,
  type Mode,
  type Shared,
} from "@/lib/vaccine-matrix";
import { brDay, brHour, type Cal, type Group, type Option } from "@/lib/vaccines";

const LOOK: Record<CellKind, string> = {
  tomou: "border-success bg-success-soft text-xl",
  marcada: "mod-tint mod-edge text-[min(0.72rem,2.8vw)] letrao:text-base",
  agora: "border-yellow-600 bg-yellow-100 text-[min(0.72rem,2.8vw)] letrao:text-base",
  sem: "border-dashed border-foreground/50 bg-card text-lg",
  proxima:
    "border-input bg-card text-[min(0.72rem,2.8vw)] letrao:text-base font-normal text-muted-foreground",
};
const SAY: Record<CellKind, string> = {
  tomou: "tomou",
  marcada: "marcada",
  agora: "sugerida agora",
  sem: "sem anotação",
  proxima: "ainda vai chegar",
};

/** Quadradinho: tocar escolhe (ou abre, se já tomou); segurar 2 segundos abre o detalhe. */
export function HoldCell({
  label,
  text,
  kind,
  on,
  dose,
  wide = false,
  onTap,
  onHold,
}: {
  label: string;
  text: string;
  kind: CellKind;
  on: boolean;
  /** "1ª": aparece dentro do botão com letra grande, quando a tabela vira lista. */
  dose?: string | undefined;
  wide?: boolean;
  onTap: () => void;
  onHold: () => void;
}) {
  const hold = useHold(onHold);
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={`${label}: ${SAY[kind]}${kind === "marcada" ? ` para ${text}` : ""}`}
      className={`relative flex min-h-12 select-none items-center justify-center overflow-hidden rounded-[0.6rem] border-2 px-0 font-bold leading-none [-webkit-touch-callout:none] letrao:min-w-24 letrao:gap-1 letrao:px-2 ${wide ? "min-w-20 !px-3 !text-base" : ""} ${on ? "mod-solid mod-edge" : LOOK[kind]}`}
      {...hold.bind}
      onClick={() => {
        if (!hold.held()) onTap();
      }}
    >
      {/* Enche enquanto segura: mostra que é para continuar segurando. */}
      <span
        aria-hidden
        className={`absolute inset-y-0 left-0 bg-foreground/20 ease-linear ${hold.holding ? "w-full transition-[width] delay-200 duration-[1800ms]" : "w-0"}`}
      />
      {dose ? <span className="relative hidden text-base letrao:inline">{dose}:</span> : null}
      <span className="relative">{on ? <Check className="size-5" aria-hidden /> : text}</span>
    </button>
  );
}

/** Filtro por idade, como as páginas da caderneta. Pode marcar várias; tocar de novo desmarca. */
const CALS: { cal: Cal; name: string; sub: string }[] = [
  { cal: "sus", name: "Pública", sub: "Posto (SUS)" },
  { cal: "privada", name: "Privada", sub: "Clínica (SBIm)" },
];
/** Qual caderneta aparece. O que já foi anotado vale nas duas. */
export function CalPicker({ cal, onChange }: { cal: Cal; onChange: (c: Cal) => void }) {
  return (
    <div role="group" aria-label="Qual caderneta" className="grid grid-cols-2 gap-2">
      {CALS.map((c) => (
        <button
          key={c.cal}
          type="button"
          aria-pressed={cal === c.cal}
          className={`press min-h-14 rounded-2xl border-2 px-2 py-1 leading-tight ${cal === c.cal ? "mod-solid mod-edge" : "bg-card"}`}
          onClick={() => onChange(c.cal)}
        >
          <span className="block text-lg font-bold leading-tight">{c.name}</span>
          <span className="block text-base leading-tight">{c.sub}</span>
        </button>
      ))}
    </div>
  );
}

export function AgeFilter({
  groups,
  picked,
  onChange,
}: {
  groups: Group[];
  picked: number[];
  onChange: (ages: number[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const names = groups.filter((g) => picked.includes(g.at)).map((g) => g.title);
  return (
    <section
      aria-label="Filtrar por idade"
      className={`rounded-2xl border-2 bg-card ${picked.length ? "mod-edge" : ""}`}
    >
      <button
        type="button"
        aria-expanded={open}
        className="press flex min-h-14 w-full items-center gap-3 px-3 text-left"
        onClick={() => setOpen(!open)}
      >
        <ListFilter className="mod-text size-6 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block text-lg font-bold leading-tight">Filtrar por idade</span>
          <span className="block text-base">{names.join(", ") || "Todas as idades"}</span>
        </span>
        {open ? (
          <ChevronUp className="size-6 shrink-0" aria-hidden />
        ) : (
          <ChevronDown className="size-6 shrink-0" aria-hidden />
        )}
      </button>
      {open ? (
        <div role="group" aria-label="Idades" className="flex flex-wrap gap-2 border-t-2 p-3">
          <button
            type="button"
            aria-pressed={!picked.length}
            className={ageChip(!picked.length)}
            onClick={() => onChange([])}
          >
            Todas
          </button>
          {groups.map((g) => {
            const on = picked.includes(g.at);
            const done = g.items.every((i) => i.state === "tomou");
            return (
              <button
                key={g.at}
                type="button"
                aria-pressed={on}
                aria-label={`${g.title}${done ? ", completa" : ""}`}
                className={ageChip(on)}
                onClick={() => onChange(on ? picked.filter((x) => x !== g.at) : [...picked, g.at])}
              >
                {g.title}
                {done ? <Check className="size-5 shrink-0" aria-hidden /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
const ageChip = (on: boolean) =>
  `press flex min-h-12 items-center gap-1 rounded-full border-2 px-3 text-base font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;

/** Uma linha por vacina, uma coluna por dose. Com letra grande, as doses vão para baixo do nome. */
export function VaccineGrid({
  cols,
  rows,
  picked,
  onFlip,
  onOpen,
}: {
  cols: number[];
  rows: MatrixRow[];
  picked: string[];
  onFlip: (c: Cell) => void;
  onOpen: (c: Cell) => void;
}) {
  const [info, setInfo] = useState<string | null>(null);
  const grid =
    "grid grid-cols-[minmax(0,1fr)_repeat(var(--doses),min(2.75rem,11.5vw))] items-center gap-1 letrao:flex letrao:flex-wrap";
  const style = { "--doses": cols.length } as React.CSSProperties;
  return (
    <section aria-label="Caderneta" className="rounded-2xl border-2 bg-card p-2">
      <div aria-hidden style={style} className={`${grid} pb-1 text-sm font-bold letrao:!hidden`}>
        <span />
        {cols.map((c) => (
          <span key={c} className="text-center leading-tight">
            {COLS[c]}
          </span>
        ))}
      </div>
      <ul className="space-y-1">
        {rows.map((r) => {
          const first = r.cells.find(Boolean)?.item;
          const open = info === r.name;
          return (
            <li key={r.name} className={open ? "mod-tint rounded-xl p-1" : ""}>
              <div style={style} className={grid}>
                <button
                  type="button"
                  aria-expanded={open}
                  aria-label={`${r.name}: para que serve`}
                  className="press min-h-12 min-w-0 pr-1 text-left text-[min(1rem,3.4vw)] font-bold leading-tight [overflow-wrap:anywhere] letrao:text-lg letrao:w-full"
                  onClick={() => setInfo(open ? null : r.name)}
                >
                  {r.short}
                </button>
                {cols.map((c) => {
                  const cell = r.cells[c];
                  if (!cell) return <span key={c} className="letrao:hidden" />;
                  const taken = cell.kind === "tomou";
                  return (
                    <HoldCell
                      key={c}
                      dose={COLS[c]}
                      label={`${r.name}, ${cell.item.dose}`}
                      text={cell.text}
                      kind={cell.kind}
                      on={picked.includes(cell.item.code)}
                      onTap={() => (taken ? onOpen(cell) : onFlip(cell))}
                      onHold={() => onOpen(cell)}
                    />
                  );
                })}
              </div>
              {open ? (
                <div className="space-y-1 px-1 pb-2 text-base leading-snug">
                  <p>Protege contra: {first?.against}.</p>
                  {r.cells.flatMap((c) =>
                    c
                      ? [
                          <button
                            key={c.item.code}
                            type="button"
                            className="press flex min-h-12 w-full items-center justify-between gap-2 text-left font-bold underline"
                            onClick={() => onOpen(c)}
                          >
                            <span>{c.item.dose}</span>
                            <span className="text-right font-normal">
                              {c.kind === "tomou"
                                ? c.item.row?.taken_on
                                  ? `Tomou em ${brDay(c.item.row.taken_on)}`
                                  : "Tomou"
                                : c.kind === "marcada"
                                  ? `Marcada para ${c.text}`
                                  : c.kind === "proxima"
                                    ? `Aos ${c.text.replace(" a", " anos").replace(" m", " meses")}`
                                    : c.kind === "agora"
                                      ? "Da idade"
                                      : "Sem anotação"}
                            </span>
                          </button>,
                        ]
                      : [],
                  )}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const input = "min-h-12 w-full rounded-xl border-2 border-input bg-card px-3 text-lg";

/** Já tomou ou vai tomar: dia e local iguais para todas, e cada vacina com o seu, se for diferente. */
export function RegisterForm({
  picks,
  mode: startMode,
  today,
  birth,
  onSave,
  onClose,
  onNo,
  onDelete,
}: {
  picks: Option[];
  mode: Mode;
  today: string;
  birth: string | null;
  /** Devolve o erro, se não salvou. */
  onSave: (list: { o: Option; l: Line }[], mode: Mode, time: string) => Promise<string | null>;
  onClose: () => void;
  /** Detalhe de uma só: "Não tomou" (tocar de novo desmarca). */
  onNo?: (() => Promise<unknown>) | undefined;
  /** Detalhe de uma já anotada. */
  onDelete?: (() => Promise<unknown>) | undefined;
}) {
  const one = picks.length === 1 ? picks[0] : undefined;
  const row = one?.row;
  const [mode, setMode] = useState<Mode>(startMode);
  const [all, setAll] = useState<Shared>({
    day: (row?.status === "marcada" ? row.due_on : row?.taken_on) ?? "",
    time: row?.due_time ?? "",
    place: row?.place ?? "",
  });
  const [lines, setLines] = useState<Record<string, Line>>(
    one && row ? { [one.key]: { ...NO_LINE, price: paidFrom(row).vals[""] ?? "" } } : {},
  );
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [first, more] = useFirst(picks, 8, 40);
  const vai = mode === "vai";
  const put = (k: string, x: Partial<Line>) =>
    setLines((s) => ({ ...s, [k]: { ...NO_LINE, ...s[k], ...x } }));
  const quick = vai ? quickFuture(today) : quickPast(today);
  const total = linesTotal(Object.values(lines));

  const submit = async () => {
    const list = picks.map((o) => ({ o, l: lineOf(lines[o.key], all) }));
    for (const { o, l } of list) {
      const e = lineError(o, l, mode, today, birth);
      if (e) {
        setErr(e);
        if (!one) setOpen(o.key);
        return;
      }
    }
    setErr(null);
    setBusy(true);
    const e = await onSave(list, mode, all.time);
    // Salvou: a tela já trocou.
    if (e) {
      setErr(e);
      setBusy(false);
    }
  };

  const price = (o: Option) => (
    <label className="block space-y-1 text-base font-bold">
      <span className="block">Valor pago (se quiser)</span>
      <span className="flex items-center rounded-xl border-2 border-input bg-card focus-within:ring-2 focus-within:ring-ring">
        <span className="pl-3 text-lg" aria-hidden>
          R$
        </span>
        <input
          aria-label={`Valor pago: ${o.name}`}
          inputMode="decimal"
          autoComplete="off"
          maxLength={12}
          placeholder="0,00"
          value={lines[o.key]?.price ?? ""}
          onChange={(e) => put(o.key, { price: e.target.value })}
          className="min-h-12 w-full min-w-0 flex-1 bg-transparent px-2 text-lg font-bold outline-none placeholder:font-normal"
        />
      </span>
    </label>
  );
  const modeBtn = (m: Mode, label: string, Icon: typeof Check) => (
    <button
      type="button"
      aria-pressed={mode === m}
      className={`press flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 px-2 text-lg font-bold ${mode === m ? "mod-solid mod-edge" : "bg-card"}`}
      onClick={() => {
        if (mode === m) return;
        setMode(m);
        setErr(null);
        // Dia que já passou não serve para "vai tomar", e vice-versa.
        if (all.day && (m === "vai" ? all.day < today : all.day > today))
          setAll({ ...all, day: "" });
      }}
    >
      <Icon className="size-6 shrink-0" aria-hidden /> {label}
    </button>
  );

  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <h2 className="text-xl font-bold leading-tight">
        {one ? (
          <>
            {one.name}
            {one.dose ? <span className="font-normal"> · {one.dose}</span> : null}
          </>
        ) : (
          `${picks.length} vacinas`
        )}
      </h2>
      <div role="group" aria-label="Já tomou ou vai tomar" className="grid grid-cols-2 gap-2">
        {modeBtn("tomou", "Já tomou", Check)}
        {modeBtn("vai", "Vai tomar", CalendarDays)}
      </div>

      <div className="space-y-3 rounded-2xl border-2 mod-edge bg-card p-3">
        {one ? null : <p className="text-lg font-bold">Igual para todas</p>}
        <EasyDate
          key={mode}
          id="vm-dia"
          label={vai ? "Que dia vai tomar?" : "Que dia tomou? (se souber)"}
          compact
          side={vai ? "future" : "past"}
          quick={quick}
          birth={vai ? null : birth}
          value={all.day}
          onChange={(day) => setAll((a) => ({ ...a, day }))}
        />
        {vai ? (
          <EasyTime
            label="Horário (se quiser)"
            value={all.time}
            onChange={(time) => setAll((a) => ({ ...a, time }))}
          />
        ) : null}
        <Field
          id="vm-lugar"
          label="Local (se quiser)"
          placeholder="Posto ou clínica"
          value={all.place}
          maxLength={80}
          onChange={(e) => setAll((a) => ({ ...a, place: e.target.value }))}
        />
        {one && !vai ? price(one) : null}
      </div>

      {one ? null : (
        <section aria-label="Uma a uma" className="space-y-2">
          <p className="text-lg font-bold">
            Uma a uma <span className="text-base font-normal">(só se for diferente)</span>
          </p>
          <ul className="space-y-2">
            {first.map((o) => {
              const l = lineOf(lines[o.key], all);
              const isOpen = open === o.key;
              const own = lines[o.key] ?? NO_LINE;
              return (
                <li key={o.key} className="rounded-2xl border-2 bg-card">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    className="press flex min-h-14 w-full items-center gap-2 px-3 py-1 text-left"
                    onClick={() => setOpen(isOpen ? null : o.key)}
                  >
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="block text-lg font-bold leading-tight">
                        {o.name}
                        {o.dose ? <span className="font-normal"> · {o.dose}</span> : null}
                      </span>
                      <span className="block text-base">
                        {[
                          l.day ? brDay(l.day) : vai ? "Falta o dia" : "Sem dia",
                          vai ? brHour(all.time) : "",
                          l.place,
                          !vai && l.price.trim() ? `R$ ${l.price.trim()}` : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                    {isOpen ? (
                      <ChevronUp className="size-6 shrink-0" aria-hidden />
                    ) : (
                      <ChevronDown className="size-6 shrink-0" aria-hidden />
                    )}
                  </button>
                  {isOpen ? (
                    <div className="space-y-3 border-t-2 p-3">
                      {vai ? null : price(o)}
                      <EasyDate
                        key={mode}
                        id={`vm-dia-${o.key}`}
                        label="Dia desta"
                        compact
                        side={vai ? "future" : "past"}
                        value={own.day}
                        onChange={(day) => put(o.key, { day })}
                      />
                      <label className="block space-y-1 text-lg font-bold">
                        <span className="block">Local desta</span>
                        <input
                          className={input}
                          placeholder={all.place || "Posto ou clínica"}
                          value={own.place}
                          maxLength={80}
                          onChange={(e) => put(o.key, { place: e.target.value })}
                        />
                      </label>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {more}
          {!vai && total ? (
            <p className="flex justify-between text-lg font-bold">
              <span>Total pago</span> <span>{fmtMoney(total)}</span>
            </p>
          ) : null}
        </section>
      )}

      {err ? <ErrorBox>{err}</ErrorBox> : null}
      <BigButton type="submit" loading={busy}>
        <Check aria-hidden /> {one ? "Salvar" : `Salvar as ${picks.length}`}
      </BigButton>
      {onNo ? (
        <BigButton
          type="button"
          variant="outline"
          aria-pressed={row?.status === "nao"}
          disabled={busy}
          onClick={() => void onNo()}
        >
          <X aria-hidden /> {row?.status === "nao" ? "Desmarcar “Não tomou”" : "Não tomou"}
        </BigButton>
      ) : null}
      {onDelete && one ? (
        <DeleteButton
          label={row?.status === "marcada" ? "Desmarcar o dia" : "Apagar"}
          what={`o registro de ${one.name}`}
          onDelete={onDelete}
        />
      ) : null}
      <BigButton type="button" variant="outline" disabled={busy} onClick={onClose}>
        Voltar
      </BigButton>
    </form>
  );
}

/** Barra presa embaixo com as escolhidas. */
export function PickedBar({
  n,
  onMode,
  onClear,
}: {
  n: number;
  onMode: (m: Mode) => void;
  onClear: () => void;
}) {
  return (
    <div className="fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 px-3">
      <div
        role="region"
        aria-label="Vacinas escolhidas"
        className="mx-auto max-w-xl rounded-2xl border-2 mod-edge bg-card p-2"
      >
        <div className="flex items-center justify-between pl-1">
          <p role="status" className="text-base font-bold">
            {n} {n === 1 ? "escolhida" : "escolhidas"}
          </p>
          <button
            type="button"
            className="press flex min-h-12 items-center gap-1 px-2 text-base font-bold underline"
            onClick={onClear}
          >
            <X className="size-5" aria-hidden /> Limpar
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <BigButton
            variant="secondary"
            className="min-h-12 gap-2 px-2 py-1"
            onClick={() => onMode("tomou")}
          >
            <Check aria-hidden /> Já tomou
          </BigButton>
          <BigButton
            variant="outline"
            className="min-h-12 gap-2 px-2 py-1"
            onClick={() => onMode("vai")}
          >
            <CalendarDays aria-hidden /> Vai tomar
          </BigButton>
        </div>
      </div>
    </div>
  );
}
