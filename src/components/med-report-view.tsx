import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  FileText,
  MessageCircle,
  Stethoscope,
} from "lucide-react";
import { BigButton, ErrorBox, Success } from "@/components/big-ui";
import { DataState } from "@/components/data-state";
import { DayCounts, FilterPanel, StateBadge, useNow, type Filters } from "@/components/med-ui";
import { logEvent } from "@/lib/logger";
import { profileQuery } from "@/lib/profile";
import { addDays, dayKey } from "@/lib/med-schedule";
import { useMedsRange } from "@/lib/meds-data";
import {
  answerText,
  brDate,
  brTime,
  buildDoses,
  byDay,
  dayTitle,
  filterDoses,
  fmtPct,
  summarize,
} from "@/lib/med-doses";
import {
  medReportFile,
  medReportPdf,
  medReportText,
  medReportXlsx,
  reportable,
  type MedReportInput,
} from "@/lib/med-report";
import { MIME, downloadBytes, shareFile, shareToWhatsApp } from "@/lib/share-file";

/** Relatório de remédios (filtros, resumo, cartões por dia e PDF/Excel/WhatsApp). */
export function MedReportView() {
  const now = useNow();
  const today = dayKey(now);
  const [f, setF] = useState<Filters>({
    from: addDays(today, -29),
    to: today,
    medIds: [],
    states: [],
  });
  const [more, setMore] = useState(true);
  const [openDays, setOpenDays] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const { data: p } = useQuery(profileQuery);
  const { meds, doses, allMedications, logs, rows } = useMedsRange(f.from, f.to);
  const list = useMemo(
    () =>
      filterDoses(reportable(buildDoses(allMedications, logs, f.from, f.to, now)), {
        medIds: f.medIds,
        states: f.states,
      }),
    [allMedications, logs, f, now],
  );
  const s = summarize(list);
  const input: MedReportInput = {
    person: p?.full_name ?? undefined,
    from: f.from,
    to: f.to,
    doses: list,
    medNames: rows.filter((r) => f.medIds.includes(r.id)).map((r) => r.name),
    states: f.states,
  };

  const run = async (what: "pdf" | "xlsx" | "whats" | "medico") => {
    setBusy(true);
    setMsg(null);
    try {
      const i = { ...input, now: new Date() };
      const pdf = what !== "xlsx";
      const bytes = pdf ? medReportPdf(i) : medReportXlsx(i);
      const name = medReportFile(i, pdf ? "pdf" : "xlsx");
      const mime = pdf ? MIME.pdf : MIME.xlsx;
      if (what === "medico") {
        const r = await shareFile(
          bytes,
          name,
          mime,
          `Relatório de medicamentos${i.person ? ` — ${i.person}` : ""}`,
          `Olá, doutor(a). Segue o relatório de uso dos medicamentos (${brDate(i.from)} a ${brDate(i.to)}), feito no Cuidar+.\n\n${medReportText(i)}`,
        );
        setMsg(
          r === "fallback"
            ? { ok: true, t: "O PDF foi baixado. Anexe o arquivo no e-mail para o médico." }
            : r === "shared"
              ? { ok: true, t: "Pronto! Escolha como enviar ao médico." }
              : null,
        );
      } else if (what === "whats") {
        const r = await shareToWhatsApp(bytes, name, mime, medReportText(i));
        setMsg(
          r === "fallback"
            ? { ok: true, t: "O PDF foi baixado. No WhatsApp, toque no clipe e anexe o arquivo." }
            : r === "shared"
              ? { ok: true, t: "Pronto! Escolha a conversa no WhatsApp." }
              : null,
        );
      } else {
        downloadBytes(bytes, name, mime);
        setMsg({ ok: true, t: `Arquivo ${pdf ? "PDF" : "Excel"} salvo no celular.` });
      }
      void logEvent("info", "Ação: relatório gerado", { extra: { parte: "remedios", tipo: what } });
    } catch {
      setMsg({ ok: false, t: "Não consegui gerar o arquivo. Tente de novo." });
    } finally {
      setBusy(false);
    }
  };

  const days = byDay(list);
  return (
    <DataState
      q={{ isLoading: meds.isLoading || doses.isLoading, error: meds.error ?? doses.error }}
    >
      <div className="space-y-4">
        <FilterPanel
          f={f}
          set={setF}
          meds={rows.map((r) => ({ id: r.id, name: r.name }))}
          today={today}
          periods={[
            { days: 7, label: "7 dias" },
            { days: 30, label: "30 dias" },
            { days: 90, label: "3 meses" },
          ]}
          open={more}
          onToggle={() => setMore(!more)}
        />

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
          <p className="text-base text-muted-foreground">
            Os arquivos usam o período, os remédios e a situação escolhidos acima.
          </p>
          {msg ? msg.ok ? <Success>{msg.t}</Success> : <ErrorBox>{msg.t}</ErrorBox> : null}
        </div>

        <section className="mod-tint mod-edge space-y-2 rounded-2xl border-2 p-4">
          <h2 className="text-2xl font-bold">Resumo</h2>
          <p className="text-base text-muted-foreground">
            {brDate(f.from)} a {brDate(f.to)}
          </p>
          <dl className="grid grid-cols-2 gap-2 text-lg">
            <SumItem t="Doses previstas" v={s.expected} />
            <SumItem t="Tomadas" v={s.taken} />
            <SumItem t="Não tomadas" v={s.skipped} />
            <SumItem t="Não respondidas" v={s.missed} />
          </dl>
          <p className="text-2xl font-bold">Adesão: {fmtPct(s.adherence)}</p>
          <p className="text-base">
            Não tomadas: {fmtPct(s.skippedPct)} · Sem resposta: {fmtPct(s.missedPct)}. Doses futuras
            e as de hoje ainda no prazo não entram no cálculo.
          </p>
        </section>

        {days.length === 0 ? (
          <p className="text-xl">Nenhuma dose neste período e filtros.</p>
        ) : null}
        {days.map((day) => {
          const open = openDays[day.date] ?? false;
          return (
            <section key={day.date} className="rounded-2xl border-2 bg-card">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpenDays({ ...openDays, [day.date]: !open })}
                className="press flex w-full items-center gap-3 p-4 text-left"
              >
                <span className="min-w-0 flex-1 space-y-1">
                  <span className="block text-xl font-bold">{dayTitle(day.date, today)}</span>
                  <DayCounts doses={day.doses} />
                </span>
                {open ? (
                  <ChevronUp className="size-8 shrink-0" aria-hidden />
                ) : (
                  <ChevronDown className="size-8 shrink-0" aria-hidden />
                )}
              </button>
              {open ? (
                <ul className="space-y-2 px-3 pb-3">
                  {day.doses.map((d) => (
                    <li key={d.key} className="space-y-1 rounded-xl border-2 p-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-lg font-bold">
                          {d.asNeeded ? "" : `${brTime(d.time)} · `}
                          {d.name}
                        </p>
                        <StateBadge d={d} />
                      </div>
                      <p className="text-base">
                        {d.dosage}
                        {d.answeredAt ? ` — confirmado ${answerText(d)}` : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          );
        })}
      </div>
    </DataState>
  );
}

function SumItem({ t, v }: { t: string; v: ReactNode }) {
  return (
    <div className="rounded-xl border-2 bg-card p-2">
      <dt className="text-base">{t}</dt>
      <dd className="text-2xl font-bold">{v}</dd>
    </div>
  );
}
