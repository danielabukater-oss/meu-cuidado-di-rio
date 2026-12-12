import { useMemo, useState } from "react";
import { Check, Copy, Square, SquareCheck, Trash2, X } from "lucide-react";
import { BigButton, ErrorBox, Success } from "@/components/big-ui";
import { DataState } from "@/components/data-state";
import { PeriodFold } from "@/components/report-filters";
import { useList, useSave } from "@/lib/db";
import { logEvent } from "@/lib/logger";
import { addDays, dayKey } from "@/lib/med-schedule";
import {
  REC_KINDS,
  describe,
  duplicateIds,
  inPeriodRec,
  periodFilters,
  recOf,
  whenOf,
  type Rec,
  type RecKind,
} from "@/lib/my-records";

const SHOW = 150;
const chip = (on: boolean) =>
  `press flex min-h-14 items-center justify-center rounded-xl border-2 px-2 text-center text-base font-bold leading-tight ${on ? "mod-solid mod-edge" : "bg-card"}`;
const br = (w: string) => `${w.slice(8, 10)}/${w.slice(5, 7)} ${w.slice(11, 16).replace(":", "h")}`;

/**
 * Perfil → Meus registros: escolher o tipo e o período, marcar (todos, só os repetidos ou
 * um por um) e apagar de uma vez, com confirmação.
 */
export function MyRecords() {
  const today = dayKey(new Date());
  const [kind, setKind] = useState<RecKind>("sintomas");
  const [from, setFrom] = useState(addDays(today, -29));
  const [to, setTo] = useState(today);
  const [sel, setSel] = useState<string[]>([]);
  const [ask, setAsk] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const cfg = recOf(kind);
  const q = useList<Rec>(cfg.table, {
    order: cfg.col,
    all: true,
    filters: periodFilters(cfg, from, to),
  });
  const meds = useList<{ id: string; name: string }>("medications", { limit: 500 });
  const { removeMany } = useSave(cfg.table);
  const rows = useMemo(() => inPeriodRec(cfg, q.data ?? [], from, to), [cfg, q.data, from, to]);
  const dups = useMemo(() => duplicateIds(kind, rows), [kind, rows]);
  const medName = (id: string) => meds.data?.find((m) => m.id === id)?.name ?? "Remédio";
  const all = sel.length === rows.length && rows.length > 0;

  const reset = () => {
    setSel([]);
    setAsk(false);
  };
  const apagar = async () => {
    const n = sel.length;
    try {
      await removeMany.mutateAsync(sel);
      void logEvent("info", "Ação: registros apagados pelo usuário", {
        extra: { tipo: kind, quantidade: String(n) },
      });
      setMsg({ ok: true, t: `${n} registro(s) apagado(s).` });
      reset();
    } catch {
      setMsg({ ok: false, t: "Não consegui apagar. Confira a internet e tente de novo." });
      setAsk(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-lg">
        Aqui você apaga o que anotou no app: um por um ou muitos de uma vez. Antes de apagar, o app
        pergunta de novo.
      </p>

      <section className="space-y-2 rounded-2xl border-2 bg-card p-3" aria-label="O que apagar">
        <p className="text-lg font-bold">O que você quer apagar?</p>
        <div role="group" aria-label="Tipo de registro" className="grid grid-cols-2 gap-2">
          {REC_KINDS.map((k) => (
            <button
              key={k.k}
              type="button"
              aria-pressed={kind === k.k}
              className={chip(kind === k.k)}
              onClick={() => {
                setKind(k.k);
                reset();
                setMsg(null);
              }}
            >
              {k.label}
            </button>
          ))}
        </div>
        <PeriodFold
          from={from}
          to={to}
          today={today}
          onChange={(f, t) => {
            setFrom(f);
            setTo(t);
            reset();
          }}
        />
      </section>

      {msg ? msg.ok ? <Success>{msg.t}</Success> : <ErrorBox>{msg.t}</ErrorBox> : null}

      <DataState q={q}>
        <div className="space-y-3">
          <p className="text-xl font-bold">
            {rows.length} registro(s) · {sel.length} marcado(s)
          </p>
          {rows.length ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className={chip(all)}
                onClick={() => setSel(all ? [] : rows.map((r) => r.id))}
              >
                {all ? (
                  <>
                    <X className="mr-1 size-5" aria-hidden /> Desmarcar todos
                  </>
                ) : (
                  <>
                    <Check className="mr-1 size-5" aria-hidden /> Marcar todos ({rows.length})
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={!dups.length}
                className={`${chip(false)} disabled:opacity-50`}
                onClick={() => setSel(dups)}
              >
                <Copy className="mr-1 size-5" aria-hidden /> Só os repetidos ({dups.length})
              </button>
            </div>
          ) : (
            <p className="text-lg">Nada anotado neste período.</p>
          )}
          {kind === "doses" && rows.length ? (
            <p className="text-base text-muted-foreground">
              Apagar a resposta não muda o estoque do remédio.
            </p>
          ) : null}

          {sel.length ? (
            ask ? (
              <div className="space-y-2 rounded-2xl border-2 border-destructive p-3" role="alert">
                <p className="text-xl font-bold">
                  Apagar {sel.length} registro(s) de {cfg.label}?
                </p>
                <p className="text-lg">Não dá para desfazer.</p>
                <BigButton
                  variant="danger"
                  loading={removeMany.isPending}
                  onClick={() => void apagar()}
                >
                  <Trash2 aria-hidden /> Sim, apagar {sel.length}
                </BigButton>
                <BigButton variant="outline" onClick={() => setAsk(false)}>
                  Cancelar
                </BigButton>
              </div>
            ) : (
              <BigButton variant="danger" onClick={() => setAsk(true)}>
                <Trash2 aria-hidden /> Apagar {sel.length} marcado(s)
              </BigButton>
            )
          ) : null}

          <ul className="space-y-2" aria-label="Registros">
            {rows.slice(0, SHOW).map((r) => {
              const on = sel.includes(r.id);
              const dup = dups.includes(r.id);
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => setSel(on ? sel.filter((x) => x !== r.id) : [...sel, r.id])}
                    className={`press flex min-h-14 w-full items-center gap-3 rounded-xl border-2 px-3 py-2 text-left ${on ? "border-destructive bg-red-50" : "bg-card"}`}
                  >
                    {on ? (
                      <SquareCheck className="size-7 shrink-0 text-destructive" aria-hidden />
                    ) : (
                      <Square className="size-7 shrink-0" aria-hidden />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block text-lg font-bold">{describe(kind, r, medName)}</span>
                      <span className="block text-base text-muted-foreground">
                        {br(whenOf(cfg, r))}
                        {dup ? " · repetido" : ""}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {rows.length > SHOW ? (
            <p className="text-base text-muted-foreground">
              Mostrando os {SHOW} mais recentes. "Marcar todos" marca os {rows.length}.
            </p>
          ) : null}
        </div>
      </DataState>
    </div>
  );
}
