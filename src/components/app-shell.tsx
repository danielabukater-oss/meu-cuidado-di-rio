import { useEffect, type ReactNode } from "react";
import { useLocation, useNavigate, useRouter } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { profileQuery } from "@/lib/profile";
import { PeopleProbe } from "@/components/people";
import { CareProbe } from "@/components/care-together";
import { HealthAutoSync } from "@/components/health-auto-sync";
import { MedAlerts } from "@/components/med-alerts";
import { WidgetLink } from "@/components/widget-link";
import { BottomBar } from "@/components/app-nav";
import { pathAllowed } from "@/lib/visible-mods";
import { useVisibleMods } from "@/lib/visible-mods-data";

// Navegação simples: barra fixa embaixo (Nível 1) e até 3 abas abaixo do título (Nível 2).
export function AppShell({ children }: { children: ReactNode }) {
  const { data: profile } = useQuery(profileQuery);
  const loc = useLocation();
  const navigate = useNavigate();
  // Partes que a pessoa escolhida vê (Perfil → App e conta → Partes que aparecem).
  const visible = useVisibleMods();

  // Parte escondida para esta pessoa (ex.: aberta pela voz ou por um link antigo): volta ao início.
  useEffect(() => {
    if (!pathAllowed(loc.pathname, visible)) void navigate({ to: "/app", replace: true });
  }, [loc.pathname, visible, navigate]);

  useEffect(() => {
    if (!profile) return;
    const h = document.documentElement;
    h.dataset["font"] = profile.font_scale;
    h.classList.toggle("contrast", profile.high_contrast);
  }, [profile]);

  useEffect(() => {
    if (profile && !profile.consent_at && loc.pathname !== "/boas-vindas")
      void navigate({ to: "/boas-vindas" });
  }, [profile, loc.pathname, navigate]);

  // Com o app parado, já baixa as telas da barra: o primeiro toque não espera a internet.
  const router = useRouter();
  useEffect(() => {
    const t = setTimeout(() => {
      for (const to of ["/consultas", "/remedios", "/como-estou", "/relatorios"] as const)
        void router.preloadRoute({ to }).catch(() => undefined);
    }, 1500);
    return () => clearTimeout(t);
  }, [router]);

  return (
    <>
      <PeopleProbe />
      <CareProbe />
      <MedAlerts />
      <HealthAutoSync />
      <WidgetLink />
      <main className={loc.pathname === "/boas-vindas" ? "" : "pb-24"}>{children}</main>
      {loc.pathname !== "/boas-vindas" ? <BottomBar /> : null}
    </>
  );
}
