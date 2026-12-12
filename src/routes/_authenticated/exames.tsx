import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { Camera, FileSearch, FileUp, Plus, RotateCcw, ShieldCheck } from "lucide-react";
import { BigButton, ErrorBox, Screen } from "@/components/big-ui";
import { profileQuery } from "@/lib/profile";
import { useActivePerson } from "@/lib/person-data";
import { logEvent } from "@/lib/logger";
import { readExamFile } from "@/lib/exam-reader";
import {
  EXAMS,
  STATUS_LABEL,
  evaluate,
  examSummary,
  fmtNum,
  parseExamText,
  parseNumber,
  type Found,
  type Sex,
  type Status,
} from "@/lib/exams";

export const Route = createFileRoute("/_authenticated/exames")({
  head: () => ({ meta: [{ title: "Entender meus exames — Cuidar+" }] }),
  component: Exames,
});

const TONE: Record<Status, string> = {
  normal: "border-green-600 bg-green-50",
  atencao: "border-yellow-500 bg-yellow-50",
  baixo: "border-orange-500 bg-orange-50",
  alto: "border-red-600 bg-red-50",
};
const chip = (on: boolean) =>
  `press min-h-14 rounded-xl border-2 text-xl font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;
const ageOf = (b?: string | null) =>
  b ? Math.floor((Date.now() - new Date(b).getTime()) / 31557600000) : null;

/**
 * Entender meus exames: foto ou PDF do laudo → valores → comparação com a referência para a
 * idade e o sexo, com um resumo simples. Tudo fica só na tela: nada é salvo.
 */
function Exames() {
  const { data: me } = useQuery(profileQuery);
  const person = useActivePerson();
  const [sex, setSex] = useState<Sex | null>(null);
  const [age, setAge] = useState<string>("");
  const [found, setFound] = useState<Found[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<{ msg: string; pct?: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [addKey, setAddKey] = useState("");
  const [addVal, setAddVal] = useState("");
  const camRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const autoAge = ageOf(person ? person.birth_date : me?.birth_date);
  const ageN = Number(age || autoAge || 0);
  const rows = useMemo(() => (sex && ageN ? evaluate(found, sex, ageN) : []), [found, sex, ageN]);
  const summary = examSummary(rows);

  const read = async (f: File | undefined) => {
    if (!f) return;
    setErr(null);
    setBusy({ msg: "Começando…", pct: 0 });
    try {
      const t = await readExamFile(f, (msg, pct) =>
        setBusy({ msg, ...(pct != null ? { pct } : {}) }),
      );
      setText(t);
      const got = parseExamText(t);
      setFound(got);
      void logEvent("info", "Ação: exame lido", { extra: { encontrados: String(got.length) } });
      if (!got.length)
        setErr(
          "Não achei valores conhecidos. Tente uma foto mais nítida, de perto e com boa luz, ou digite os valores abaixo.",
        );
    } catch {
      setErr("Não consegui ler o arquivo. Tente outra foto ou o PDF do laboratório.");
    } finally {
      setBusy(null);
      if (camRef.current) camRef.current.value = "";
      if (fileRef.current) fileRef.current.value = "";
    }
  };
  const setValue = (key: string, raw: string) => {
    const v = parseNumber(raw);
    setFound((fs) =>
      v == null
        ? fs.filter((x) => x.key !== key)
        : [...fs.filter((x) => x.key !== key), { key, value: v }],
    );
  };

  return (
    <Screen title="Entender meus exames" back mod="exames" icon={FileSearch}>
      <div className="space-y-5">
        <p className="flex items-start gap-2 rounded-2xl border-2 bg-card p-3 text-lg">
          <ShieldCheck className="mt-0.5 size-6 shrink-0 text-green-700" aria-hidden />O exame é
          lido aqui no celular e <b>&nbsp;não é salvo&nbsp;</b> no app. Ao sair desta tela, some.
        </p>

        <section className="space-y-3 rounded-2xl border-2 bg-card p-3">
          <h2 className="text-xl font-bold">1. De quem é o exame?</h2>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Sexo">
            <button
              type="button"
              aria-pressed={sex === "F"}
              className={chip(sex === "F")}
              onClick={() => setSex("F")}
            >
              Mulher
            </button>
            <button
              type="button"
              aria-pressed={sex === "M"}
              className={chip(sex === "M")}
              onClick={() => setSex("M")}
            >
              Homem
            </button>
          </div>
          <label className="block text-lg font-bold">
            Idade
            <input
              inputMode="numeric"
              className="mt-1 min-h-14 w-full rounded-xl border-2 border-input bg-card px-3 text-2xl"
              placeholder={autoAge ? String(autoAge) : "Ex.: 72"}
              value={age}
              onChange={(e) => setAge(e.target.value.replace(/\D/g, "").slice(0, 3))}
            />
          </label>
          {autoAge && !age ? (
            <p className="text-base text-muted-foreground">Usando {autoAge} anos, do perfil.</p>
          ) : null}
        </section>

        <section className="space-y-3 rounded-2xl border-2 bg-card p-3">
          <h2 className="text-xl font-bold">2. Mostre o exame</h2>
          <input
            ref={camRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => void read(e.target.files?.[0])}
          />
          <input
            ref={fileRef}
            type="file"
            accept="image/*,application/pdf"
            className="hidden"
            onChange={(e) => void read(e.target.files?.[0])}
          />
          <BigButton
            className="min-h-16 text-xl"
            disabled={!!busy}
            onClick={() => camRef.current?.click()}
          >
            <Camera aria-hidden /> Tirar foto do exame
          </BigButton>
          <BigButton variant="outline" disabled={!!busy} onClick={() => fileRef.current?.click()}>
            <FileUp aria-hidden /> Escolher foto ou PDF
          </BigButton>
          <p className="text-base text-muted-foreground">
            Dica: foto de perto, com o papel reto e boa luz. Na primeira vez a leitura demora um
            pouco.
          </p>
          {busy ? (
            <div role="status" className="space-y-1">
              <p className="text-lg font-bold">{busy.msg}</p>
              <div className="h-3 overflow-hidden rounded-full bg-muted">
                <div className="h-full mod-solid" style={{ width: `${busy.pct ?? 10}%` }} />
              </div>
            </div>
          ) : null}
          {err ? <ErrorBox>{err}</ErrorBox> : null}
        </section>

        {found.length || text ? (
          !sex || !ageN ? (
            <ErrorBox>Escolha Mulher ou Homem e a idade (passo 1) para ver o resultado.</ErrorBox>
          ) : (
            <section className="space-y-3">
              <div className="mod-tint rounded-2xl border-2 mod-edge p-4">
                <h2 className="text-xl font-bold">Resumo</h2>
                <ul className="mt-1 list-disc space-y-1 pl-6 text-lg">
                  {summary.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </div>
              <ul className="space-y-2" aria-label="Exames">
                {rows.map((r) => (
                  <li key={r.key} className={`space-y-1 rounded-xl border-2 p-3 ${TONE[r.status]}`}>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-lg font-bold">{r.name}</p>
                      <span className="rounded-full bg-white px-2 text-base font-bold">
                        {STATUS_LABEL[r.status]}
                      </span>
                    </div>
                    <p className="text-lg">
                      <label>
                        <span className="sr-only">Valor de {r.name}</span>
                        <input
                          inputMode="decimal"
                          defaultValue={fmtNum(r.value)}
                          onBlur={(e) => setValue(r.key, e.target.value)}
                          className="w-28 rounded-lg border-2 bg-white px-2 text-xl font-bold"
                        />
                      </label>{" "}
                      {r.unit} · referência: {r.ref}
                    </p>
                    {r.tip ? <p className="text-base">{r.tip}</p> : null}
                  </li>
                ))}
              </ul>
              <p className="text-base text-muted-foreground">
                Confira se os números batem com o papel; toque no valor para corrigir.
              </p>
            </section>
          )
        ) : null}

        <details className="rounded-2xl border-2 bg-card p-3">
          <summary className="cursor-pointer text-lg font-bold">
            <Plus className="mr-1 inline size-5" aria-hidden /> Digitar um valor
          </summary>
          <div className="mt-3 space-y-2">
            <select
              aria-label="Exame"
              value={addKey}
              onChange={(e) => setAddKey(e.target.value)}
              className="min-h-14 w-full rounded-xl border-2 border-input bg-card px-3 text-lg"
            >
              <option value="">Escolha o exame</option>
              {EXAMS.map((d) => (
                <option key={d.key} value={d.key}>
                  {d.name} ({d.unit})
                </option>
              ))}
            </select>
            <input
              aria-label="Valor"
              inputMode="decimal"
              placeholder="Valor"
              value={addVal}
              onChange={(e) => setAddVal(e.target.value)}
              className="min-h-14 w-full rounded-xl border-2 border-input bg-card px-3 text-xl"
            />
            <BigButton
              variant="secondary"
              disabled={!addKey || !addVal}
              onClick={() => {
                setValue(addKey, addVal);
                setAddVal("");
                setAddKey("");
              }}
            >
              <Plus aria-hidden /> Acrescentar
            </BigButton>
          </div>
        </details>

        {text ? (
          <details className="rounded-2xl border-2 bg-card p-3">
            <summary className="cursor-pointer text-lg font-bold">
              Ver o texto que o app leu
            </summary>
            <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap text-sm">{text}</pre>
          </details>
        ) : null}

        {found.length || text ? (
          <BigButton
            variant="outline"
            onClick={() => {
              setFound([]);
              setText("");
              setErr(null);
            }}
          >
            <RotateCcw aria-hidden /> Limpar e ler outro exame
          </BigButton>
        ) : null}

        <p className="text-base text-muted-foreground">
          As faixas são referências gerais para adultos. Cada laboratório pode usar valores um pouco
          diferentes (vale a do seu laudo). Isto não é diagnóstico: mostre os exames ao seu médico.
        </p>
      </div>
    </Screen>
  );
}
