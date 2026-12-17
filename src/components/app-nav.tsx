import { Link, useLocation } from "@tanstack/react-router";
import {
  BarChart3,
  CalendarDays,
  FileSearch,
  Footprints,
  HeartPulse,
  Pill,
  Sunrise,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { l1For, l1Target, l2For, navItem, resolveNav, type L1Key, type NavTarget } from "@/lib/nav";
import { useVisibleMods } from "@/lib/visible-mods-data";

const ICON: Record<L1Key, LucideIcon> = {
  remedios: Pill,
  como: HeartPulse,
  consultas: CalendarDays,
  atividades: Footprints,
  relatorios: BarChart3,
  exames: FileSearch,
  rotina: Sunrise,
  rede: Users,
};

// Destinos vêm da configuração testada (src/lib/nav.ts); o cast evita amarrar o tipo de cada rota.
const linkProps = (t: NavTarget) =>
  ({ to: t.to, ...(t.search ? { search: t.search } : {}) }) as unknown as { to: "/app" };

/** Item e subitem ativos da tela aberta (null = tela fora da navegação, ex.: Perfil). */
export function useActiveNav() {
  const loc = useLocation();
  return resolveNav(loc.pathname, (loc.search ?? {}) as Record<string, unknown>);
}

/** Nível 1: barra rolável com ícone e rótulo curto. Só 1 item ativo. */
export function NavLevel1() {
  const active = useActiveNav();
  const visible = useVisibleMods();
  const items = l1For(visible);
  const ref = useRef<HTMLAnchorElement>(null);
  // Deixa o item ativo à vista quando a barra não cabe na tela.
  useEffect(() => {
    ref.current?.scrollIntoView?.({ block: "nearest", inline: "center" });
  }, [active?.l1]);
  return (
    <nav aria-label="Menu principal" className="min-w-0 flex-1">
      <ul className="flex snap-x gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {items.map((n) => {
          const on = active?.l1 === n.key;
          const Icon = ICON[n.key];
          return (
            <li key={n.key} className="shrink-0 snap-start">
              <Link
                {...linkProps(l1Target(n, visible))}
                ref={on ? ref : undefined}
                aria-current={on ? "page" : undefined}
                className={`press mod-${n.mod} flex min-h-16 w-[4.75rem] flex-col items-center justify-center gap-0.5 rounded-xl border-2 px-1 text-center text-xs font-bold leading-tight ${on ? "mod-solid mod-edge mod-icon" : "bg-card text-foreground"}`}
              >
                <Icon
                  className={`size-6 shrink-0 ${on ? "" : "mod-text"}`}
                  strokeWidth={2.4}
                  aria-hidden
                />
                <span className="line-clamp-2 w-full break-words">{n.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Nível 2: 3 abas logo abaixo do título, conforme o item ativo. Só 1 subitem ativo. */
export function NavLevel2() {
  const active = useActiveNav();
  const visible = useVisibleMods();
  if (!active) return null;
  const item = navItem(active.l1);
  const subs = l2For(item, visible);
  return (
    <nav aria-label={`Partes de ${item.label}`} className={`mod-${item.mod} px-4 pt-4`}>
      <ul
        className="grid gap-2"
        style={{ gridTemplateColumns: `repeat(${subs.length}, minmax(0, 1fr))` }}
      >
        {subs.map((x) => {
          const on = active.l2 === x.key;
          return (
            <li key={x.key} className="min-w-0">
              <Link
                {...linkProps(x.target)}
                aria-current={on ? "page" : undefined}
                className={`press flex min-h-14 w-full items-center justify-center rounded-full border-2 px-2 text-center text-base font-bold leading-tight ${on ? "mod-solid mod-edge" : "bg-card mod-text"}`}
              >
                <span className="line-clamp-2 break-words">{x.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
