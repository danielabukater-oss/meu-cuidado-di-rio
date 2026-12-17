import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, Siren, UserRound } from "lucide-react";
import { MODS } from "@/lib/modules";
import { Logo } from "@/components/logo";
import { PersonSwitcher } from "@/components/people";
import { useMeds } from "@/lib/meds-data";
import { groupDone, minutesLate, nextGroup } from "@/lib/med-schedule";
import { Pill } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { ShieldCheck } from "lucide-react";
import { ensureOwnerAdmin } from "@/lib/admin.functions";
import { Loading, Success } from "@/components/big-ui";
import { VoiceFirst } from "@/components/voice-first";
import { buildIcs, downloadIcs } from "@/lib/phone-links";
import { parseVoice, type VoiceIntent } from "@/lib/voice-parser";
import { ReportProblem } from "@/components/report-problem";
import { profileQuery, greeting, dateLong } from "@/lib/profile";
import { NAV, l1For, l1Target, type NavTarget } from "@/lib/nav";
import { useVisibleMods } from "@/lib/visible-mods-data";

export const Route = createFileRoute("/_authenticated/app")({
  head: () => ({
    meta: [{ title: "Início — Cuidar+" }, { name: "description", content: "Seu Cuidar+." }],
  }),
  component: Home,
});

function Home() {
  const { data: p, isLoading } = useQuery(profileQuery);
  const navigate = useNavigate();
  const [done, setDone] = useState<string | null>(null);
  // Só as partes escolhidas para esta pessoa (Perfil → App e conta).
  const visible = useVisibleMods();
  const mods = MODS.filter((m) => visible.includes(m.key));
  // Cada cartão abre o 1º subitem da sua parte (mesma navegação do topo das telas).
  const navOf = (k: string): NavTarget | undefined => {
    const n = NAV.find((x) => x.part === k);
    return n ? l1Target(n, visible) : undefined;
  };
  const reports = l1For(visible).find((n) => n.key === "relatorios");
  const go = (t: NavTarget) =>
    ({ to: t.to, ...(t.search ? { search: t.search } : {}) }) as unknown as { to: "/app" };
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
    if (i.kind === "took_medicine") void navigate({ to: "/remedios" });
    else if (i.kind === "symptom") void navigate({ to: "/como-estou" });
    else void navigate({ to: "/sos" });
  };
  if (isLoading) return <Loading />;
  const first = p?.full_name?.split(" ")[0];
  return (
    <div className="mx-auto w-full max-w-xl px-4 pb-8 pt-4">
      <header className="space-y-3">
        {/* Linha 1: logo grande à esquerda; Gerência (só admin) e Perfil à direita. */}
        <div className="flex items-center justify-between gap-2">
          <Logo size={56} className="min-w-0" />
          <div className="flex shrink-0 items-center gap-2">
            <AdminShortcut />
            <Link
              to="/configuracoes"
              className="press flex min-h-14 min-w-14 shrink-0 flex-col items-center justify-center rounded-2xl border-2 bg-card px-2 text-sm font-bold"
            >
              <UserRound className="size-6" aria-hidden /> Perfil
            </Link>
          </div>
        </div>
        {/* Linha 2: saudação e data, com a largura toda. */}
        <div className="rounded-3xl border-2 border-primary/20 bg-primary/5 px-4 py-3">
          <h1 className="text-3xl font-bold leading-tight">
            {greeting()}
            {first ? `, ${first}` : ""}!
          </h1>
          <p className="mt-1 text-lg text-muted-foreground first-letter:uppercase">{dateLong()}</p>
          {/* Várias pessoas na conta (ex.: a mãe e os filhos): escolhe de quem são os dados. */}
          <div className="mt-3 empty:hidden">
            <PersonSwitcher />
          </div>
        </div>
      </header>

      <div className="mt-4">
        <section aria-label="Falar com o Cuidar+" className="space-y-3">
          {done ? <Success>{done}</Success> : null}
          {/* Premissa nº 2: entende o pedido e abre a função certa já com o assistente guiado.
              Alarme e atividade com horário continuam virando lembrete no calendário. */}
          <VoiceFirst
            label="Falar com o Cuidar+"
            onText={(text) => {
              const i = parseVoice(text);
              if (i.kind !== "alarm" && i.kind !== "activity") return false;
              onVoice(i);
              return true;
            }}
          />
        </section>
      </div>

      {visible.includes("remedios") ? <NextDose /> : null}

      <nav aria-label="Partes do Cuidar+" className="mt-5">
        <ul className={`grid gap-3 ${mods.length === 1 ? "grid-cols-1" : "grid-cols-2"}`}>
          {mods.map((m) => {
            const Icon = m.icon;
            const cls = `press mod-${m.key} mod-tile flex h-full min-h-36 w-full flex-col gap-2 rounded-3xl border-2 bg-card p-3 text-left`;
            const inner = (
              <>
                <span
                  className="mod-solid mod-icon flex size-14 items-center justify-center rounded-2xl"
                  aria-hidden
                >
                  <Icon className="size-8" strokeWidth={2.4} />
                </span>
                <span className="leading-tight">
                  <span className="block text-xl font-bold">{m.title}</span>
                  <span className="mt-1 block text-base text-muted-foreground">{m.hint}</span>
                </span>
              </>
            );
            const t =
              navOf(m.key) ?? (m.to ? { to: m.to } : { to: "/em-breve", search: { t: m.title } });
            return (
              <li key={m.key}>
                <Link {...go(t)} className={cls}>
                  {inner}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {reports ? (
        <Link
          {...go(l1Target(reports, visible))}
          className="press mod-neutro mod-tile mt-3 flex min-h-20 items-center gap-4 rounded-3xl border-2 bg-card p-3"
        >
          <span
            className="mod-solid mod-icon flex size-14 shrink-0 items-center justify-center rounded-2xl"
            aria-hidden
          >
            <BarChart3 className="size-8" strokeWidth={2.4} />
          </span>
          <span className="leading-tight">
            <span className="block text-xl font-bold">Relatórios e gráficos</span>
            <span className="block text-base text-muted-foreground">
              Histórico em gráfico, PDF e Excel para enviar no WhatsApp
            </span>
          </span>
        </Link>
      ) : null}

      {/* SOS fica separado, abaixo do conteúdo, para não ser tocado sem querer.
          Ao tocar, ainda há 5 segundos para cancelar. */}
      <section
        aria-label="Emergência"
        className="mod-sos mt-8 rounded-2xl border-2 mod-edge mod-tint p-3"
      >
        <Link
          to="/sos"
          className="press mod-solid flex min-h-16 w-full items-center justify-center gap-3 rounded-xl px-4"
          aria-label="SOS: pedir ajuda"
        >
          <Siren className="size-8" aria-hidden />
          <span className="text-2xl font-bold">SOS — pedir ajuda</span>
        </Link>
        <p className="mt-2 text-center text-base">
          Avisa sua família com a sua localização. Em perigo de vida, ligue 192.
        </p>
      </section>

      <div className="mt-8">
        <ReportProblem />
      </div>
    </div>
  );
}

/** Atalho da gerência: só aparece para o administrador. Sem contador (pedido do dono). */
function AdminShortcut() {
  const ensure = useServerFn(ensureOwnerAdmin);
  const admin = useQuery({
    queryKey: ["is-admin"],
    queryFn: async () => (await ensure()).admin,
    staleTime: 600000,
  });
  if (!admin.data) return null;
  // Botão pequeno ao lado do Perfil; só aparece para o administrador (o dono do app).
  return (
    <Link
      to="/admin"
      aria-label="Gerência"
      className="press mod-neutro flex min-h-14 min-w-14 shrink-0 flex-col items-center justify-center rounded-2xl border-2 bg-card px-1 text-xs font-bold"
    >
      <ShieldCheck className="mod-text size-6" aria-hidden /> Gerência
    </Link>
  );
}

/** Cartão "Agora": o próximo grupo de remédios, o mais útil do dia para o idoso. */
function NextDose() {
  const { medications, logs, meds } = useMeds(2);
  if (meds.isLoading || meds.error || medications.length === 0) return null;
  const now = new Date();
  const g = nextGroup(medications, now, logs);
  if (!g || groupDone(g)) return null;
  const late = minutesLate(g, now) > 0;
  const today = g.scheduledFor.startsWith(now.toISOString().slice(0, 10)) || late;
  return (
    <Link
      to="/remedios"
      search={{ v: "hoje", g: g.time }}
      className={`press mod-remedios mt-5 flex min-h-24 items-center gap-4 rounded-2xl border-4 p-4 ${late ? "mod-solid border-transparent" : "mod-tint mod-edge"}`}
    >
      <Pill className="size-12 shrink-0" aria-hidden />
      <span className="leading-tight">
        <span className="block text-2xl font-bold">
          {late
            ? "Hora do remédio!"
            : `${today ? "Hoje" : "Amanhã"} às ${g.time.replace(":", "h")}`}
        </span>
        <span className="block text-lg">
          {g.label}: {g.items.map((i) => i.med.name).join(", ")}
        </span>
      </span>
    </Link>
  );
}
