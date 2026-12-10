import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { BarChart3, FileSpreadsheet, FileText, MessageCircle } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";
import { BigButton, ErrorBox, Screen, Success } from "@/components/big-ui";
import { DataState } from "@/components/data-state";
import { useList } from "@/lib/db";
import { useMeds } from "@/lib/meds-data";
import { profileQuery } from "@/lib/profile";
import { logEvent } from "@/lib/logger";
import { dayKey } from "@/lib/med-schedule";
import type { Appt } from "@/lib/appointments";
import {
  AREAS,
  PERIODS,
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
import { MIME, downloadBytes, shareToWhatsApp } from "@/lib/share-file";

export const Route = createFileRoute("/_authenticated/relatorios")({
  validateSearch: z.object({
    p: z.enum(["remedios", "como", "consultas", "atividades", "familia"]).optional(),
    d: z.number().optional(),
  }),
  head: () => ({ meta: [{ title: "Relatórios e gráficos — Cuidar+" }] }),
  component: Relatorios,
});

const MOD: Record<AreaKey, "remedios" | "como" | "consultas" | "atividades" | "familia"> = {
  remedios: "remedios",
  como: "como",
  consultas: "consultas",
  atividades: "atividades",
  familia: "familia",
};

function Relatorios() {
  const s = Route.useSearch();
  const area: AreaKey = s.p ?? "remedios";
  const days = PERIODS.some((p) => p.days === s.d) ? (s.d ?? 30) : 30;
  const chip = (on: boolean) =>
    `press min-h-14 rounded-xl border-2 px-2 text-lg font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;
  return (
    <Screen title="Relatórios e gráficos" back mod={MOD[area]} icon={BarChart3}>
      <nav aria-label="Escolha a parte" className="mb-4 grid grid-cols-2 gap-2">
        {AREAS.map((a) => (
          <Link
            key={a.key}
            to="/relatorios"
            search={{ p: a.key, d: days }}
            aria-current={a.key === area ? "page" : undefined}
            className={`${chip(a.key === area)} flex items-center justify-center`}
          >
            {a.title}
          </Link>
        ))}
      </nav>
      {area !== "familia" ? (
        <nav aria-label="Período" className="mb-5 grid grid-cols-4 gap-2">
          {PERIODS.map((p) => (
            <Link
              key={p.days}
              to="/relatorios"
              search={{ p: area, d: p.days }}
              aria-current={p.days === days ? "page" : undefined}
              className={`${chip(p.days === days)} flex items-center justify-center text-base`}
            >
              {p.label}
            </Link>
          ))}
        </nav>
      ) : null}
      {area === "remedios" ? <MedsArea days={days} /> : null}
      {area === "como" ? <HealthArea days={days} /> : null}
      {area === "consultas" ? <ApptsArea days={days} /> : null}
      {area === "atividades" ? <ActsArea days={days} /> : null}
      {area === "familia" ? <FamilyArea /> : null}
    </Screen>
  );
}

const sinceFilter = (col: string, days: number) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return [{ col, op: "gte" as const, val: `${dayKey(d)}T00:00` }];
};

function MedsArea({ days }: { days: number }) {
  const { meds, doses, medications, logs } = useMeds(days);
  return (
    <DataState
      q={{ isLoading: meds.isLoading || doses.isLoading, error: meds.error ?? doses.error }}
    >
      <ReportView report={medsReport(medications, logs, days)} />
    </DataState>
  );
}

function HealthArea({ days }: { days: number }) {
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
      <ReportView report={healthReport(sym.data ?? [], vit.data ?? [], days)} />
    </DataState>
  );
}

function ApptsArea({ days }: { days: number }) {
  const q = useList<Appt>("appointments", { order: "starts_at", ascending: true });
  return (
    <DataState q={q}>
      <ReportView report={apptsReport(q.data ?? [], days)} />
    </DataState>
  );
}

function ActsArea({ days }: { days: number }) {
  const q = useList<ActivityRep & { id: string }>("activities", { order: "starts_at" });
  return (
    <DataState q={q}>
      <ReportView report={activitiesReport(q.data ?? [], days)} />
    </DataState>
  );
}

function FamilyArea() {
  const c = useList<ContactRep & { id: string }>("emergency_contacts", {
    order: "priority",
    ascending: true,
  });
  const l = useList<CareLinkRep & { id: string }>("care_links", {});
  // Quem acompanha é opcional: se a tabela não carregar, o relatório sai só com os contatos.
  return (
    <DataState q={c}>
      <ReportView report={familyReport(c.data ?? [], l.data ?? [])} />
    </DataState>
  );
}

/** Resumo + gráficos + botões de PDF, Excel e WhatsApp. */
export function ReportView({ report }: { report: Report }) {
  const { data: p } = useQuery(profileQuery);
  const person = p?.full_name ?? undefined;
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const base = fileBase(report, person);

  const run = async (what: "pdf" | "xlsx" | "whats") => {
    setBusy(true);
    setMsg(null);
    try {
      const pdf = what !== "xlsx";
      const bytes = pdf ? reportPdf(report, person) : reportXlsx(report, person);
      const name = `${base}.${pdf ? "pdf" : "xlsx"}`;
      const mime = pdf ? MIME.pdf : MIME.xlsx;
      if (what === "whats") {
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
      <section className="mod-tint space-y-2 rounded-2xl border-2 mod-edge p-4">
        <h2 className="text-2xl font-bold">{report.title}</h2>
        <p className="text-base text-muted-foreground">{report.period}</p>
        <ul className="list-disc space-y-1 pl-6 text-lg">
          {report.summary.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </section>

      <div className="grid gap-3">
        <BigButton variant="primary" loading={busy} onClick={() => void run("whats")}>
          <MessageCircle aria-hidden /> Enviar no WhatsApp (PDF)
        </BigButton>
        <div className="grid grid-cols-2 gap-3">
          <BigButton variant="outline" disabled={busy} onClick={() => void run("pdf")}>
            <FileText aria-hidden /> PDF
          </BigButton>
          <BigButton variant="outline" disabled={busy} onClick={() => void run("xlsx")}>
            <FileSpreadsheet aria-hidden /> Excel
          </BigButton>
        </div>
        {msg ? msg.ok ? <Success>{msg.t}</Success> : <ErrorBox>{msg.t}</ErrorBox> : null}
      </div>

      {report.charts.map((c) => (
        <ChartCard key={c.title} chart={c} />
      ))}
    </div>
  );
}

function ChartCard({ chart }: { chart: Chart }) {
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
