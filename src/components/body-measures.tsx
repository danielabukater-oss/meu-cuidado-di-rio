import { useState } from "react";
import { ChevronUp, Pencil, Scale, X } from "lucide-react";
import { BigButton, ErrorBox, Success } from "@/components/big-ui";
import { useList, useSave } from "@/lib/db";
import { useHealthProfile } from "@/lib/health-profile";
import { assessVital, bmi, parseHeight, TONE_DOT } from "@/lib/health-history";
import { syncSoon } from "@/lib/health-link";
import { logEvent } from "@/lib/logger";
import type { VitalReading } from "@/lib/native-health";

type Row = VitalReading & { id: string };

const num = (s: string) => {
  const n = Number(s.replace(",", ".").replace(/[^\d.]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const br = (n: number, d = 1) => String(Math.round(n * 10 ** d) / 10 ** d).replace(".", ",");
const day = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");

/**
 * Peso, altura e IMC no perfil. O peso vira uma medição (entra no Histórico de Como estou
 * com o IMC); a altura fica na ficha de saúde.
 */
export function BodyMeasures() {
  const health = useHealthProfile();
  const pesos = useList<Row>("vital_signs", {
    order: "medido_em",
    limit: 3,
    filters: [{ col: "tipo", op: "eq", val: "peso" }],
  });
  const { save } = useSave("vital_signs");
  const [editing, setEditing] = useState(false);
  const [alt, setAlt] = useState("");
  const [peso, setPeso] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const h = health.height;
  const last = pesos.data?.[0];
  const a = last ? assessVital(last, h) : null;

  const salvar = async () => {
    const cm = alt.trim() ? parseHeight(alt) : h;
    if (alt.trim() && !cm) return setMsg({ ok: false, t: "Diga a altura em metros. Ex.: 1,65" });
    const kg = peso.trim() ? num(peso) : null;
    if (peso.trim() && (!kg || kg < 25 || kg > 300))
      return setMsg({ ok: false, t: "Diga o peso em quilos. Ex.: 72,5" });
    try {
      if (cm && cm !== h) await health.saveHeight(cm);
      if (kg)
        await save.mutateAsync({
          tipo: "peso",
          valor: Math.round(kg * 10) / 10,
          unidade: "kg",
          medido_em: new Date().toISOString(),
          origem: "manual",
        });
      syncSoon();
      void logEvent("info", "Ação: peso/altura salvos no perfil");
      setMsg({ ok: true, t: "Salvo!" });
      setEditing(false);
      setAlt("");
      setPeso("");
    } catch {
      setMsg({ ok: false, t: "Não consegui salvar. Tente de novo." });
    }
  };

  const input = "min-h-16 w-full rounded-xl border-2 bg-card px-4 text-center text-3xl font-bold";
  const summary = (
    <>
      <span className="block">
        <span className="text-muted-foreground">Altura: </span>
        <b>{h ? `${br(h / 100, 2)} m` : "não informada"}</b>
      </span>
      <span className="block">
        <span className="text-muted-foreground">Peso: </span>
        <b>{last ? `${br(last.valor)} kg` : "não informado"}</b>
        {last ? <span className="text-base"> em {day(last.medido_em)}</span> : null}
      </span>
      {last && h ? (
        <span className="flex items-center gap-2">
          {a?.tone ? (
            <span aria-hidden className={`size-4 rounded-full ${TONE_DOT[a.tone]}`} />
          ) : null}
          <span>
            <span className="text-muted-foreground">IMC: </span>
            <b>{br(bmi(last.valor, h))}</b> — {a?.eval.replace(/^IMC [\d,]+, /, "")}
          </span>
        </span>
      ) : null}
      {(pesos.data ?? []).length > 1 ? (
        <span className="block text-base text-muted-foreground">
          Últimos:{" "}
          {(pesos.data ?? [])
            .map((r) => `${br(r.valor)} kg (${day(r.medido_em).slice(0, 5)})`)
            .join(" · ")}
        </span>
      ) : null}
    </>
  );

  return (
    <section className="rounded-3xl border-2 bg-card">
      <button
        type="button"
        aria-expanded={editing}
        onClick={() => {
          setMsg(null);
          setEditing(!editing);
        }}
        className="press block w-full p-4 text-left"
      >
        <span className="flex items-center gap-3">
          <Scale className="size-8 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1 text-2xl font-bold leading-tight">
            Peso, altura e IMC
          </span>
          <span className="flex shrink-0 items-center gap-1 rounded-xl border-2 px-2 py-1 text-base font-bold text-primary">
            {editing ? (
              <>
                Fechar <ChevronUp className="size-5" aria-hidden />
              </>
            ) : (
              <>
                <Pencil className="size-5" aria-hidden /> {last || h ? "Atualizar" : "Cadastrar"}
              </>
            )}
          </span>
        </span>
        {!editing ? <span className="mt-2 block space-y-0.5 text-lg">{summary}</span> : null}
      </button>
      {msg ? (
        <div className="px-4 pb-3">
          {msg.ok ? <Success>{msg.t}</Success> : <ErrorBox>{msg.t}</ErrorBox>}
        </div>
      ) : null}
      {editing ? (
        <div className="space-y-3 border-t-2 p-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="text-lg font-bold">
              Altura (m)
              <input
                className={input}
                inputMode="decimal"
                placeholder={h ? br(h / 100, 2) : "1,65"}
                value={alt}
                onChange={(e) => setAlt(e.target.value)}
              />
            </label>
            <label className="text-lg font-bold">
              Peso de hoje (kg)
              <input
                className={input}
                inputMode="decimal"
                placeholder={last ? br(last.valor) : "70"}
                value={peso}
                onChange={(e) => setPeso(e.target.value)}
              />
            </label>
          </div>
          <p className="text-base text-muted-foreground">
            Deixe em branco o que não mudou. Cada peso salvo entra no Histórico de Como estou. IMC
            de 22 a 27 é adequado a partir dos 60 anos.
          </p>
          <BigButton loading={save.isPending} onClick={() => void salvar()}>
            Salvar
          </BigButton>
          <BigButton variant="outline" onClick={() => setEditing(false)}>
            <X aria-hidden /> Cancelar
          </BigButton>
        </div>
      ) : null}
    </section>
  );
}
