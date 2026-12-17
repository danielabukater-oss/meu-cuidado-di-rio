import { useEffect, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, Pill, HeartPulse, CalendarDays, Footprints } from "lucide-react";
import { profileQuery } from "@/lib/profile";
import { PeopleProbe } from "@/components/people";
import { navModsFor, pathAllowed, reportModsFor } from "@/lib/visible-mods";
import { useVisibleMods } from "@/lib/visible-mods-data";

const nav = [
  { to: "/remedios", label: "Remédios", icon: Pill, mod: "remedios" },
  { to: "/como-estou", label: "Como estou", icon: HeartPulse, mod: "como" },
  { to: "/consultas", label: "Consultas", icon: CalendarDays, mod: "consultas" },
  { to: "/atividades", label: "Exercício", icon: Footprints, mod: "atividades" },
  // Relatórios por último (a volta ao início é a casinha no topo).
  { to: "/relatorios", label: "Relatórios", icon: BarChart3, mod: "neutro" },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { data: profile } = useQuery(profileQuery);
  const loc = useLocation();
  const navigate = useNavigate();
  // Partes que a pessoa escolhida vê (Perfil → App e conta → Partes que aparecem).
  const visible = useVisibleMods();
  const items = navModsFor(visible);
  const shown = nav.filter((n) => items.includes(n.to === "/relatorios" ? "relatorios" : n.mod));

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

  const showNav = loc.pathname !== "/boas-vindas" && shown.length > 0;
  const firstReport = reportModsFor(visible)[0];
  return (
    <>
      <PeopleProbe />
      <main className={showNav ? "pb-28" : ""}>{children}</main>
      {showNav ? (
        <nav
          aria-label="Menu principal"
          className="fixed inset-x-0 bottom-0 z-40 border-t-2 bg-card pb-[env(safe-area-inset-bottom)]"
        >
          <ul
            className="mx-auto grid max-w-xl"
            style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }}
          >
            {shown.map((n) => {
              const active = loc.pathname === n.to;
              const Icon = n.icon;
              return (
                <li key={n.label}>
                  <Link
                    to={n.to}
                    {...(n.to === "/relatorios" && firstReport
                      ? { search: { p: firstReport } }
                      : {})}
                    aria-current={active ? "page" : undefined}
                    className={`mod-${n.mod} flex min-h-[76px] flex-col items-center justify-center gap-1 px-1 text-center text-sm font-bold leading-tight ${active ? "mod-text" : "text-foreground"}`}
                  >
                    <span
                      aria-hidden
                      className={`flex h-9 w-12 items-center justify-center rounded-full ${active ? "mod-solid mod-icon" : "mod-tint"}`}
                    >
                      <Icon className={`size-6 ${active ? "" : "mod-text"}`} strokeWidth={2.4} />
                    </span>
                    {n.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      ) : null}
    </>
  );
}
