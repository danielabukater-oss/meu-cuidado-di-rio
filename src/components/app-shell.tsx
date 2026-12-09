import { useEffect, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Home, Pill, HeartPulse, CalendarDays, Users } from "lucide-react";
import { profileQuery } from "@/lib/profile";

const nav = [
  { to: "/app", label: "Início", icon: Home, mod: "neutro" },
  { to: "/em-breve", t: "Meus remédios", label: "Remédios", icon: Pill, mod: "remedios" },
  { to: "/em-breve", t: "Como estou", label: "Como estou", icon: HeartPulse, mod: "como" },
  {
    to: "/em-breve",
    t: "Minhas consultas",
    label: "Consultas",
    icon: CalendarDays,
    mod: "consultas",
  },
  { to: "/em-breve", t: "Minha família", label: "Família", icon: Users, mod: "familia" },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { data: profile } = useQuery(profileQuery);
  const loc = useLocation();
  const navigate = useNavigate();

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

  const showNav = loc.pathname !== "/boas-vindas";
  const current = (loc.search as { t?: string }).t;
  return (
    <>
      <main className={showNav ? "pb-28" : ""}>{children}</main>
      {showNav ? (
        <nav
          aria-label="Menu principal"
          className="fixed inset-x-0 bottom-0 z-40 border-t-2 bg-card pb-[env(safe-area-inset-bottom)]"
        >
          <ul className="mx-auto grid max-w-xl grid-cols-5">
            {nav.map((n) => {
              const active =
                "t" in n
                  ? loc.pathname === "/em-breve" && current === n.t
                  : loc.pathname === "/app";
              const Icon = n.icon;
              return (
                <li key={n.label}>
                  <Link
                    to={n.to}
                    search={"t" in n ? { t: n.t } : {}}
                    aria-current={active ? "page" : undefined}
                    className={`mod-${n.mod} flex min-h-[76px] flex-col items-center justify-center gap-1 border-t-4 px-1 text-center text-sm font-bold leading-tight ${active ? "mod-tint mod-edge mod-text" : "border-transparent text-foreground"}`}
                  >
                    <Icon className="mod-text size-8" aria-hidden />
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
