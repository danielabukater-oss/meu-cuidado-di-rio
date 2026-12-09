import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import {
  CalendarDays,
  Plus,
  MapPin,
  CalendarPlus,
  FileText,
  Trash2,
  Printer,
  Share2,
} from "lucide-react";
import { BigButton, ErrorBox, Field, Screen, bigBtn } from "@/components/big-ui";
import { DataState } from "@/components/data-state";
import { useList, useSave } from "@/lib/db";
import { logEvent } from "@/lib/logger";
import { buildIcs, downloadIcs } from "@/lib/phone-links";
import { profileQuery } from "@/lib/profile";
import { groupsForDay } from "@/lib/med-schedule";
import { useMeds } from "@/lib/meds-data";
import { VITAL_LABEL, type VitalReading } from "@/lib/native-health";

export const Route = createFileRoute("/_authenticated/consultas")({
  validateSearch: z.object({
    v: z.enum(["lista", "nova", "resumo"]).optional(),
    id: z.string().optional(),
  }),
  head: () => ({ meta: [{ title: "Minhas consultas — Cuidar+" }] }),
  component: Consultas,
});

type Appt = {
  id: string;
  doctor: string;
  specialty: string | null;
  place: string | null;
  starts_at: string;
  questions: string[];
  notes: string | null;
};
type SymptomRow = { id: string; symptom: string; intensity: number | null; logged_at: string };

const fmt = (d: string) =>
  new Date(d).toLocaleString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });

function Consultas() {
  const s = Route.useSearch();
  if (s.v === "nova") return <Nova />;
  if (s.v === "resumo" && s.id) return <Resumo id={s.id} />;
  return <Lista />;
}

function Lista() {
  const q = useList<Appt>("appointments", { order: "starts_at", ascending: true });
  const { remove } = useSave("appointments");
  const now = Date.now();
  const next = (q.data ?? []).filter((a) => new Date(a.starts_at).getTime() >= now - 3 * 3600000);
  const past = (q.data ?? [])
    .filter((a) => new Date(a.starts_at).getTime() < now - 3 * 3600000)
    .reverse();
  const card = (a: Appt, future: boolean) => (
    <li key={a.id} className="space-y-2 rounded-2xl border-2 bg-card p-4">
      <p className="text-2xl font-bold">
        {a.doctor}
        {a.specialty ? ` — ${a.specialty}` : ""}
      </p>
      <p className="text-xl first-letter:uppercase">{fmt(a.starts_at)}</p>
      {a.place ? (
        <a
          className="text-lg underline"
          href={`https://maps.google.com/?q=${encodeURIComponent(a.place)}`}
          target="_blank"
          rel="noreferrer"
        >
          <MapPin className="mr-1 inline size-5" aria-hidden />
          {a.place}
        </a>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        {future ? (
          <BigButton
            variant="outline"
            onClick={() =>
              downloadIcs(
                "consulta",
                buildIcs([
                  {
                    uid: `consulta-${a.id}`,
                    title: `Consulta: ${a.doctor}`,
                    ...(a.place ? { location: a.place } : {}),
                    start: new Date(a.starts_at),
                    durationMin: 60,
                    alarmsMin: [1440, 120],
                  },
                ]),
              )
            }
          >
            <CalendarPlus aria-hidden /> No celular
          </BigButton>
        ) : null}
        <Link to="/consultas" search={{ v: "resumo", id: a.id }} className={bigBtn("secondary")}>
          <FileText aria-hidden /> Resumo
        </Link>
        <BigButton
          variant="outline"
          onClick={() => confirm("Apagar esta consulta?") && void remove.mutateAsync(a.id)}
        >
          <Trash2 aria-hidden /> Apagar
        </BigButton>
      </div>
    </li>
  );
  return (
    <Screen title="Minhas consultas" back mod="consultas" icon={CalendarDays}>
      <DataState q={q}>
        <div className="space-y-5">
          {next.length ? (
            <ul className="space-y-3">{next.map((a) => card(a, true))}</ul>
          ) : (
            <p className="text-xl">Nenhuma consulta marcada.</p>
          )}
          <Link to="/consultas" search={{ v: "nova" }} className={bigBtn("primary")}>
            <Plus aria-hidden /> Marcar consulta
          </Link>
          {past.length ? (
            <>
              <h2 className="text-2xl font-bold">Consultas que já passaram</h2>
              <ul className="space-y-3">{past.slice(0, 10).map((a) => card(a, false))}</ul>
            </>
          ) : null}
        </div>
      </DataState>
    </Screen>
  );
}

const QUESTIONS = [
  "Posso parar algum remédio?",
  "Esse remédio tem efeito colateral?",
  "Preciso fazer algum exame?",
  "Posso fazer exercício?",
  "O que posso comer?",
  "Quando volto aqui?",
];

function Nova() {
  const { save } = useSave("appointments");
  const nav = Route.useNavigate();
  const [qs, setQs] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const doctor = String(f.get("doctor") ?? "").trim();
    const date = String(f.get("date") ?? "");
    const time = String(f.get("time") ?? "");
    if (!doctor || !date || !time) return setErr("Preencha médico, dia e horário.");
    try {
      await save.mutateAsync({
        doctor,
        specialty: String(f.get("specialty") ?? "").trim() || null,
        place: String(f.get("place") ?? "").trim() || null,
        starts_at: new Date(`${date}T${time}`).toISOString(),
        questions: qs,
      });
      void logEvent("info", "Ação: consulta marcada");
      void nav({ search: { v: "lista" } });
    } catch {
      setErr("Não consegui salvar. Tente de novo.");
    }
  };
  return (
    <Screen title="Marcar consulta" back mod="consultas" icon={CalendarDays}>
      <p className="mb-4 text-lg">Para o familiar preencher.</p>
      <form onSubmit={(e) => void submit(e)} className="space-y-5" noValidate>
        <Field id="doctor" name="doctor" label="Médico ou clínica" />
        <Field id="specialty" name="specialty" label="Especialidade (opcional)" />
        <div className="grid grid-cols-2 gap-3">
          <Field id="date" name="date" type="date" label="Dia" />
          <Field id="time" name="time" type="time" label="Horário" />
        </div>
        <Field id="place" name="place" label="Endereço (opcional)" />
        <fieldset className="space-y-2">
          <legend className="text-lg font-bold">Perguntas para o médico</legend>
          {QUESTIONS.map((q) => (
            <button
              type="button"
              key={q}
              aria-pressed={qs.includes(q)}
              onClick={() => setQs(qs.includes(q) ? qs.filter((x) => x !== q) : [...qs, q])}
              className={`press min-h-14 w-full rounded-xl border-2 px-3 text-left text-lg font-bold ${qs.includes(q) ? "mod-solid mod-edge" : "bg-card"}`}
            >
              {q}
            </button>
          ))}
        </fieldset>
        {err ? <ErrorBox>{err}</ErrorBox> : null}
        <BigButton type="submit" loading={save.isPending}>
          Salvar consulta
        </BigButton>
      </form>
    </Screen>
  );
}

/** Resumo para levar ao médico: imprimir ou salvar em PDF pelo celular, ou compartilhar. */
function Resumo({ id }: { id: string }) {
  const appts = useList<Appt>("appointments", {});
  const sym = useList<SymptomRow>("symptom_logs", { order: "logged_at", limit: 200 });
  const vit = useList<VitalReading & { id: string }>("vital_signs", {
    order: "medido_em",
    limit: 200,
  });
  const { medications, logs, meds } = useMeds(30);
  const { data: p } = useQuery(profileQuery);
  const a = appts.data?.find((x) => x.id === id);
  const since = Date.now() - 30 * 86400000;
  const s30 = (sym.data ?? []).filter(
    (s) => new Date(s.logged_at).getTime() > since && s.symptom !== "Estou bem",
  );
  const counts = s30.reduce<Record<string, { n: number; max: number }>>((acc, s) => {
    const c = acc[s.symptom] ?? { n: 0, max: 0 };
    return { ...acc, [s.symptom]: { n: c.n + 1, max: Math.max(c.max, s.intensity ?? 0) } };
  }, {});
  const days = [...Array(30)].map((_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - i);
    return d;
  });
  const items = days.flatMap((d) => groupsForDay(medications, d, logs).flatMap((g) => g.items));
  const adesao = items.length
    ? Math.round((items.filter((i) => i.status === "taken").length / items.length) * 100)
    : null;
  const lastVitals = Object.values(
    (vit.data ?? []).reduce<Record<string, VitalReading>>(
      (acc, r) => (acc[r.tipo] ? acc : { ...acc, [r.tipo]: r }),
      {},
    ),
  );
  const text = [
    `Resumo para consulta — ${p?.full_name ?? ""}`,
    a ? `Consulta: ${a.doctor}${a.specialty ? ` (${a.specialty})` : ""}, ${fmt(a.starts_at)}` : "",
    "",
    "Remédios em uso:",
    ...medications.map(
      (m) => `- ${m.name} ${m.dosage}, ${m.pills} por vez (${m.times.join(", ")})`,
    ),
    adesao != null ? `Tomou ${adesao}% das doses nos últimos 30 dias.` : "",
    "",
    "Sintomas nos últimos 30 dias:",
    ...(Object.entries(counts).length
      ? Object.entries(counts).map(([k, v]) => `- ${k}: ${v.n} vez(es), mais forte ${v.max}/10`)
      : ["- nenhum anotado"]),
    "",
    "Últimas medições:",
    ...lastVitals.map(
      (r) =>
        `- ${VITAL_LABEL[r.tipo]}: ${r.valor}${r.valor2 != null ? `/${r.valor2}` : ""} ${r.unidade}`,
    ),
    "",
    "Perguntas:",
    ...(a?.questions ?? []).map((q) => `- ${q}`),
  ]
    .filter((l) => l !== undefined)
    .join("\n");

  return (
    <Screen title="Resumo para o médico" back mod="consultas" icon={FileText}>
      <DataState
        q={{ isLoading: appts.isLoading || meds.isLoading, error: appts.error ?? meds.error }}
      >
        <pre className="whitespace-pre-wrap rounded-2xl border-2 bg-card p-4 font-sans text-lg leading-relaxed print:border-0">
          {text}
        </pre>
        <div className="mt-4 grid gap-3 print:hidden">
          <BigButton onClick={() => window.print()}>
            <Printer aria-hidden /> Imprimir ou salvar em PDF
          </BigButton>
          {"share" in navigator ? (
            <BigButton
              variant="outline"
              onClick={() =>
                void navigator.share({ title: "Resumo para consulta", text }).catch(() => undefined)
              }
            >
              <Share2 aria-hidden /> Compartilhar
            </BigButton>
          ) : null}
        </div>
      </DataState>
    </Screen>
  );
}
