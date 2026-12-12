import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { FileSpreadsheet, FileText, MessageCircle, Stethoscope } from "lucide-react";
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
import { DataState } from "@/components/data-state";
import { useList } from "@/lib/db";
import { useMeds } from "@/lib/meds-data";
import { normalizeRows } from "@/lib/symptom-report";
import { profileQuery } from "@/lib/profile";
import { logEvent } from "@/lib/logger";
import { addDays, dayKey } from "@/lib/med-schedule";
import { PeriodFold } from "@/components/report-filters";
import { spanDays } from "@/lib/report-period";
import type { Appt } from "@/lib/appointments";
import {
  activitiesReport,
  apptsReport,
  familyReport,
  fileBase,
  healthReport,
  medsReport,
  reportPdf,
  reportXlsx,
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
import { MIME, downloadBytes, shareFile, shareToWhatsApp } from "@/lib/share-file";

/**
 * Relatório de uma parte do app: período (7 a 90 dias ou datas escolhidas), resumo,
 * gráficos e os botões de enviar ao médico, WhatsApp, PDF e Excel.
 */
export function AreaReport({ area }: { area: AreaKey }) {
  const today = dayKey(new Date());
  const [from, setFrom] = useState(addDays(today, -29));
  const [to, setTo] = useState(today);
  const picker =
    area !== "familia" ? (
      <section className="space-y-2 rounded-2xl border-2 bg-card p-3" aria-label="Filtros">
        <PeriodFold
          from={from}
          to={to}
          today={today}
          onChange={(f, t) => {
            setFrom(f);
            setTo(t);
          }}
        />
      </section>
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
    limit: 2000,
    filters: sinceFilter("logged_at", days),
  });
  const vit = useList<VitalRep & { id: string }>("vital_signs", {
    order: "medido_em",
    limit: 2000,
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

function ApptsArea({ days, until, extra }: { days: number; until?: string | undefined } & Extra) {
  const q = useList<Appt>("appointments", { order: "starts_at", ascending: true });
  return (
    <DataState q={q}>
      <ReportView
        report={apptsReport(upTo(q.data ?? [], until), days, endAt(until))}
        extra={extra}
      />
    </DataState>
  );
}

function ActsArea({ days, until, extra }: { days: number; until?: string | undefined } & Extra) {
  const q = useList<ActivityRep & { id: string }>("activities", { order: "starts_at" });
  return (
    <DataState q={q}>
      <ReportView
        report={activitiesReport(upTo(q.data ?? [], until), days, endAt(until))}
        extra={extra}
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
  const { data: p } = useQuery(profileQuery);
  const person = p?.full_name ?? undefined;
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const base = fileBase(report, person);

  const run = async (what: "pdf" | "xlsx" | "whats" | "medico") => {
    setBusy(true);
    setMsg(null);
    try {
      const pdf = what !== "xlsx";
      const bytes = pdf ? reportPdf(report, person) : reportXlsx(report, person);
      const name = `${base}.${pdf ? "pdf" : "xlsx"}`;
      const mime = pdf ? MIME.pdf : MIME.xlsx;
      if (what === "medico") {
        const r = await shareFile(
          bytes,
          name,
          mime,
          `${report.title}${person ? ` — ${person}` : ""}`,
          `Olá, doutor(a). Segue o ${report.title.toLowerCase()} (${report.period}), feito no Cuidar+.\n\n${whatsappText(report, person)}`,
        );
        if (r === "fallback")
          setMsg({ ok: true, t: "O PDF foi baixado. Anexe o arquivo no e-mail para o médico." });
        else if (r === "shared") setMsg({ ok: true, t: "Pronto! Escolha como enviar ao médico." });
      } else if (what === "whats") {
        const r = await shareToWhatsApp(bytes, name, mime, whatsappText(report, person));
        if (r === "fallback")
          setMsg({
            ok: true,
            t: "O PDF foi baixado. No WhatsApp, toque no clipe e anexe o arquivo.",
          });
        else if (r === "shared") setMsg({ ok: true, t: "Pronto! Escolha a conversa no WhatsApp." });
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

  return (
    <div className="space-y-5">
      <div className="grid gap-3">
        <BigButton variant="primary" loading={busy} onClick={() => void run("medico")}>
          <Stethoscope aria-hidden /> Enviar para o médico
        </BigButton>
        <div className="grid grid-cols-2 gap-3">
          <BigButton variant="outline" disabled={busy} onClick={() => void run("pdf")}>
            <FileText aria-hidden /> Gerar PDF
          </BigButton>
          <BigButton variant="outline" disabled={busy} onClick={() => void run("xlsx")}>
            <FileSpreadsheet aria-hidden /> Exportar Excel
          </BigButton>
        </div>
        <BigButton variant="secondary" disabled={busy} onClick={() => void run("whats")}>
          <MessageCircle aria-hidden /> Compartilhar pelo WhatsApp
        </BigButton>
        {msg ? msg.ok ? <Success>{msg.t}</Success> : <ErrorBox>{msg.t}</ErrorBox> : null}
      </div>

      {extra}

      <section className="mod-tint space-y-2 rounded-2xl border-2 mod-edge p-4">
        <h2 className="text-2xl font-bold">{report.title}</h2>
        <p className="text-base text-muted-foreground">{report.period}</p>
        <ul className="list-disc space-y-1 pl-6 text-lg">
          {report.summary.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </section>

      {children}

      {report.charts.map((c) => (
        <ChartCard key={c.title} chart={c} />
      ))}
    </div>
  );
}

export function ChartCard({ chart }: { chart: Chart }) {
  const items = chart.items;
  const has = items.some((i) => i.value > 0);
  const fmt = (v: unknown) =>
    typeof v === "number" && v > 0
      ? `${Number.isInteger(v) ? v : v.toFixed(1).replace(".", ",")}${chart.unit ?? ""}`
      : "";
  return (
    <section className="space-y-2 rounded-2xl border-2 bg-card p-3">
      <h3 className="text-xl font-bold">{chart.title}</h3>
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
            .sort((a, b) => b.value - a.value)
            .map((i) => {
              const max = Math.max(...items.map((x) => x.value), 1);
              return (
                <li
                  key={i.label}
                  className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-2 text-lg"
                >
                  <span className="truncate font-bold">{i.label}</span>
                  <span className="h-5 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <span
                      className="mod-solid block h-full"
                      style={{ width: `${(i.value / max) * 100}%` }}
                    />
                  </span>
                  <span className="w-14 text-right">{fmt(i.value) || "0"}</span>
                </li>
              );
            })}
        </ul>
      )}
    </section>
  );
}
