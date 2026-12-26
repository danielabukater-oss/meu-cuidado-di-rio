import { useState } from "react";
import { Pencil, X } from "lucide-react";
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
export const br = (n: number, d = 1) => String(Math.round(n * 10 ** d) / 10 ** d).replace(".", ",");
const day = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");

/**
 * Peso, altura e IMC no perfil. O peso vira uma medição (entra no Histórico de Como estou
 * com o IMC); a altura fica na ficha de saúde.
 */
export function useBodyMeasures() {
  const health = useHealthProfile();
  const pesos = useList<Row>("vital_signs", {
    order: "medido_em",
    limit: 3,
    filters: [{ col: "tipo", op: "eq", val: "peso" }],
  });
  const { save } = useSave("vital_signs");
  const h = health.height;
  const last = pesos.data?.[0];
  const a = last ? assessVital(last, h) : null;

  /** Confere antes de salvar qualquer coisa; em branco = não mudou. */
  const read = (alt: string, peso: string): string | { cm: number | null; kg: number | null } => {
    const cm = alt.trim() ? parseHeight(alt) : null;
    if (alt.trim() && !cm) return "Diga a altura em metros. Ex.: 1,65";
    const kg = peso.trim() ? num(peso) : null;
    if (peso.trim() && (!kg || kg < 25 || kg > 300)) return "Diga o peso em quilos. Ex.: 72,5";
    return { cm, kg };
  };
  const store = async ({ cm, kg }: { cm: number | null; kg: number | null }) => {
    if (cm && cm !== h) await health.saveHeight(cm);
    if (kg)
      await save.mutateAsync({
        tipo: "peso",
        valor: Math.round(kg * 10) / 10,
        unidade: "kg",
        medido_em: new Date().toISOString(),
        origem: "manual",
      });
    if (!kg && (!cm || cm === h)) return;
    syncSoon();
    void logEvent("info", "Ação: peso/altura salvos no perfil");
  };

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

  return { h, last, summary, read, store, saving: save.isPending };
}

/** Em caixa própria: quando outra pessoa da conta está escolhida, o peso e a altura são dela. */
export function BodyMeasures() {
  const { h, last, summary, read, store, saving } = useBodyMeasures();
  const [editing, setEditing] = useState(false);
  const [alt, setAlt] = useState("");
  const [peso, setPeso] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const salvar = async () => {
    const r = read(alt, peso);
    if (typeof r === "string") return setMsg({ ok: false, t: r });
    try {
      await store(r);
      setMsg({ ok: true, t: "Salvo!" });
      setEditing(false);
      setAlt("");
      setPeso("");
    } catch {
      setMsg({ ok: false, t: "Não consegui salvar. Tente de novo." });
    }
  };

  const input = "min-h-16 w-full rounded-xl border-2 bg-card px-4 text-center text-3xl font-bold";
  return (
    <section className="space-y-3" aria-label="Peso, altura e IMC">
      <div className="space-y-0.5 text-lg">{summary}</div>
      {!editing ? (
        <BigButton
          onClick={() => {
            setMsg(null);
            setEditing(true);
          }}
        >
          <Pencil aria-hidden /> {last || h ? "Atualizar" : "Cadastrar"}
        </BigButton>
      ) : null}
      {msg ? <div>{msg.ok ? <Success>{msg.t}</Success> : <ErrorBox>{msg.t}</ErrorBox>}</div> : null}
      {editing ? (
        <div className="space-y-3">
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
          <BigButton loading={saving} onClick={() => void salvar()}>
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
