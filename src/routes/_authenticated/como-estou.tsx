import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { HeartPulse, Check, Trash2, RefreshCw, Plus, Minus } from "lucide-react";
import { BigButton, ErrorBox, Screen, Success, bigBtn } from "@/components/big-ui";
import { DataState } from "@/components/data-state";
import { VoiceButton } from "@/components/voice-button";
import { useList, useSave } from "@/lib/db";
import { logEvent } from "@/lib/logger";
import {
  isNativeApp,
  mergeReadings,
  readFromPhone,
  VITAL_LABEL,
  writeToPhone,
  type VitalKind,
  type VitalReading,
} from "@/lib/native-health";
import type { VoiceIntent } from "@/lib/voice-parser";

export const Route = createFileRoute("/_authenticated/como-estou")({
  validateSearch: z.object({ v: z.enum(["sentir", "medir", "historico"]).optional() }),
  head: () => ({ meta: [{ title: "Como estou — Cuidar+" }] }),
  component: ComoEstou,
});

const SYMPTOMS = [
  { k: "Dor de cabeça", e: "🤕" },
  { k: "Dor nas costas", e: "🧍" },
  { k: "Dor na barriga", e: "🤢" },
  { k: "Dor no joelho", e: "🦵" },
  { k: "Tontura", e: "😵" },
  { k: "Cansaço", e: "😴" },
  { k: "Falta de ar", e: "😮‍💨" },
  { k: "Febre", e: "🤒" },
  { k: "Tosse", e: "😷" },
  { k: "Tristeza", e: "😢" },
  { k: "Dormi mal", e: "🌙" },
  { k: "Estou bem", e: "😊" },
];
const REGIONS = ["Cabeça", "Peito", "Barriga", "Costas", "Braços", "Pernas", "Pés", "Corpo todo"];
const FACTORS = ["Comi diferente", "Dormi mal", "Fiz esforço", "Fiquei nervoso", "Esqueci remédio"];
const FACES = ["😀", "🙂", "🙂", "😐", "😐", "😕", "😟", "😣", "😖", "😫"];

type SymptomRow = {
  id: string;
  symptom: string;
  intensity: number | null;
  body_region: string | null;
  factors: string[];
  logged_at: string;
};
type VitalRow = VitalReading & { id: string };

function ComoEstou() {
  const v = Route.useSearch().v ?? "sentir";
  return (
    <Screen title="Como estou" back mod="como" icon={HeartPulse}>
      <div className="mb-5 grid grid-cols-3 gap-2">
        {(
          [
            ["sentir", "Sentindo"],
            ["medir", "Medições"],
            ["historico", "Histórico"],
          ] as const
        ).map(([k, t]) => (
          <Link
            key={k}
            to="/como-estou"
            search={{ v: k }}
            aria-current={v === k ? "page" : undefined}
            className={`press flex min-h-14 items-center justify-center rounded-xl border-2 text-lg font-bold ${v === k ? "mod-solid mod-edge" : "bg-card"}`}
          >
            {t}
          </Link>
        ))}
      </div>
      {v === "sentir" ? <Sentir /> : v === "medir" ? <Medir /> : <Historico />}
    </Screen>
  );
}

function Sentir() {
  const { save } = useSave("symptom_logs");
  const [sym, setSym] = useState<string | null>(null);
  const [int, setInt] = useState(5);
  const [region, setRegion] = useState<string | null>(null);
  const [factors, setFactors] = useState<string[]>([]);
  const [ok, setOk] = useState(false);
  const [err, setErr] = useState(false);
  const chip = (on: boolean) =>
    `press min-h-16 rounded-2xl border-2 p-2 text-lg font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;

  const onVoice = (i: VoiceIntent) => {
    if (i.kind !== "symptom") return;
    const found = SYMPTOMS.find(
      (s) => s.k.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "") === i.symptom,
    );
    setSym(found?.k ?? i.symptom.charAt(0).toUpperCase() + i.symptom.slice(1));
    if (i.intensity) setInt(i.intensity);
  };
  const salvar = async () => {
    if (!sym) return;
    try {
      await save.mutateAsync({
        symptom: sym,
        intensity: sym === "Estou bem" ? null : int,
        body_region: region,
        factors,
        logged_at: new Date().toISOString(),
      });
      void logEvent("info", "Ação: registro em Como estou");
      setOk(true);
      setSym(null);
      setRegion(null);
      setFactors([]);
      setInt(5);
    } catch {
      setErr(true);
    }
  };

  if (ok)
    return (
      <div className="space-y-4">
        <Success>Anotado! Obrigado por contar.</Success>
        <BigButton variant="outline" onClick={() => setOk(false)}>
          Anotar outra coisa
        </BigButton>
      </div>
    );

  return (
    <div className="space-y-6">
      <VoiceButton label="Falar como estou" accept={["symptom"]} onConfirm={onVoice} />
      <section className="space-y-2">
        <h2 className="text-2xl font-bold">O que você sente?</h2>
        <div className="grid grid-cols-2 gap-2">
          {SYMPTOMS.map((s) => (
            <button key={s.k} className={chip(sym === s.k)} onClick={() => setSym(s.k)}>
              <span className="mr-1 text-2xl" aria-hidden>
                {s.e}
              </span>
              {s.k}
            </button>
          ))}
        </div>
      </section>
      {sym && sym !== "Estou bem" ? (
        <>
          <section className="space-y-2">
            <h2 className="text-2xl font-bold">Quanto?</h2>
            <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3">
              <BigButton
                variant="outline"
                aria-label="Menos"
                onClick={() => setInt(Math.max(1, int - 1))}
              >
                <Minus aria-hidden />
              </BigButton>
              <p className="text-center">
                <span className="block text-6xl" aria-hidden>
                  {FACES[int - 1]}
                </span>
                <span className="text-3xl font-bold">{int} de 10</span>
              </p>
              <BigButton
                variant="outline"
                aria-label="Mais"
                onClick={() => setInt(Math.min(10, int + 1))}
              >
                <Plus aria-hidden />
              </BigButton>
            </div>
          </section>
          <section className="space-y-2">
            <h2 className="text-2xl font-bold">Onde? (se quiser)</h2>
            <div className="grid grid-cols-2 gap-2">
              {REGIONS.map((r) => (
                <button
                  key={r}
                  className={chip(region === r)}
                  onClick={() => setRegion(region === r ? null : r)}
                >
                  {r}
                </button>
              ))}
            </div>
          </section>
          <section className="space-y-2">
            <h2 className="text-2xl font-bold">Aconteceu algo? (se quiser)</h2>
            <div className="grid gap-2">
              {FACTORS.map((f) => (
                <button
                  key={f}
                  className={chip(factors.includes(f))}
                  onClick={() =>
                    setFactors(
                      factors.includes(f) ? factors.filter((x) => x !== f) : [...factors, f],
                    )
                  }
                >
                  {f}
                </button>
              ))}
            </div>
          </section>
        </>
      ) : null}
      {err ? <ErrorBox>Não consegui salvar. Tente de novo.</ErrorBox> : null}
      {sym ? (
        <BigButton variant="secondary" loading={save.isPending} onClick={() => void salvar()}>
          <Check aria-hidden /> Salvar
        </BigButton>
      ) : null}
      <p className="text-base text-muted-foreground">
        Isto não é diagnóstico. Leve suas anotações para conversar com o médico.
      </p>
    </div>
  );
}

const VITAL_FORM: { k: VitalKind; unit: string; step: number; start: number; start2?: number }[] = [
  { k: "pressao", unit: "mmHg", step: 1, start: 120, start2: 80 },
  { k: "glicemia", unit: "mg/dL", step: 1, start: 100 },
  { k: "batimentos", unit: "bpm", step: 1, start: 75 },
  { k: "saturacao", unit: "%", step: 1, start: 97 },
  { k: "temperatura", unit: "°C", step: 0.1, start: 36.5 },
  { k: "peso", unit: "kg", step: 0.1, start: 70 },
];

function Medir() {
  const { save, upsert } = useSave("vital_signs");
  const list = useList<VitalRow>("vital_signs", { order: "medido_em", limit: 500 });
  const [kind, setKind] = useState<(typeof VITAL_FORM)[number] | null>(null);
  const [val, setVal] = useState("");
  const [val2, setVal2] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  const salvar = async () => {
    if (!kind) return;
    const valor = Number(val.replace(",", "."));
    const valor2 = kind.k === "pressao" ? Number(val2.replace(",", ".")) : undefined;
    if (!valor || (kind.k === "pressao" && !valor2))
      return setMsg({ ok: false, t: "Digite o valor que apareceu no aparelho." });
    const r: VitalReading = {
      tipo: kind.k,
      valor,
      ...(valor2 ? { valor2 } : {}),
      unidade: kind.unit,
      medido_em: new Date().toISOString(),
      origem: "manual",
    };
    try {
      await save.mutateAsync(r);
      if (isNativeApp()) await writeToPhone(r).catch(() => undefined);
      void logEvent("info", "Ação: medição registrada");
      setMsg({ ok: true, t: "Medição anotada!" });
      setKind(null);
      setVal("");
      setVal2("");
    } catch {
      setMsg({ ok: false, t: "Não consegui salvar. Tente de novo." });
    }
  };
  const sync = async () => {
    try {
      const incoming = await readFromPhone(30);
      const novos = mergeReadings(list.data ?? [], incoming).filter((r) => !("id" in r));
      if (novos.length)
        await upsert.mutateAsync({ onConflict: "owner_id,origem,id_externo", rows: novos });
      setMsg({ ok: true, t: `${novos.length} medição(ões) trazida(s) do celular.` });
    } catch {
      setMsg({ ok: false, t: "Conecte a saúde do celular em Ajustes primeiro." });
    }
  };

  const input = "min-h-16 w-full rounded-xl border-2 bg-card px-4 text-center text-4xl font-bold";
  return (
    <div className="space-y-5">
      {msg ? msg.ok ? <Success>{msg.t}</Success> : <ErrorBox>{msg.t}</ErrorBox> : null}
      {!kind ? (
        <>
          <h2 className="text-2xl font-bold">O que você mediu?</h2>
          <div className="grid grid-cols-2 gap-2">
            {VITAL_FORM.map((f) => (
              <button
                key={f.k}
                className="press min-h-20 rounded-2xl border-2 bg-card text-xl font-bold"
                onClick={() => {
                  setKind(f);
                  setVal(String(f.start));
                  setVal2(f.start2 ? String(f.start2) : "");
                }}
              >
                {VITAL_LABEL[f.k]}
              </button>
            ))}
          </div>
          {isNativeApp() ? (
            <BigButton variant="outline" onClick={() => void sync()}>
              <RefreshCw aria-hidden /> Trazer medições do celular
            </BigButton>
          ) : null}
        </>
      ) : (
        <div className="space-y-4">
          <h2 className="text-2xl font-bold">
            {VITAL_LABEL[kind.k]} ({kind.unit})
          </h2>
          {kind.k === "pressao" ? (
            <div className="grid grid-cols-2 gap-3">
              <label className="text-lg font-bold">
                Máxima
                <input
                  className={input}
                  inputMode="numeric"
                  value={val}
                  onChange={(e) => setVal(e.target.value)}
                />
              </label>
              <label className="text-lg font-bold">
                Mínima
                <input
                  className={input}
                  inputMode="numeric"
                  value={val2}
                  onChange={(e) => setVal2(e.target.value)}
                />
              </label>
            </div>
          ) : (
            <input
              aria-label={VITAL_LABEL[kind.k]}
              className={input}
              inputMode="decimal"
              value={val}
              onChange={(e) => setVal(e.target.value)}
            />
          )}
          <BigButton variant="secondary" loading={save.isPending} onClick={() => void salvar()}>
            <Check aria-hidden /> Salvar
          </BigButton>
          <BigButton variant="outline" onClick={() => setKind(null)}>
            Voltar
          </BigButton>
        </div>
      )}
      <DataState q={list}>
        <ul className="space-y-2">
          {(list.data ?? []).slice(0, 8).map((r) => (
            <li key={r.id} className="rounded-xl border-2 bg-card p-3 text-lg">
              <b>{VITAL_LABEL[r.tipo]}:</b> {r.valor}
              {r.valor2 != null ? `/${r.valor2}` : ""} {r.unidade}
              <span className="block text-base text-muted-foreground">
                {new Date(r.medido_em).toLocaleString("pt-BR", {
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
                {r.origem !== "manual" ? " · do celular" : ""}
              </span>
            </li>
          ))}
        </ul>
      </DataState>
    </div>
  );
}

function Historico() {
  const sym = useList<SymptomRow>("symptom_logs", { order: "logged_at", limit: 60 });
  const { remove } = useSave("symptom_logs");
  const since = Date.now() - 30 * 86400000;
  const recent = (sym.data ?? []).filter((s) => new Date(s.logged_at).getTime() > since);
  const counts = recent.reduce<Record<string, number>>(
    (a, s) => ({ ...a, [s.symptom]: (a[s.symptom] ?? 0) + 1 }),
    {},
  );
  const top = Object.entries(counts)
    .filter(([k]) => k !== "Estou bem")
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);
  return (
    <DataState q={sym}>
      <div className="space-y-4">
        {top.length ? (
          <section className="mod-tint rounded-2xl border-2 mod-edge p-4">
            <h2 className="text-xl font-bold">Para conversar com o médico</h2>
            <ul className="mt-2 list-disc pl-6 text-lg">
              {top.map(([k, n]) => (
                <li key={k}>
                  {k}: {n} vez(es) nos últimos 30 dias
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <p className="text-xl">Nenhuma anotação ainda.</p>
        )}
        <ul className="space-y-2">
          {(sym.data ?? []).map((s) => (
            <li
              key={s.id}
              className="flex items-start gap-3 rounded-xl border-2 bg-card p-3 text-lg"
            >
              <span className="flex-1">
                <b>{s.symptom}</b>
                {s.intensity ? ` — ${s.intensity}/10` : ""}
                {s.body_region ? ` — ${s.body_region}` : ""}
                <span className="block text-base text-muted-foreground">
                  {new Date(s.logged_at).toLocaleString("pt-BR", {
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </span>
              <button
                aria-label="Apagar anotação"
                className="press min-h-12 min-w-12 rounded-xl border-2"
                onClick={() => confirm("Apagar esta anotação?") && void remove.mutateAsync(s.id)}
              >
                <Trash2 className="mx-auto size-6" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        <Link to="/como-estou" search={{ v: "sentir" }} className={bigBtn("primary")}>
          Anotar como estou
        </Link>
      </div>
    </DataState>
  );
}
