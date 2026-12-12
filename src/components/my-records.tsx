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
  `press flex min-h-14 items-center justify-center gap-1 rounded-xl border-2 px-2 text-center text-base font-bold leading-tight ${on ? "mod-solid mod-edge" : "bg-card"}`;
const br = (w: string) => `${w.slice(8, 10)}/${w.slice(5, 7)} ${w.slice(11, 16).replace(":", "h")}`;

type Item = { key: string; kind: RecKind; id: string; when: string; text: string; dup: boolean };

/** Carrega um tipo de registro (sempre chamado; só busca se o tipo estiver escolhido). */
function useKind(k: RecKind, on: boolean, from: string, to: string) {
  const cfg = recOf(k);
  const q = useList<Rec>(
    cfg.table,
    { order: cfg.col, all: true, filters: periodFilters(cfg, from, to) },
    on,
  );
  return { k, q, rows: on ? inPeriodRec(cfg, q.data ?? [], from, to) : [] };
}

/**
 * Perfil → Meus registros: escolher um ou vários tipos (Como estou, Medições, Remédios...)
 * e o período; marcar todos, só os repetidos ou um por um; apagar de uma vez, com confirmação.
 */
export function MyRecords() {
  const today = dayKey(new Date());
  const [kinds, setKinds] = useState<RecKind[]>(["sintomas"]);
  const [from, setFrom] = useState(addDays(today, -29));
  const [to, setTo] = useState(today);
  const [sel, setSel] = useState<string[]>([]);
  const [ask, setAsk] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const has = (k: RecKind) => kinds.includes(k);
  // Um carregamento por tipo (ordem fixa).
  const d1 = useKind("sintomas", has("sintomas"), from, to);
  const d2 = useKind("medicoes", has("medicoes"), from, to);
  const d3 = useKind("doses", has("doses"), from, to);
  const d4 = useKind("consultas", has("consultas"), from, to);
  const d5 = useKind("exercicios", has("exercicios"), from, to);
  const data = [d1, d2, d3, d4, d5];
  const removers: Record<RecKind, ReturnType<typeof useSave>> = {
    sintomas: useSave("symptom_logs"),
    medicoes: useSave("vital_signs"),
    doses: useSave("dose_logs"),
    consultas: useSave("appointments"),
    exercicios: useSave("activities"),
  };
  const meds = useList<{ id: string; name: string }>("medications", { limit: 500 });
  const loading = data.some((d) => has(d.k) && d.q.isLoading);
  const error = data.find((d) => has(d.k) && d.q.error)?.q.error ?? null;

  const items: Item[] = useMemo(() => {
    const medName = (id: string) => meds.data?.find((m) => m.id === id)?.name ?? "Remédio";
    const out: Item[] = [];
    for (const d of [d1, d2, d3, d4, d5]) {
      const cfg = recOf(d.k);
      const dups = new Set(duplicateIds(d.k, d.rows));
      for (const r of d.rows)
        out.push({
          key: `${d.k}:${r.id}`,
          kind: d.k,
          id: r.id,
          when: whenOf(cfg, r),
          text: describe(d.k, r, medName),
          dup: dups.has(r.id),
        });
    }
    return out.sort((a, b) => b.when.localeCompare(a.when));
  }, [d1, d2, d3, d4, d5, meds.data]);
  const dupKeys = items.filter((i) => i.dup).map((i) => i.key);
  const all = sel.length === items.length && items.length > 0;
  const busy = Object.values(removers).some((r) => r.removeMany.isPending);
  const labelOf = (k: RecKind) => recOf(k).label;

  const reset = () => {
    setSel([]);
    setAsk(false);
  };
  const toggleKind = (k: RecKind) => {
    setKinds(has(k) ? kinds.filter((x) => x !== k) : [...kinds, k]);
    reset();
    setMsg(null);
  };
  const apagar = async () => {
    const byKind = new Map<RecKind, string[]>();
    for (const key of sel) {
      const [k, id] = key.split(":") as [RecKind, string];
      byKind.set(k, [...(byKind.get(k) ?? []), id]);
    }
    try {
      for (const [k, ids] of byKind) await removers[k].removeMany.mutateAsync(ids);
      void logEvent("info", "Ação: registros apagados pelo usuário", {
        extra: { tipos: [...byKind.keys()].join(","), quantidade: String(sel.length) },
      });
      setMsg({ ok: true, t: `${sel.length} registro(s) apagado(s).` });
      reset();
    } catch {
      setMsg({ ok: false, t: "Não consegui apagar tudo. Confira a internet e tente de novo." });
      setAsk(false);
    }
  };
  const selKinds = [...new Set(sel.map((s) => s.split(":")[0] as RecKind))];
  const allKinds = kinds.length === REC_KINDS.length;

  return (
    <div className="space-y-4">
      <p className="text-lg">
        Aqui você apaga o que anotou no app: um por um ou muitos de uma vez, de um ou de vários
        tipos juntos. Antes de apagar, o app pergunta de novo.
      </p>

      <section className="space-y-2 rounded-2xl border-2 bg-card p-3" aria-label="O que apagar">
        <p className="text-lg font-bold">O que você quer ver? (pode marcar vários)</p>
        <div role="group" aria-label="Tipo de registro" className="grid grid-cols-2 gap-2">
          {REC_KINDS.map((k) => (
            <button
              key={k.k}
              type="button"
              aria-pressed={has(k.k)}
              className={chip(has(k.k))}
              onClick={() => toggleKind(k.k)}
            >
              {has(k.k) ? <Check className="size-5 shrink-0" aria-hidden /> : null}
              {k.label}
            </button>
          ))}
          <button
            type="button"
            className={chip(allKinds)}
            onClick={() => {
              setKinds(allKinds ? ["sintomas"] : REC_KINDS.map((k) => k.k));
              reset();
              setMsg(null);
            }}
          >
            {allKinds ? "Só Como estou" : "Todos os tipos"}
          </button>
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

      {!kinds.length ? (
        <p className="text-lg">Escolha pelo menos um tipo acima.</p>
      ) : (
        <DataState q={{ isLoading: loading, error }}>
          <div className="space-y-3">
            <p className="text-xl font-bold">
              {items.length} registro(s) · {sel.length} marcado(s)
            </p>
            {items.length ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className={chip(all)}
                  onClick={() => setSel(all ? [] : items.map((i) => i.key))}
                >
                  {all ? (
                    <>
                      <X className="size-5" aria-hidden /> Desmarcar todos
                    </>
                  ) : (
                    <>
                      <Check className="size-5" aria-hidden /> Marcar todos ({items.length})
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={!dupKeys.length}
                  className={`${chip(false)} disabled:opacity-50`}
                  onClick={() => setSel(dupKeys)}
                >
                  <Copy className="size-5" aria-hidden /> Só os repetidos ({dupKeys.length})
                </button>
              </div>
            ) : (
              <p className="text-lg">Nada anotado neste período.</p>
            )}
            {items.some((i) => i.kind === "doses") ? (
              <p className="text-base text-muted-foreground">
                Apagar a resposta de um remédio não muda o estoque dele.
              </p>
            ) : null}

            {sel.length ? (
              ask ? (
                <div className="space-y-2 rounded-2xl border-2 border-destructive p-3" role="alert">
                  <p className="text-xl font-bold">
                    Apagar {sel.length} registro(s) de {selKinds.map(labelOf).join(", ")}?
                  </p>
                  <p className="text-lg">Não dá para desfazer.</p>
                  <BigButton variant="danger" loading={busy} onClick={() => void apagar()}>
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
              {items.slice(0, SHOW).map((i) => {
                const on = sel.includes(i.key);
                return (
                  <li key={i.key}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      onClick={() => setSel(on ? sel.filter((x) => x !== i.key) : [...sel, i.key])}
                      className={`press flex min-h-14 w-full items-center gap-3 rounded-xl border-2 px-3 py-2 text-left ${on ? "border-destructive bg-red-50" : "bg-card"}`}
                    >
                      {on ? (
                        <SquareCheck className="size-7 shrink-0 text-destructive" aria-hidden />
                      ) : (
                        <Square className="size-7 shrink-0" aria-hidden />
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block text-lg font-bold">{i.text}</span>
                        <span className="block text-base text-muted-foreground">
                          {br(i.when)}
                          {kinds.length > 1 ? ` · ${labelOf(i.kind)}` : ""}
                          {i.dup ? " · repetido" : ""}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {items.length > SHOW ? (
              <p className="text-base text-muted-foreground">
                Mostrando os {SHOW} mais recentes. "Marcar todos" marca os {items.length}.
              </p>
            ) : null}
          </div>
        </DataState>
      )}
    </div>
  );
}
