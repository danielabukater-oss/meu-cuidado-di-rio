import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileText, MessageCircle } from "lucide-react";
import { BigButton, ErrorBox, Success } from "@/components/big-ui";
import { useList } from "@/lib/db";
import { doctorKey, type Appt } from "@/lib/appointments";
import { filterDoctors, specialtyGroups } from "@/lib/appt-history";
import type { Doctor } from "@/lib/doctors";
import { pastActs, type Activity } from "@/lib/activities";
import { logEvent } from "@/lib/logger";
import { buildDoses, filterDoses } from "@/lib/med-doses";
import { groupMeds, mergeDoses } from "@/lib/med-same";
import { medReportFile, medReportPdf, medReportText, reportable } from "@/lib/med-report";
import { scopeText, shareScope, type ShareScope } from "@/lib/share-scope";
import { addDays, dayKey } from "@/lib/med-schedule";
import { useMedsRange } from "@/lib/meds-data";
import type { ReportType } from "@/lib/nav";
import { useActivePerson } from "@/lib/person-data";
import { titularQuery } from "@/lib/profile";
import { endOf, spanDays } from "@/lib/report-period";
import {
  activitiesReport,
  apptsReport,
  fileBase,
  reportPdf,
  vaccinesReport,
  whatsappText,
  type Report,
  type VitalRep,
} from "@/lib/reports";
import { MIME, downloadBytes, sharePending, shareToWhatsApp } from "@/lib/share-file";
import { symptomReport, type SymFocus, type SymRow } from "@/lib/symptom-report";
import type { VaccineRow } from "@/lib/vaccines";

// Compartilhar: só PDF ou WhatsApp, com o período e os filtros que estão selecionados na Evolução
// ou no Histórico (share-scope.ts). Sem escolher período aqui e sem gráficos na tela.

type File = { pdf: Uint8Array; name: string; text: string };
type Load = { isLoading: boolean; error: unknown };

export function ShareReport({ type, days }: { type: ReportType; days?: number | undefined }) {
  const today = dayKey(new Date());
  // Lido ao abrir: com a janela aberta ninguém muda o Histórico.
  const [scope] = useState(() => shareScope(type, today, days));
  const Part = PARTS[type];
  return (
    <div className="space-y-3">
      <p className="text-lg leading-tight">{scopeText(scope, today)}</p>
      <Part {...scope} />
    </div>
  );
}

/** Período sem começo ("" = tudo): vale o dia mais antigo anotado. */
const startOf = (from: string, days: string[], to: string) => {
  const first = days.filter((d) => d && d <= to).sort()[0] ?? to;
  return from > first ? from : first;
};

const useName = () => {
  const { data } = useQuery(titularQuery());
  const who = useActivePerson();
  return who?.name ?? data?.full_name ?? undefined;
};

/** Relatório pronto (src/lib/reports.ts) → arquivo. */
const fileOf = (r: Report, person: string | undefined): File => ({
  pdf: reportPdf(r, person),
  name: `${fileBase(r, person)}.pdf`,
  text: whatsappText(r, person),
});

const until = (to: string) => endOf(to, dayKey(new Date()), new Date());

function Meds({ from, to, medIds = [], states = [] }: ShareScope) {
  const person = useName();
  const { meds, doses, allMedications, logs, rows } = useMedsRange(from, to);
  const make = () => {
    const now = new Date();
    const groups = groupMeds(rows);
    const i = {
      person,
      from,
      to,
      // O mesmo remédio cadastrado duas vezes sai numa linha só.
      doses: mergeDoses(
        filterDoses(reportable(buildDoses(allMedications, logs, from, to, now)), {
          medIds,
          states,
        }),
        groups,
      ),
      medNames: groups.filter((g) => g.ids.some((id) => medIds.includes(id))).map((g) => g.name),
      states,
      now,
    };
    return { pdf: medReportPdf(i), name: medReportFile(i, "pdf"), text: medReportText(i) };
  };
  return (
    <SendButtons
      part="remedios"
      q={{ isLoading: meds.isLoading || doses.isLoading, error: meds.error ?? doses.error }}
      make={make}
    />
  );
}

function Health({ from, to, health = { cat: "tudo", keys: [] } }: ShareScope) {
  const person = useName();
  // Desde 30 dias atrás, para a comparação 7 × 30 dias.
  const since = [from, addDays(dayKey(new Date()), -29)].sort()[0] ?? from;
  const sym = useList<SymRow & { id: string }>("symptom_logs", {
    order: "logged_at",
    all: true,
    filters: [{ col: "logged_at", op: "gte", val: `${since}T00:00` }],
  });
  const vit = useList<VitalRep & { id: string }>("vital_signs", {
    order: "medido_em",
    all: true,
    filters: [{ col: "medido_em", op: "gte", val: `${from}T00:00` }],
  });
  const f = {
    from,
    to,
    symptoms: health.cat === "sentir" ? health.keys : [],
    regions: [],
    factors: [],
    intensity: "all" as const,
  };
  const focus: SymFocus[] =
    health.cat === "medir"
      ? ["medicao"]
      : health.cat === "sentir"
        ? ["sintoma", "regiao", "intensidade", "situacao"]
        : [];
  const kinds = health.cat === "medir" ? health.keys : [];
  return (
    <SendButtons
      part="como"
      q={{ isLoading: sym.isLoading || vit.isLoading, error: sym.error ?? vit.error }}
      make={() =>
        fileOf(symptomReport(sym.data ?? [], vit.data ?? [], f, new Date(), focus, kinds), person)
      }
    />
  );
}

function Appts({ from, to, doctors = [] }: ShareScope) {
  const person = useName();
  const q = useList<Appt>("appointments", { order: "starts_at", ascending: true });
  const saved = useList<Doctor & { id: string }>("doctors", { order: "name", ascending: true });
  const list = useMemo(() => {
    const raw = q.data ?? [];
    // Consulta sem especialidade escrita: vale a do cadastro do médico.
    const specOf = new Map(
      specialtyGroups(raw, saved.data ?? []).flatMap((g) =>
        g.key === "sem" ? [] : g.doctors.map((d) => [d, g.label] as const),
      ),
    );
    return raw.map((a) =>
      a.specialty ? a : { ...a, specialty: specOf.get(doctorKey(a.doctor)) ?? null },
    );
  }, [q.data, saved.data]);
  const make = () => {
    const end = until(to);
    const old = to < dayKey(new Date());
    const mine = filterDoctors(list, doctors);
    const start = startOf(
      from,
      mine.map((a) => dayKey(new Date(a.starts_at))),
      to,
    );
    return fileOf(
      apptsReport(
        old ? mine.filter((a) => new Date(a.starts_at) <= end) : mine,
        spanDays(start, to),
        end,
      ),
      person,
    );
  };
  return (
    <SendButtons
      part="consultas"
      q={{ isLoading: q.isLoading || saved.isLoading, error: q.error }}
      make={make}
    />
  );
}

function Vaccines({ from, to }: ShareScope) {
  const person = useName();
  const q = useList<VaccineRow>("vaccines", { order: "taken_on", ascending: false, limit: 500 });
  const who = useActivePerson();
  const me = useQuery(titularQuery());
  const last = to || dayKey(new Date());
  const birth = (who ? who.birth_date : me.data?.birth_date) ?? null;
  return (
    <SendButtons
      part="vacinas"
      q={{ isLoading: q.isLoading || (!who && me.isLoading), error: q.error }}
      make={() =>
        fileOf(
          vaccinesReport(
            q.data ?? [],
            spanDays(
              startOf(
                from,
                (q.data ?? []).map((r) => r.taken_on ?? ""),
                last,
              ),
              last,
            ),
            until(last),
            birth,
            dayKey(new Date()),
          ),
          person,
        )
      }
    />
  );
}

function Acts({ from, to, kind = "*", intensity = "*" }: ShareScope) {
  const person = useName();
  const q = useList<Activity>("activities", { order: "starts_at", all: true });
  return (
    <SendButtons
      part="atividades"
      q={q}
      make={() =>
        fileOf(
          activitiesReport(
            pastActs(q.data ?? [], new Date(), { from, to, kind, intensity }),
            spanDays(from, to),
            until(to),
          ),
          person,
        )
      }
    />
  );
}

const PARTS: Record<ReportType, (r: ShareScope) => React.ReactNode> = {
  remedios: Meds,
  como: Health,
  consultas: Appts,
  vacinas: Vaccines,
  atividades: Acts,
};

function SendButtons({ part, q, make }: { part: ReportType; q: Load; make: () => File }) {
  const [busy, setBusy] = useState(false);
  // PDF pronto esperando mais um toque para abrir o WhatsApp.
  const [tap, setTap] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const run = async (what: "pdf" | "whats") => {
    setBusy(true);
    setMsg(null);
    setTap(false);
    try {
      const f = make();
      if (what === "whats") {
        const r = await shareToWhatsApp(f.pdf, f.name, MIME.pdf, f.text);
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
        downloadBytes(f.pdf, f.name, MIME.pdf);
        setMsg({ ok: true, t: "PDF salvo no celular." });
      }
      void logEvent("info", "Ação: relatório gerado", { extra: { parte: part, tipo: what } });
    } catch {
      setMsg({ ok: false, t: "Não consegui gerar o arquivo. Tente de novo." });
    } finally {
      setBusy(false);
    }
  };
  // Nunca gerar relatório sem os dados: pareceria que não há nada anotado.
  if (q.error) return <ErrorBox>Não consegui buscar os dados. Confira a internet.</ErrorBox>;
  const big = "min-h-24 flex-col gap-1 px-1 text-xl";
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <BigButton
          variant="outline"
          className={big}
          aria-label="Gerar PDF"
          loading={q.isLoading}
          disabled={busy}
          onClick={() => void run("pdf")}
        >
          <FileText aria-hidden /> PDF
        </BigButton>
        <BigButton
          variant="whatsapp"
          className={big}
          aria-label="Compartilhar pelo WhatsApp"
          loading={q.isLoading || busy}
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
  );
}
