import { useEffect, type ReactNode } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { profileQuery } from "@/lib/profile";
import { PeopleProbe } from "@/components/people";
import { pathAllowed } from "@/lib/visible-mods";
import { useVisibleMods } from "@/lib/visible-mods-data";

// A navegação fica no topo de cada parte (2 níveis: ver src/components/app-nav.tsx).
// A antiga barra de baixo saiu para não haver duas barras ativas ao mesmo tempo.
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

  return (
    <>
      <PeopleProbe />
      <main className="pb-8">{children}</main>
    </>
  );
}
