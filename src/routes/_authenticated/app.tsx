import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Siren, Pill, HeartPulse, CalendarDays, FileSearch, Users, Footprints, Mic, Settings } from "lucide-react";
import { Loading } from "@/components/big-ui";
import { ReportProblem } from "@/components/report-problem";
import { profileQuery, greeting, dateLong } from "@/lib/profile";

export const Route = createFileRoute("/_authenticated/app")({
  head: () => ({ meta: [{ title: "Início — Cuidar+" }, { name: "description", content: "Seu Cuidar+." }] }),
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
  if (isLoading) return <Loading />;
  const first = p?.full_name?.split(" ")[0];
  return (
    <div className="mx-auto w-full max-w-xl space-y-5 px-4 py-5">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl font-bold leading-tight">{greeting()}{first ? `, ${first}` : ""}!</h1>
          <p className="text-lg first-letter:uppercase">{dateLong()}</p>
        </div>
        <Link to="/configuracoes" aria-label="Configurações" className="flex min-h-14 min-w-14 flex-col items-center justify-center rounded-2xl border-2 bg-card text-xs font-bold">
          <Settings className="size-7" aria-hidden /> Ajustes
        </Link>
      </div>

      <Link to="/em-breve" search={{ t: "SOS — Emergência" }}
        className="flex min-h-24 w-full items-center justify-center gap-4 rounded-3xl bg-destructive px-4 text-3xl font-bold text-destructive-foreground shadow-lg">
        <Siren className="size-12" aria-hidden /> SOS
      </Link>
      <p className="text-center text-base font-semibold">Em perigo de vida, ligue 192.</p>

      <div className="grid grid-cols-2 gap-3">
        {cards.map(({ t, icon: Icon, c }) => (
          <Link key={t} to="/em-breve" search={{ t }}
            className={`flex min-h-32 flex-col items-center justify-center gap-2 rounded-2xl p-3 text-center text-lg font-bold uppercase leading-tight ${c}`}>
            <Icon className="size-10" aria-hidden /> {t}
          </Link>
        ))}
      </div>

      <Link to="/em-breve" search={{ t: "Falar com o Cuidar+" }}
        className="flex min-h-16 w-full items-center justify-center gap-3 rounded-2xl border-2 border-primary bg-card text-xl font-bold text-primary">
        <Mic className="size-8" aria-hidden /> Falar
      </Link>
      <ReportProblem />
    </div>
  );
}
