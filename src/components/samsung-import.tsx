import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, FileUp, Undo2, X } from "lucide-react";
import { BigButton, ErrorBox, Loading, Success } from "@/components/big-ui";
import { More } from "@/components/compact";
import { healthDatabase, readLink } from "@/lib/health-link";
import { logEvent } from "@/lib/logger";
import { ACTIVE_KINDS, VITAL_LABEL, type VitalReading } from "@/lib/native-health";
import { usePeople } from "@/lib/person-data";
import { titularQuery } from "@/lib/profile";
import { fileType, planSamsung, readSamsung, type SamsungCopy } from "@/lib/samsung-file";
import { undoImport } from "@/lib/samsung-undo";
import { ZipError, readZip } from "@/lib/zip-read";

const KEY = "cuidar-samsung-de";
const PERIODS = [
  { d: 30, t: "30 dias" },
  { d: 365, t: "1 ano" },
  { d: 0, t: "Tudo" },
] as const;

type Who = { key: string; account: string; person: string | null; name: string };
type Plan = { who: Who; rows: VitalReading[]; total: number; fresh: string[] };

const chip = (on: boolean) =>
  `press flex min-h-14 items-center justify-center gap-1 break-words rounded-xl border-2 px-2 text-lg font-bold leading-tight ${on ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`;
const br = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", { day: "numeric", month: "short", year: "numeric" });
const many = (n: number) => `${n} ${n === 1 ? "medição" : "medições"}`;

const sinceOf = (days: number) => {
  if (!days) return new Date(2010, 0, 1);
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(0, 0, 0, 0);
  return d;
};
const why = (e: unknown) =>
  e instanceof ZipError && e.message === "senha"
    ? "Este arquivo tem senha. Use a cópia feita no próprio Samsung Health, pelo passo a passo."
    : "Não consegui ler este arquivo. Confira se é a pasta do Samsung Health compactada (.zip).";

/** Perfil → Saúde do celular, no navegador: escolhe a pessoa e traz a cópia do Samsung Health. */
export function SamsungImport() {
  const qc = useQueryClient();
  const tit = useQuery(titularQuery());
  const { q: people, list } = usePeople();
  const input = useRef<HTMLInputElement>(null);
  const [key, setKey] = useState<string | null>(() => {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  });
  const [days, setDays] = useState<number>(365);
  const [busy, setBusy] = useState<"" | "ler" | "salvar" | "desfazer">("");
  const [copy, setCopy] = useState<SamsungCopy | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [undo, setUndo] = useState<Plan | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  if (tit.isError || people.isError)
    return (
      <ErrorBox>Não consegui carregar as pessoas. Confira a internet e abra de novo.</ErrorBox>
    );
  const t = tit.data;
  if (!t?.id || people.isLoading) return <Loading />;

  const all: Who[] = [
    { key: `${t.id}:`, account: t.id, person: null, name: t.full_name?.split(" ")[0] || "Eu" },
    ...list.map((p) => ({ key: `${t.id}:${p.id}`, account: t.id, person: p.id, name: p.name })),
  ];
  const who = all.find((o) => o.key === key) ?? (all.length === 1 ? all[0]! : null);

  const makePlan = async (c: SamsungCopy, w: Who, d: number) => {
    setBusy("ler");
    try {
      const since = sinceOf(d);
      const db = await healthDatabase(w.account, w.person).list(since.toISOString());
      const rows = planSamsung(db, c, { since, ignored: new Set(readLink().ignored) });
      const had = new Set(db.map((r) => r.id_externo));
      setPlan({
        who: w,
        rows,
        total: c.list.filter((r) => new Date(r.medido_em) >= since).length,
        fresh: rows.map((r) => r.id_externo!).filter((x) => !had.has(x)),
      });
    } catch {
      setPlan(null);
      setMsg({ ok: false, t: "Não consegui conferir o que já existe. Veja a internet." });
    } finally {
      setBusy("");
    }
  };

  const open = async (files: FileList | null) => {
    if (!files?.length || !who) return;
    setMsg(null);
    setPlan(null);
    setUndo(null);
    setCopy(null);
    setBusy("ler");
    try {
      const got = [];
      for (const f of files) {
        if (/\.zip$/i.test(f.name) || /zip/.test(f.type))
          got.push(...(await readZip(f, (n) => !!fileType(n))));
        else if (fileType(f.name)) got.push({ name: f.name, text: () => f.text() });
      }
      const c = await readSamsung(got);
      if (!c.files || !c.list.length) {
        setBusy("");
        setMsg({
          ok: false,
          t: c.files
            ? "A cópia abriu, mas não tem nenhuma medição que o Cuidar+ guarda."
            : "Não achei os arquivos do Samsung Health aqui. Escolha a pasta compactada (.zip).",
        });
        return;
      }
      setCopy(c);
      await makePlan(c, who, days);
    } catch (e) {
      setBusy("");
      setMsg({ ok: false, t: why(e) });
    }
  };

  const save = async () => {
    if (!plan) return;
    setBusy("salvar");
    setMsg(null);
    try {
      await healthDatabase(plan.who.account, plan.who.person).add(plan.rows);
      setMsg({ ok: true, t: `Pronto! ${many(plan.rows.length)} de ${plan.who.name} no Cuidar+.` });
      setUndo(plan);
      setPlan(null);
      setCopy(null);
      void logEvent("info", "Ação: trouxe dados do Samsung Health", {
        extra: { quantas: plan.rows.length },
      });
    } catch {
      setMsg({ ok: false, t: "Não consegui salvar tudo. Toque de novo: nada entra repetido." });
    } finally {
      setBusy("");
      void qc.invalidateQueries({ queryKey: ["vital_signs"] });
    }
  };

  const back = async () => {
    if (!undo) return;
    setBusy("desfazer");
    try {
      await undoImport(undo.who.account, undo.who.person, undo.fresh);
      setMsg({ ok: true, t: "Desfeito. As medições que tinham entrado agora saíram." });
      setUndo(null);
    } catch {
      setMsg({ ok: false, t: "Não consegui desfazer. Confira a internet e tente de novo." });
    } finally {
      setBusy("");
      void qc.invalidateQueries({ queryKey: ["vital_signs"] });
    }
  };

  const counts = ACTIVE_KINDS.map((k) => ({
    k,
    n: plan?.rows.filter((r) => r.tipo === k).length ?? 0,
  })).filter((x) => x.n);
  const dates = plan?.rows.map((r) => r.medido_em).sort() ?? [];

  return (
    <section className="space-y-4">
      <p className="text-lg">
        Traga para o Cuidar+ as medições do <b>Samsung Health</b>, sem instalar nada: pressão,
        glicemia, peso, batimentos, saturação, temperatura, passos e sono.
      </p>

      <fieldset className="space-y-2">
        <legend className="text-lg font-bold">1. De quem são estes dados?</legend>
        <div className="grid grid-cols-2 gap-2 letrao:grid-cols-1">
          {all.map((o) => (
            <button
              key={o.key}
              type="button"
              aria-pressed={o === who}
              disabled={!!busy}
              className={chip(o === who)}
              onClick={() => {
                setMsg(null);
                setUndo(null);
                // Tocar de novo desmarca (com uma pessoa só, ela continua valendo).
                if (o === who && all.length > 1) {
                  setKey(null);
                  setPlan(null);
                  return;
                }
                setKey(o.key);
                try {
                  localStorage.setItem(KEY, o.key);
                } catch {
                  /* só não lembra da próxima vez */
                }
                if (copy) void makePlan(copy, o, days);
              }}
            >
              {o === who ? <Check className="size-5 shrink-0" aria-hidden /> : null}
              {o.name}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="space-y-2">
        <p className="text-lg font-bold">2. Escolha a cópia do Samsung Health</p>
        <More title="Como fazer a cópia">
          <ol className="list-decimal space-y-2 pl-6 text-lg leading-snug">
            <li>
              Abra o <b>Samsung Health</b>, toque nos <b>três pontinhos</b> e em{" "}
              <b>Configurações</b>.
            </li>
            <li>
              Toque em <b>Baixar dados pessoais</b> e confirme.
            </li>
            <li>
              Abra <b>Meus Arquivos → Downloads → Samsung Health</b>. Segure o dedo na pasta mais
              nova, toque em <b>Mais</b> e em <b>Compactar</b>.
            </li>
            <li>Volte aqui e escolha o arquivo .zip que apareceu ao lado da pasta.</li>
          </ol>
        </More>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          aria-label="Arquivo do Samsung Health"
          onChange={(e) => {
            void open(e.target.files).finally(() => {
              if (input.current) input.current.value = "";
            });
          }}
        />
        <BigButton
          loading={busy === "ler"}
          disabled={!who || !!busy}
          onClick={() => input.current?.click()}
        >
          <FileUp aria-hidden /> Escolher arquivo
        </BigButton>
        {!who ? <p className="text-lg">Primeiro toque no nome da pessoa.</p> : null}
      </div>

      {plan ? (
        <div className="space-y-3 rounded-2xl border-2 border-primary p-3">
          <div role="group" aria-label="Período" className="grid grid-cols-3 gap-2">
            {PERIODS.map((p) => (
              <button
                key={p.d}
                type="button"
                aria-pressed={p.d === days}
                disabled={!!busy}
                className={chip(p.d === days)}
                onClick={() => {
                  setDays(p.d);
                  if (copy) void makePlan(copy, plan.who, p.d);
                }}
              >
                {p.t}
              </button>
            ))}
          </div>
          {plan.rows.length ? (
            <>
              <p className="text-lg">
                <b>
                  {many(plan.rows.length)} para {plan.who.name}
                </b>
                , de {br(dates[0]!)} a {br(dates.at(-1)!)}:
              </p>
              <ul className="grid grid-cols-2 gap-x-3 text-lg letrao:grid-cols-1">
                {counts.map((x) => (
                  <li key={x.k}>
                    {VITAL_LABEL[x.k]}: <b>{x.n}</b>
                  </li>
                ))}
              </ul>
              <BigButton loading={busy === "salvar"} disabled={!!busy} onClick={() => void save()}>
                <Check aria-hidden /> Trazer para {plan.who.name}
              </BigButton>
            </>
          ) : (
            <p className="text-lg">
              {plan.total
                ? `Nada novo: ${plan.who.name} já tem tudo deste período.`
                : "Não há medições neste período. Escolha um período maior."}
            </p>
          )}
          <BigButton
            variant="outline"
            disabled={!!busy}
            onClick={() => {
              setPlan(null);
              setCopy(null);
            }}
          >
            <X aria-hidden /> {plan.rows.length ? "Cancelar" : "Fechar"}
          </BigButton>
        </div>
      ) : null}

      {msg ? msg.ok ? <Success>{msg.t}</Success> : <ErrorBox>{msg.t}</ErrorBox> : null}
      {undo?.fresh.length ? (
        <BigButton variant="outline" loading={busy === "desfazer"} onClick={() => void back()}>
          <Undo2 aria-hidden /> Pessoa errada? Desfazer
        </BigButton>
      ) : null}
      <p className="text-base text-muted-foreground">
        O arquivo é lido no próprio celular e não é enviado. Pode repetir quando quiser: nada entra
        duas vezes. O caminho contrário, do Cuidar+ para o Samsung Health, não existe no navegador.
      </p>
    </section>
  );
}
