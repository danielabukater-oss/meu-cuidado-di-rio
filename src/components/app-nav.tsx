import { Link, useLocation } from "@tanstack/react-router";
import {
  BarChart3,
  CalendarDays,
  Footprints,
  HeartPulse,
  Pill,
  Syringe,
  type LucideIcon,
} from "lucide-react";
import { l1For, l1Target, l2For, navItem, resolveNav, type L1Key, type NavTarget } from "@/lib/nav";
import { useVisibleMods } from "@/lib/visible-mods-data";

const ICON: Record<L1Key, LucideIcon> = {
  remedios: Pill,
  como: HeartPulse,
  consultas: CalendarDays,
  atividades: Footprints,
  relatorios: BarChart3,
  vacinas: Syringe,
};

// Destinos vêm da configuração testada (src/lib/nav.ts); o cast evita amarrar o tipo de cada rota.
const linkProps = (t: NavTarget) =>
  ({ to: t.to, ...(t.search ? { search: t.search } : {}) }) as unknown as { to: "/app" };

/** Item e subitem ativos da tela aberta (null = tela fora da navegação, ex.: Perfil). */
export function useActiveNav() {
  const loc = useLocation();
  return resolveNav(loc.pathname, (loc.search ?? {}) as Record<string, unknown>);
}

/** Nível 1: barra fixa embaixo, com as partes que a pessoa vê. Só 1 item ativo. */
export function BottomBar() {
  const active = useActiveNav();
  const visible = useVisibleMods();
  const items = l1For(visible);
  if (!items.length) return null;
  return (
    <nav
      aria-label="Menu principal"
      className="fixed inset-x-0 bottom-0 z-40 border-t-2 bg-card pb-[env(safe-area-inset-bottom)]"
    >
      <ul
        className="mx-auto grid max-w-xl"
        style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
      >
        {items.map((n) => {
          const on = active?.l1 === n.key;
          const Icon = ICON[n.key];
          return (
            <li key={n.key} className="min-w-0">
              <Link
                {...linkProps(l1Target(n, visible))}
                aria-current={on ? "page" : undefined}
                className={`mod-${n.mod} flex min-h-[4.25rem] flex-col items-center justify-center gap-1 px-0.5 text-center font-bold leading-tight ${items.length > 5 ? "text-[clamp(10px,0.8rem,3vw)]" : "text-[clamp(12px,0.8rem,3.6vw)]"} ${on ? "mod-text" : "text-foreground"}`}
              >
                <span
                  aria-hidden
                  className={`flex h-9 w-12 max-w-full items-center justify-center rounded-full ${on ? "mod-solid mod-icon" : "mod-tint"}`}
                >
                  <Icon className={`size-6 ${on ? "" : "mod-text"}`} strokeWidth={2.4} />
                </span>
                <span className="w-full">{n.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Nível 2: até 3 abas logo abaixo do título, conforme o item ativo. Só 1 subitem ativo. */
export function NavLevel2() {
  const active = useActiveNav();
  const visible = useVisibleMods();
  const loc = useLocation();
  if (!active) return null;
  const item = navItem(active.l1);
  const subs = l2For(item, visible);
  const cur = (loc.search ?? {}) as Record<string, unknown>;
  return (
    <ChipRow
      label={`Partes de ${item.label}`}
      title={item.key === "relatorios" ? "Qual relatório?" : undefined}
      mod={item.mod}
      items={subs.map((x) => {
        // Mantém o que deve continuar ao trocar de aba (ex.: período dos relatórios).
        const carry = Object.fromEntries(
          (x.keep ?? []).filter((k) => cur[k] !== undefined).map((k) => [k, cur[k]]),
        ) as Record<string, string | number>;
        return {
          key: x.key,
          label: x.label,
          mod: x.mod,
          on: active.l2 === x.key,
          target: { ...x.target, search: { ...x.target.search, ...carry } },
        };
      })}
    />
  );
}

/** Linha de abas (Nível 2 e Nível 3). Até 3 lado a lado; 4 ou mais em 2 colunas. */
export function ChipRow({
  label,
  title,
  mod,
  items,
}: {
  label: string;
  /** Título pequeno acima das abas (ajuda quando há 2 linhas de abas, como em Relatórios). */
  title?: string | undefined;
  mod: string;
  items: { key: string; label: string; on: boolean; target: NavTarget; mod?: string | undefined }[];
}) {
  // 4 ou mais: quantas couberem por linha (com letra grande, quebra em mais linhas).
  const cols =
    items.length > 3
      ? `repeat(auto-fit, minmax(${items.length === 5 ? 6 : 4.3}rem, 1fr))`
      : `repeat(${items.length}, minmax(0, 1fr))`;
  return (
    <nav aria-label={label} className={`mod-${mod} px-4 pt-3`}>
      {title ? <p className="mb-1 text-base font-bold">{title}</p> : null}
      <ul className="grid gap-2" style={{ gridTemplateColumns: cols }}>
        {items.map((x) => (
          <li key={x.key} className={`min-w-0 ${x.mod ? `mod-${x.mod}` : ""}`}>
            <Link
              {...linkProps(x.target)}
              aria-current={x.on ? "page" : undefined}
              className={`press flex min-h-12 w-full items-center justify-center rounded-full border-2 px-1 text-center font-bold leading-tight ${items.length > 3 ? "text-sm" : "text-[min(1rem,5vw)]"} ${x.on ? "mod-solid mod-edge" : "bg-card mod-text"}`}
            >
              <span>{x.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
