import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { FileSpreadsheet, FileText, MessageCircle } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";
import { BigButton, ErrorBox, Success } from "@/components/big-ui";
import { More, useFirst } from "@/components/compact";
import { DataState } from "@/components/data-state";
import { useList } from "@/lib/db";
import { useMeds } from "@/lib/meds-data";
import { normalizeRows } from "@/lib/symptom-report";
import { titularQuery } from "@/lib/profile";
import { useActivePerson } from "@/lib/person-data";
import { logEvent } from "@/lib/logger";
import { addDays, dayKey } from "@/lib/med-schedule";
import { ChoiceFold, FilterBy, PeriodFold } from "@/components/report-filters";
import { doctorKey, fmtMoney } from "@/lib/appointments";
import { doctorChips, filterDoctors, specialtyGroups } from "@/lib/appt-history";
import type { Doctor } from "@/lib/doctors";
import { actOf, parseActPlace } from "@/lib/activities";
import { spanDays } from "@/lib/report-period";
import type { Appt } from "@/lib/appointments";
import type { VaccineRow } from "@/lib/vaccines";
import {
  activitiesReport,
  apptsReport,
  familyReport,
  fileBase,
  healthReport,
  medsReport,
  reportPdf,
  reportXlsx,
  vaccinesReport,
  whatsappText,
  type ActivityRep,
  type AreaKey,
  type CareLinkRep,
  type Chart,
  type ContactRep,
  type Report,
  type SymptomRep,
  type VitalRep,
} from "@/lib/reports";
import { MIME, downloadBytes, sharePending, shareToWhatsApp } from "@/lib/share-file";

/**
 * Relatório de uma parte do app: período (7 a 90 dias ou datas escolhidas), resumo,
 * gráficos e os botões de enviar ao médico, WhatsApp, PDF e Excel.
 */
export function AreaReport({
  area,
  range,
}: {
  area: AreaKey;
  range?: { from: string; to: string };
}) {
  const today = dayKey(new Date());
  const [from, setFrom] = useState(range?.from ?? addDays(today, -29));
  const [to, setTo] = useState(range?.to ?? today);
  const picker =
    area !== "familia" && !range ? (
      <PeriodFold
        from={from}
        to={to}
        today={today}
        onChange={(f, t) => {
          setFrom(f);
          setTo(t);
        }}
      />
    ) : null;
  return (
    <AreaData
      area={area}
      days={spanDays(from, to)}
      until={to < today ? to : undefined}
      extra={picker}
    />
  );
}

/** Carrega os dados da parte e mostra o relatório. */
export function AreaData({
  area,
  days,
  until,
  extra,
}: {
  area: AreaKey;
  days: number;
  /** Último dia do período (AAAA-MM-DD), quando não termina hoje. */
  until?: string | undefined;
  /** Aparece logo abaixo dos botões (ex.: escolha do período). */
  extra?: ReactNode;
}) {
  if (area === "remedios") return <MedsArea days={days} extra={extra} />;
  if (area === "como") return <HealthArea days={days} extra={extra} />;
  if (area === "consultas") return <ApptsArea days={days} until={until} extra={extra} />;
  if (area === "vacinas") return <VaccinesArea days={days} until={until} extra={extra} />;
  if (area === "atividades") return <ActsArea days={days} until={until} extra={extra} />;
  return <FamilyArea extra={extra} />;
}

/** Fim do período: agora, ou o fim do dia escolhido em "Até". */
const endAt = (until?: string) => (until ? new Date(`${until}T23:59:59`) : new Date());
const upTo = <T extends { starts_at: string }>(xs: T[], until?: string) =>
  until ? xs.filter((x) => new Date(x.starts_at) <= endAt(until)) : xs;

type Extra = { extra?: ReactNode };

const sinceFilter = (col: string, days: number) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return [{ col, op: "gte" as const, val: `${dayKey(d)}T00:00` }];
};

function MedsArea({ days, extra }: { days: number } & Extra) {
  const { meds, doses, medications, logs } = useMeds(days);
  return (
    <DataState
      q={{ isLoading: meds.isLoading || doses.isLoading, error: meds.error ?? doses.error }}
    >
      <ReportView report={medsReport(medications, logs, days)} extra={extra} />
    </DataState>
  );
}

function HealthArea({ days, extra }: { days: number } & Extra) {
  const sym = useList<SymptomRep & { id: string }>("symptom_logs", {
    order: "logged_at",
    all: true,
    filters: sinceFilter("logged_at", days),
  });
  const vit = useList<VitalRep & { id: string }>("vital_signs", {
    order: "medido_em",
    all: true,
    filters: sinceFilter("medido_em", days),
  });
  return (
    <DataState q={{ isLoading: sym.isLoading || vit.isLoading, error: sym.error ?? vit.error }}>
      <ReportView
        report={healthReport(normalizeRows(sym.data ?? []), vit.data ?? [], days)}
        extra={extra}
      />
    </DataState>
  );
}

type ApptFocus = "especialidade" | "medico";

function ApptsArea({ days, until, extra }: { days: number; until?: string | undefined } & Extra) {
  const q = useList<Appt>("appointments", { order: "starts_at", ascending: true });
  const saved = useList<Doctor & { id: string }>("doctors", { order: "name", ascending: true });
  const [focus, setFocus] = useState<ApptFocus[]>([]);
  const [docs, setDocs] = useState<string[]>([]);
  const [specs, setSpecs] = useState<string[]>([]);
  const raw = q.data ?? [];
  const groups = specialtyGroups(raw, saved.data ?? []);
  // Consulta sem especialidade escrita: vale a do cadastro do médico.
  const specOf = new Map(
    groups.flatMap((g) => (g.key === "sem" ? [] : g.doctors.map((d) => [d, g.label] as const))),
  );
  const all = raw.map((a) =>
    a.specialty ? a : { ...a, specialty: specOf.get(doctorKey(a.doctor)) ?? null },
  );
  const ofSpecs = specs.length
    ? filterDoctors(
        all,
        groups.filter((g) => specs.includes(g.key)).flatMap((g) => g.doctors),
      )
    : all;
  const list = filterDoctors(ofSpecs, docs);
  const filters = (
    <>
      <section className="space-y-2 rounded-2xl border-2 bg-card p-3" aria-label="Filtros">
        {extra}
        <FilterBy<ApptFocus>
          options={[
            { key: "especialidade", label: "Especialidade" },
            { key: "medico", label: "Médico" },
          ]}
          active={focus}
          onChange={(next, removed) => {
            setFocus(next);
            if (removed === "medico") setDocs([]);
            if (removed === "especialidade") setSpecs([]);
          }}
        />
        {focus.includes("especialidade") ? (
          <ChoiceFold
            title="Especialidade"
            all="Todas"
            options={groups.map((g) => ({ value: g.key, label: `${g.label} (${g.n})` }))}
            value={specs}
            onChange={(v) => {
              setSpecs(v);
              // Médico de outra especialidade não fica escolhido escondido.
              setDocs([]);
            }}
          />
        ) : null}
        {focus.includes("medico") ? (
          <ChoiceFold
            title="Médico"
            all="Todos"
            options={doctorChips(ofSpecs).map((d) => ({ value: d.key, label: d.label }))}
            value={docs}
            onChange={setDocs}
          />
        ) : null}
      </section>
    </>
  );
  return (
    <DataState q={q}>
      <ReportView report={apptsReport(upTo(list, until), days, endAt(until))} extra={filters} />
    </DataState>
  );
}

function VaccinesArea({
  days,
  until,
  extra,
}: { days: number; until?: string | undefined } & Extra) {
  const q = useList<VaccineRow>("vaccines", { order: "taken_on", ascending: false, limit: 500 });
  const person = useActivePerson();
  const me = useQuery(titularQuery());
  const birth = (person ? person.birth_date : me.data?.birth_date) ?? null;
  return (
    <DataState q={{ isLoading: q.isLoading || (!person && me.isLoading), error: q.error }}>
      <ReportView
        report={vaccinesReport(q.data ?? [], days, endAt(until), birth, dayKey(new Date()))}
        extra={extra}
      />
    </DataState>
  );
}

type ActFocus = "atividade" | "intensidade";

function ActsArea({ days, until, extra }: { days: number; until?: string | undefined } & Extra) {
  const q = useList<ActivityRep & { id: string }>("activities", { order: "starts_at" });
  const [focus, setFocus] = useState<ActFocus[]>([]);
  const [kinds, setKinds] = useState<string[]>([]);
  const [ints, setInts] = useState<string[]>([]);
  const raw = q.data ?? [];
  const list = raw.filter(
    (a) =>
      (!kinds.length || kinds.includes(a.kind)) &&
      (!ints.length || ints.includes(parseActPlace(a.place).after?.intensity ?? "")),
  );
  const filters = (
    <section className="space-y-2 rounded-2xl border-2 bg-card p-3" aria-label="Filtros">
      {extra}
      <FilterBy<ActFocus>
        options={[
          { key: "atividade", label: "Exercício" },
          { key: "intensidade", label: "Intensidade" },
        ]}
        active={focus}
        onChange={(next, removed) => {
          setFocus(next);
          if (removed === "atividade") setKinds([]);
          if (removed === "intensidade") setInts([]);
        }}
      />
      {focus.includes("atividade") ? (
        <ChoiceFold
          title="Exercício"
          all="Todos"
          options={[...new Set(raw.map((a) => a.kind))].map((k) => ({
            value: k,
            label: `${actOf(k).e} ${actOf(k).t}`,
          }))}
          value={kinds}
          onChange={setKinds}
        />
      ) : null}
      {focus.includes("intensidade") ? (
        <ChoiceFold
          title="Intensidade"
          all="Todas"
          options={[
            { value: "leve", label: "Leve" },
            { value: "moderada", label: "Médio" },
            { value: "forte", label: "Forte" },
          ]}
          value={ints}
          onChange={setInts}
        />
      ) : null}
    </section>
  );
  return (
    <DataState q={q}>
      <ReportView
        report={activitiesReport(upTo(list, until), days, endAt(until))}
        extra={filters}
      />
    </DataState>
  );
}

function FamilyArea({ extra }: Extra) {
  const c = useList<ContactRep & { id: string }>("emergency_contacts", {
    order: "priority",
    ascending: true,
  });
  const l = useList<CareLinkRep & { id: string }>("care_links", {});
  // Quem acompanha é opcional: se a tabela não carregar, o relatório sai só com os contatos.
  return (
    <DataState q={c}>
      <ReportView report={familyReport(c.data ?? [], l.data ?? [])} extra={extra} />
    </DataState>
  );
}

/** Resumo + gráficos + botões de PDF, Excel e WhatsApp. */
export function ReportView({
  report,
  extra,
  children,
}: { report: Report; children?: ReactNode } & Extra) {
  const { data: p } = useQuery(titularQuery());
  const who = useActivePerson();
  const person = who?.name ?? p?.full_name ?? undefined;
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // PDF pronto esperando mais um toque para abrir o WhatsApp.
  const [tap, setTap] = useState(false);
  const [first, more] = useFirst(report.summary, 5);
  const base = fileBase(report, person);

  const run = async (what: "pdf" | "xlsx" | "whats") => {
    setBusy(true);
    setMsg(null);
    setTap(false);
    try {
      const pdf = what !== "xlsx";
      const bytes = pdf ? reportPdf(report, person) : reportXlsx(report, person);
      const name = `${base}.${pdf ? "pdf" : "xlsx"}`;
      const mime = pdf ? MIME.pdf : MIME.xlsx;
      if (what === "whats") {
        const r = await shareToWhatsApp(bytes, name, mime, whatsappText(report, person));
        setTap(r === "tap");
        if (r === "fallback")
          setMsg({
            ok: true,
            t: "O PDF foi baixado. No WhatsApp, toque no clipe e anexe o arquivo.",
          });
        else if (r === "shared")
          setMsg({
            ok: true,
            t: "Pronto! O PDF foi para a lista. Escolha o WhatsApp e a conversa.",
          });
        else if (r === "tap")
          setMsg({ ok: true, t: "O PDF está pronto. Toque em “Enviar o PDF agora”." });
      } else {
        downloadBytes(bytes, name, mime);
        setMsg({ ok: true, t: `Arquivo ${pdf ? "PDF" : "Excel"} salvo no celular.` });
      }
      void logEvent("info", "Ação: relatório gerado", {
        extra: { parte: report.area, tipo: what },
      });
    } catch {
      setMsg({ ok: false, t: "Não consegui gerar o arquivo. Tente de novo." });
    } finally {
      setBusy(false);
    }
  };

  const card = (c: Chart) => <ChartCard key={c.title} chart={c} />;
  const onScreen = report.charts.filter((c) => !c.pdfOnly);
  const opened = onScreen.filter((c) => c.open).map(card);
  const charts = onScreen.filter((c) => !c.open).map(card);
  const small = "min-h-14 flex-col gap-0 px-1 text-base";
  return (
    <div className="space-y-3">
      <div className="grid gap-2">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(6rem,1fr))] gap-2">
          <BigButton
            variant="outline"
            className={small}
            aria-label="Gerar PDF"
            disabled={busy}
            onClick={() => void run("pdf")}
          >
            <FileText aria-hidden /> PDF
          </BigButton>
          <BigButton
            variant="outline"
            className={small}
            aria-label="Exportar Excel"
            disabled={busy}
            onClick={() => void run("xlsx")}
          >
            <FileSpreadsheet aria-hidden /> Excel
          </BigButton>
          <BigButton
            variant="whatsapp"
            className={small}
            aria-label="Compartilhar pelo WhatsApp"
            loading={busy}
            onClick={() => void run("whats")}
          >
            <MessageCircle aria-hidden /> WhatsApp
          </BigButton>
        </div>
        {msg ? msg.ok ? <Success>{msg.t}</Success> : <ErrorBox>{msg.t}</ErrorBox> : null}
        {tap ? (
          <BigButton
            variant="whatsapp"
            onClick={() =>
              void sharePending().then((r) => {
                setTap(r === "tap");
                if (r === "shared")
                  setMsg({ ok: true, t: "Pronto! Escolha o WhatsApp e a conversa." });
              })
            }
          >
            <MessageCircle aria-hidden /> Enviar o PDF agora
          </BigButton>
        ) : null}
      </div>

      {extra}

      <section className="mod-tint space-y-1 rounded-2xl border-2 mod-edge p-3">
        <h2 className="text-xl font-bold">{report.title}</h2>
        <p className="text-base text-muted-foreground">{report.period}</p>
        <ul className="list-disc space-y-1 pl-6 text-lg">
          {first.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        {more}
      </section>

      {children}

      {opened}
      {charts.length > 3 ? (
        <More title={`Gráficos (${charts.length})`} sub="Toque para ver">
          {charts}
        </More>
      ) : (
        charts
      )}
    </div>
  );
}

export function ChartCard({ chart }: { chart: Chart }) {
  const items = chart.items;
  const has = items.some((i) => i.value > 0);
  const fmt = (v: unknown) =>
    typeof v === "number" && v > 0
      ? chart.money
        ? fmtMoney(v)
        : `${Number.isInteger(v) ? v : v.toFixed(1).replace(".", ",")}${chart.unit ?? ""}`
      : "";
  // Resumo do gráfico fechado: o maior valor.
  const top = has ? items.reduce((a, b) => (b.value > a.value ? b : a)) : undefined;
  return (
    <More
      title={chart.title}
      sub={chart.open ? undefined : top ? `${top.label}: ${fmt(top.value)}` : "Ainda sem dados"}
      startOpen={!!chart.open}
    >
      {!has ? (
        <p className="text-lg text-muted-foreground">Ainda sem dados para este gráfico.</p>
      ) : chart.time ? (
        <div className="h-64" role="img" aria-label={`Gráfico: ${chart.title}`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={items} margin={{ top: 24, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="label" tick={{ fontSize: 13 }} interval="preserveStartEnd" />
              <YAxis tick={{ fontSize: 13 }} allowDecimals={false} />
              <Bar dataKey="value" fill="var(--mod)" radius={[6, 6, 0, 0]}>
                {items.length <= 12 ? (
                  <LabelList dataKey="value" position="top" formatter={fmt} fontSize={14} />
                ) : null}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <ul className="space-y-2" aria-label={chart.title}>
          {items
            .slice()
            .sort((a, b) => (chart.keep ? 0 : b.value - a.value))
            .map((i) => {
              const max = Math.max(...items.map((x) => x.value), 1);
              return (
                <li
                  key={i.label}
                  className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-2 text-lg"
                >
                  <span
                    className={`font-bold ${chart.money ? "break-words leading-tight" : "truncate"}`}
                  >
                    {i.label}
                  </span>
                  <span className="h-5 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <span
                      className="mod-solid block h-full"
                      style={{ width: `${(i.value / max) * 100}%` }}
                    />
                  </span>
                  <span className={`text-right ${chart.money ? "" : "w-14"}`}>
                    {fmt(i.value) || "0"}
                  </span>
                </li>
              );
            })}
        </ul>
      )}
    </More>
  );
}
