import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, FileSpreadsheet, FileText, MessageCircle } from "lucide-react";
import { BigButton, ErrorBox, Success } from "@/components/big-ui";
import { DoseTime } from "@/components/dose-time";
import { ALL_FIRST, More, useFirst, useOpenAll } from "@/components/compact";
import { DataState } from "@/components/data-state";
import { DayCounts, FilterPanel, StateBadge, useNow, type Filters } from "@/components/med-ui";
import { logEvent } from "@/lib/logger";
import { titularQuery } from "@/lib/profile";
import { useActivePerson } from "@/lib/person-data";
import { addDays, dayKey } from "@/lib/med-schedule";
import { useMedsRange } from "@/lib/meds-data";
import {
  newestFirst,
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
import { MIME, downloadBytes, sharePending, shareToWhatsApp } from "@/lib/share-file";

/** Relatório de remédios (filtros, resumo, cartões por dia e PDF/Excel/WhatsApp). */
export function MedReportView({ period }: { period?: number | undefined } = {}) {
  const now = useNow();
  const today = dayKey(now);
  const [f, setF] = useState<Filters>({
    from: addDays(today, -((period ?? 30) - 1)),
    to: today,
    medIds: [],
    states: [],
  });
  const [busy, setBusy] = useState(false);
  // PDF pronto esperando mais um toque para abrir o WhatsApp.
  const [tap, setTap] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const { data: p } = useQuery(titularQuery());
  const who = useActivePerson();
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
    person: who?.name ?? p?.full_name ?? undefined,
    from: f.from,
    to: f.to,
    doses: list,
    medNames: rows.filter((r) => f.medIds.includes(r.id)).map((r) => r.name),
    states: f.states,
  };

  const run = async (what: "pdf" | "xlsx" | "whats") => {
    setBusy(true);
    setMsg(null);
    setTap(false);
    try {
      const i = { ...input, now: new Date() };
      const pdf = what !== "xlsx";
      const bytes = pdf ? medReportPdf(i) : medReportXlsx(i);
      const name = medReportFile(i, pdf ? "pdf" : "xlsx");
      const mime = pdf ? MIME.pdf : MIME.xlsx;
      if (what === "whats") {
        const r = await shareToWhatsApp(bytes, name, mime, medReportText(i));
        setTap(r === "tap");
        setMsg(
          r === "fallback"
            ? { ok: true, t: "O PDF foi baixado. No WhatsApp, toque no clipe e anexe o arquivo." }
            : r === "shared"
              ? { ok: true, t: "Pronto! O PDF foi para a lista. Escolha o WhatsApp e a conversa." }
              : r === "tap"
                ? { ok: true, t: "O PDF está pronto. Toque em “Enviar o PDF agora”." }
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
  const hist = useOpenAll();
  const [first, more] = useFirst(days, hist.all ? ALL_FIRST : 5);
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
        <p className="text-base text-muted-foreground">
          Os arquivos usam o período e os filtros escolhidos.
        </p>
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

      <More
        title="Filtrar"
        sub={[...f.medIds, ...f.states].length ? "Filtro ligado" : "Mostrando tudo"}
      >
        <FilterPanel
          f={f}
          set={setF}
          meds={rows.map((r) => ({ id: r.id, name: r.name }))}
          today={today}
          noPeriod={!!period}
        />
      </More>
      <DataState
        q={{ isLoading: meds.isLoading || doses.isLoading, error: meds.error ?? doses.error }}
      >
        <div className="space-y-2">
          <section className="mod-tint mod-edge space-y-2 rounded-2xl border-2 p-3">
            <h2 className="text-xl font-bold">Resumo</h2>
            <p className="text-base text-muted-foreground">
              {brDate(f.from)} a {brDate(f.to)}
            </p>
            <dl className="grid grid-cols-[repeat(auto-fit,minmax(3.9rem,1fr))] gap-1 text-center">
              <SumItem t="Previstas" v={s.expected} />
              <SumItem t="Tomadas" v={s.takenAll} />
              <SumItem t="Não tomadas" v={s.skipped} />
              <SumItem t="Sem resposta" v={s.missed} />
            </dl>
            {s.expected ? (
              <>
                <p className="text-xl font-bold">Adesão: {fmtPct(s.adherence)}</p>
                <p className="text-base">
                  Não tomadas: {fmtPct(s.skippedPct)} · Sem resposta: {fmtPct(s.missedPct)}.
                </p>
              </>
            ) : null}
            {s.extra ? (
              <p className="text-base">
                <b>{s.extra}</b> {s.extra === 1 ? "foi" : "foram"} só quando precisou, sem horário
                marcado{s.expected ? ". Não entra na adesão" : ""}.
              </p>
            ) : null}
          </section>

          {days.length === 0 ? (
            <p className="text-xl">Nenhuma dose neste período e filtros.</p>
          ) : null}
          {days.length ? hist.button : null}
          {first.map((day) => {
            const open = hist.isOpen(day.date);
            return (
              <section key={day.date} className="rounded-2xl border-2 bg-card">
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => hist.toggle(day.date)}
                  className="press flex w-full items-center gap-3 px-3 py-2 text-left"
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
                    {newestFirst(day.doses).map((d) => (
                      <li key={d.key} className="space-y-1 rounded-xl border-2 p-3">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <p className="text-lg font-bold">
                            <DoseTime d={d} inline /> · {d.name}
                          </p>
                          <StateBadge d={d} />
                        </div>
                        <p className="text-base">
                          {d.dosage}
                          {d.asNeeded ? "" : ` — previsto ${brTime(d.time)}`}
                          {d.state !== "taken" && d.answeredAt
                            ? ` · respondido ${answerText(d)}`
                            : ""}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            );
          })}
          {more}
        </div>
      </DataState>
    </div>
  );
}

function SumItem({ t, v }: { t: string; v: ReactNode }) {
  return (
    <div className="rounded-xl border-2 bg-card px-1 py-2">
      <dt className="text-sm leading-tight">{t}</dt>
      <dd className="text-2xl font-bold">{v}</dd>
    </div>
  );
}
