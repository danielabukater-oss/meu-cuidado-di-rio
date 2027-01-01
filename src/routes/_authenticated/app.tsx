import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ShieldCheck, Siren, UserRound } from "lucide-react";
import { MODS, type ModKey } from "@/lib/modules";
import { Logo } from "@/components/logo";
import { InstallCard } from "@/components/install-button";
import { CareBanner } from "@/components/care-together";
import { PersonSwitcher } from "@/components/people";
import { useActivePerson } from "@/lib/person-data";
import { TodayCard } from "@/components/today-card";
import { ensureOwnerAdmin } from "@/lib/admin.functions";
import { Loading, Success } from "@/components/big-ui";
import { VoiceFirst } from "@/components/voice-first";
import { buildIcs, downloadIcs } from "@/lib/phone-links";
import { parseVoice, type VoiceIntent } from "@/lib/voice-parser";
import { ReportProblem } from "@/components/report-problem";
import { profileQuery, greeting } from "@/lib/profile";
import { NAV, l1Target, type NavTarget } from "@/lib/nav";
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
  const person = useActivePerson();
  const mods = MODS.filter((m) => visible.includes(m.key));
  // Cada cartão abre o 1º subitem da sua parte (mesma navegação do topo das telas).
  const navOf = (k: string): NavTarget | undefined => {
    const n = NAV.find((x) => x.part === k);
    return n ? l1Target(n, visible) : undefined;
  };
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
  // Relatório não entra aqui: sai pelo botão Enviar no topo de cada parte.
  const tiles = mods.map((m) => ({
    key: m.key as ModKey,
    title: m.short,
    hint: m.hint,
    Icon: m.icon,
    target:
      navOf(m.key) ??
      ((m.to ? { to: m.to } : { to: "/em-breve", search: { t: m.title } }) as NavTarget),
  }));
  const today = new Date().toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  return (
    <div className="mx-auto w-full max-w-xl px-4 pb-6 pt-3">
      <header>
        <div className="flex items-center justify-between gap-2">
          {/* Com letra grande, só o símbolo: o nome não cabe ao lado dos botões. */}
          <Logo size={44} className="[html[data-font^='A+']_&>span]:hidden" />
          <div className="flex shrink-0 items-center gap-2">
            <AdminShortcut />
            <Link to="/configuracoes" className={topBtn}>
              <UserRound className="size-6" aria-hidden /> Perfil
            </Link>
          </div>
        </div>
        <h1 className="mt-2 text-2xl font-bold leading-tight">
          {greeting()}
          {first ? `, ${first}` : ""}!
        </h1>
        <p className="text-base text-muted-foreground first-letter:uppercase">{today}</p>
        <CareBanner />
        <InstallCard />
        {/* Várias pessoas na conta (ex.: a mãe e os filhos): todas à vista, com a situação de hoje. */}
        <div className="mt-3 empty:hidden">
          <PersonSwitcher />
        </div>
      </header>

      <section aria-label="Falar com o Cuidar+" className="mt-3 space-y-3 [&>div]:mb-0">
        {done ? <Success>{done}</Success> : null}
        {/* Premissa nº 2: entende o pedido e abre a função certa já com o assistente guiado.
            Alarme com horário continua virando lembrete no calendário. */}
        <VoiceFirst
          label="Falar com o Cuidar+"
          onText={(text) => {
            const i = parseVoice(text);
            // Só "alarme" e "lembrete" viram calendário; o resto abre a parte certa já preenchida.
            if (i.kind !== "alarm" || !/alarm|lembr|despert|acord/i.test(text)) return false;
            onVoice(i);
            return true;
          }}
        />
      </section>

      {person ? <h2 className="-mb-2 mt-4 text-xl font-bold">Dia de {person.name}</h2> : null}
      <TodayCard visible={visible} />

      <nav aria-label="Partes do Cuidar+" className="mt-3">
        {/* 3 por linha na letra normal; 2 por linha nas letras maiores. */}
        <ul className="grid grid-cols-[repeat(auto-fit,minmax(6rem,1fr))] gap-2">
          {tiles.map((t) => (
            <li key={t.key}>
              <Link
                {...go(t.target)}
                aria-label={`${t.title}: ${t.hint}`}
                className={`press mod-${t.key} mod-tile flex h-full min-h-20 flex-col items-center justify-center gap-1 rounded-3xl border-2 bg-card px-1 py-1.5 text-center`}
              >
                <span
                  className="mod-solid flex size-11 shrink-0 items-center justify-center rounded-2xl"
                  aria-hidden
                >
                  <t.Icon className="size-7" strokeWidth={2.4} />
                </span>
                <span className="text-base font-bold leading-tight">{t.title}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {/* SOS fica separado, abaixo do conteúdo, para não ser tocado sem querer.
          Ao tocar, ainda há 5 segundos para cancelar. */}
      <section aria-label="Emergência" className="mod-sos mt-4">
        <Link
          to="/sos"
          className="press mod-solid flex min-h-16 w-full items-center justify-center gap-3 rounded-2xl px-4"
          aria-label="SOS: pedir ajuda"
        >
          <Siren className="size-8" aria-hidden />
          <span className="text-center text-2xl font-bold leading-tight">SOS — pedir ajuda</span>
        </Link>
        <p className="mt-1 text-center text-base text-muted-foreground">
          Avisa sua família. Em perigo de vida, ligue 192.
        </p>
      </section>

      <div className="mt-3">
        <ReportProblem />
      </div>
    </div>
  );
}

const topBtn =
  "press flex min-h-14 min-w-16 shrink-0 flex-col items-center justify-center rounded-2xl border-2 bg-card px-2 text-sm font-bold";

/** Atalho da gerência: só aparece para o administrador. Sem contador (pedido do dono). */
function AdminShortcut() {
  const ensure = ensureOwnerAdmin;
  const admin = useQuery({
    queryKey: ["is-admin"],
    queryFn: async () => (await ensure()).admin,
    staleTime: 600000,
  });
  if (!admin.data) return null;
  // Botão pequeno ao lado do Perfil; só aparece para o administrador (o dono do app).
  return (
    <Link to="/admin" aria-label="Gerência" className={`${topBtn} mod-neutro`}>
      <ShieldCheck className="mod-text size-6" aria-hidden /> Gerência
    </Link>
  );
}
