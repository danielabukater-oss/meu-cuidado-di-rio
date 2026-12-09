import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Siren,
  Pill,
  HeartPulse,
  CalendarDays,
  FileSearch,
  Users,
  Footprints,
  Settings,
} from "lucide-react";
import { Loading, Success } from "@/components/big-ui";
import { VoiceButton } from "@/components/voice-button";
import { buildIcs, downloadIcs } from "@/lib/phone-links";
import type { VoiceIntent } from "@/lib/voice-parser";
import { ReportProblem } from "@/components/report-problem";
import { profileQuery, greeting, dateLong } from "@/lib/profile";

export const Route = createFileRoute("/_authenticated/app")({
  head: () => ({
    meta: [{ title: "Início — Cuidar+" }, { name: "description", content: "Seu Cuidar+." }],
  }),
  component: Home,
});

const cards = [
  { t: "Meus remédios", icon: Pill, c: "bg-primary text-primary-foreground" },
  { t: "Como estou", icon: HeartPulse, c: "bg-secondary text-secondary-foreground" },
  { t: "Minhas consultas", icon: CalendarDays, c: "bg-primary text-primary-foreground" },
  { t: "Entender meus exames", icon: FileSearch, c: "bg-secondary text-secondary-foreground" },
  { t: "Minha família", icon: Users, c: "bg-primary text-primary-foreground" },
  { t: "Atividades e amigos", icon: Footprints, c: "bg-secondary text-secondary-foreground" },
];

function Home() {
  const { data: p, isLoading } = useQuery(profileQuery);
  const navigate = useNavigate();
  const [done, setDone] = useState<string | null>(null);
  const onVoice = (i: VoiceIntent) => {
    if (i.kind === "alarm" || i.kind === "activity") {
      const start = new Date();
      start.setDate(start.getDate() + (i.kind === "activity" ? i.dayOffset : 0));
      start.setHours(i.hour, i.minute, 0, 0);
      if (i.kind === "alarm" && start.getTime() < Date.now()) start.setDate(start.getDate() + 1);
      const title =
        i.kind === "activity" ? `Cuidar+: ${i.activity}` : `Cuidar+: ${i.label ?? "Lembrete"}`;
      downloadIcs(
        "cuidar-lembrete",
        buildIcs([
          {
            uid: `voz-${start.getTime()}`,
            title,
            start,
            alarmsMin: i.kind === "activity" ? [60, 0] : [0],
          },
        ]),
      );
      setDone("Pronto! Toque em Adicionar no calendário do celular.");
      return;
    }
    const t =
      i.kind === "took_medicine"
        ? "Meus remédios"
        : i.kind === "symptom"
          ? "Como estou"
          : "SOS — Emergência";
    if (t === "SOS — Emergência") void navigate({ to: "/sos" });
    else void navigate({ to: "/em-breve", search: { t } });
  };
  if (isLoading) return <Loading />;
  const first = p?.full_name?.split(" ")[0];
  return (
    <div className="mx-auto w-full max-w-xl space-y-5 px-4 py-5">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl font-bold leading-tight">
            {greeting()}
            {first ? `, ${first}` : ""}!
          </h1>
          <p className="text-lg first-letter:uppercase">{dateLong()}</p>
        </div>
        <Link
          to="/configuracoes"
          aria-label="Configurações"
          className="flex min-h-14 min-w-14 flex-col items-center justify-center rounded-2xl border-2 bg-card text-xs font-bold"
        >
          <Settings className="size-7" aria-hidden /> Ajustes
        </Link>
      </div>

      <Link
        to="/sos"
        className="flex min-h-24 w-full items-center justify-center gap-4 rounded-3xl bg-destructive px-4 text-3xl font-bold text-destructive-foreground shadow-lg"
      >
        <Siren className="size-12" aria-hidden /> SOS
      </Link>
      <p className="text-center text-base font-semibold">Em perigo de vida, ligue 192.</p>

      <div className="grid grid-cols-2 gap-3">
        {cards.map(({ t, icon: Icon, c }) => (
          <Link
            key={t}
            {...(t === "Atividades e amigos"
              ? { to: "/atividades" as const }
              : { to: "/em-breve" as const, search: { t } })}
            className={`flex min-h-32 flex-col items-center justify-center gap-2 rounded-2xl p-3 text-center text-lg font-bold uppercase leading-tight ${c}`}
          >
            <Icon className="size-10" aria-hidden /> {t}
          </Link>
        ))}
      </div>

      {done ? <Success>{done}</Success> : null}
      <VoiceButton onConfirm={onVoice} accept={["alarm", "activity", "took_medicine", "symptom"]} />
      <ReportProblem />
    </div>
  );
}
