import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import {
  BarChart3,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Footprints,
  HeartPulse,
  Home,
  Menu,
  Pill,
  Settings,
  Siren,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";

// Menu lateral (☰): "Início" e a árvore de todas as partes do app, com grupos que abrem e
// fecham. Fica no lugar da casinha, no topo de cada parte.

type Item = { label: string; to: string; search?: Record<string, string> };
type Group = {
  key: string;
  label: string;
  icon: LucideIcon;
  mod: string;
  to: string;
  items: Item[];
};

export const MENU: Group[] = [
  {
    key: "remedios",
    label: "Meus remédios",
    icon: Pill,
    mod: "remedios",
    to: "/remedios",
    items: [
      { label: "Agenda de hoje", to: "/remedios", search: { v: "agenda" } },
      { label: "Lista de remédios e alarmes", to: "/remedios", search: { v: "lista" } },
      { label: "Cadastrar remédio", to: "/remedios", search: { v: "novo" } },
      { label: "Histórico", to: "/remedios", search: { v: "historico" } },
    ],
  },
  {
    key: "como",
    label: "Como estou",
    icon: HeartPulse,
    mod: "como",
    to: "/como-estou",
    items: [
      { label: "Se sentindo", to: "/como-estou", search: { v: "sentir" } },
      { label: "Medições", to: "/como-estou", search: { v: "medir" } },
      { label: "Histórico", to: "/como-estou", search: { v: "historico" } },
    ],
  },
  {
    key: "consultas",
    label: "Minhas consultas",
    icon: CalendarDays,
    mod: "consultas",
    to: "/consultas",
    items: [
      { label: "Próximas", to: "/consultas", search: { tab: "proximas" } },
      { label: "Histórico", to: "/consultas", search: { tab: "historico" } },
      { label: "Registrar consulta", to: "/consultas", search: { tab: "registrar" } },
    ],
  },
  {
    key: "atividades",
    label: "Atividades e amigos",
    icon: Footprints,
    mod: "atividades",
    to: "/atividades",
    items: [{ label: "Marcar atividade", to: "/atividades", search: { v: "marcar" } }],
  },
  {
    key: "familia",
    label: "Minha família",
    icon: Users,
    mod: "familia",
    to: "/familia",
    items: [{ label: "Contatos de emergência", to: "/familia", search: { v: "contatos" } }],
  },
  {
    key: "relatorios",
    label: "Relatórios",
    icon: BarChart3,
    mod: "neutro",
    to: "/relatorios",
    items: [
      { label: "Remédios", to: "/relatorios", search: { p: "remedios" } },
      { label: "Como estou", to: "/relatorios", search: { p: "como" } },
      { label: "Consultas", to: "/relatorios", search: { p: "consultas" } },
      { label: "Atividades", to: "/relatorios", search: { p: "atividades" } },
      { label: "Família", to: "/relatorios", search: { p: "familia" } },
    ],
  },
  {
    key: "config",
    label: "Configurações",
    icon: Settings,
    mod: "neutro",
    to: "/configuracoes",
    items: [
      { label: "Meus dados", to: "/configuracoes", search: { aba: "dados" } },
      { label: "Saúde", to: "/configuracoes", search: { aba: "saude" } },
      { label: "Leitura (letra e contraste)", to: "/configuracoes", search: { aba: "leitura" } },
      { label: "App e conta", to: "/configuracoes", search: { aba: "app" } },
    ],
  },
];

/** Grupo da tela atual (fica aberto ao abrir o menu). */
export const groupOf = (path: string) => MENU.find((g) => path.startsWith(g.to))?.key;

const rowCls =
  "press flex min-h-14 w-full items-center gap-3 rounded-xl px-3 text-left text-lg font-bold";

export function AppMenu() {
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  const current = groupOf(loc.pathname);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const closeRef = useRef<HTMLButtonElement>(null);

  // Ao abrir: grupo atual aberto, foco no botão Fechar; Esc fecha.
  useEffect(() => {
    if (!open) return;
    setOpenGroups(current ? { [current]: true } : {});
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, current]);

  // Fecha ao trocar de tela.
  useEffect(() => setOpen(false), [loc.pathname, loc.searchStr]);

  const allOpen = MENU.every((g) => openGroups[g.key]);
  const setAll = (v: boolean) => setOpenGroups(Object.fromEntries(MENU.map((g) => [g.key, v])));

  return (
    <>
      <button
        type="button"
        aria-label="Abrir o menu"
        aria-expanded={open}
        aria-controls="menu-lateral"
        onClick={() => setOpen(true)}
        className="press flex min-h-16 w-16 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border-2 bg-card text-sm font-bold"
      >
        <Menu className="size-7" aria-hidden />
        Menu
      </button>
      {open ? (
        <div className="fixed inset-0 z-50 flex" role="presentation">
          <div
            className="absolute inset-0 bg-black/50"
            aria-hidden
            onClick={() => setOpen(false)}
          />
          <nav
            id="menu-lateral"
            role="dialog"
            aria-modal="true"
            aria-label="Menu do Cuidar+"
            className="relative flex h-full w-[88%] max-w-sm flex-col overflow-y-auto bg-background pb-[env(safe-area-inset-bottom)] pt-[max(0.5rem,env(safe-area-inset-top))] shadow-xl"
          >
            <div className="flex items-center gap-2 border-b-2 px-3 pb-2">
              <p className="flex-1 text-2xl font-bold">Menu</p>
              <button
                ref={closeRef}
                type="button"
                onClick={() => setOpen(false)}
                className="press flex min-h-14 items-center gap-2 rounded-xl border-2 bg-card px-3 text-lg font-bold"
              >
                <X className="size-6" aria-hidden /> Fechar
              </button>
            </div>
            <div className="space-y-1 p-2">
              <Link to="/app" className={`${rowCls} border-2 bg-card`}>
                <Home className="size-7" aria-hidden /> Início
              </Link>
              <button
                type="button"
                onClick={() => setAll(!allOpen)}
                className="press min-h-12 w-full rounded-xl px-3 text-left text-base font-semibold underline"
              >
                {allOpen ? "Fechar todos os grupos" : "Abrir todos os grupos"}
              </button>
              <ul className="space-y-1">
                {MENU.map((g) => {
                  const isOpen = !!openGroups[g.key];
                  const Icon = g.icon;
                  return (
                    <li key={g.key} className={`mod-${g.mod} rounded-xl border-2`}>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setOpenGroups({ ...openGroups, [g.key]: !isOpen })}
                        className={`${rowCls} ${g.key === current ? "mod-tint" : ""}`}
                      >
                        <Icon className="mod-text size-7 shrink-0" aria-hidden />
                        <span className="flex-1">{g.label}</span>
                        {isOpen ? (
                          <ChevronDown className="size-7 shrink-0" aria-hidden />
                        ) : (
                          <ChevronRight className="size-7 shrink-0" aria-hidden />
                        )}
                      </button>
                      {isOpen ? (
                        <ul className="space-y-1 border-t-2 py-1 pl-6 pr-1">
                          {g.items.map((i) => (
                            <li key={i.label}>
                              <Link
                                to={i.to as "/app"}
                                search={i.search as never}
                                className={`${rowCls} font-semibold`}
                              >
                                <span aria-hidden>•</span> {i.label}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              <Link
                to="/sos"
                className={`${rowCls} mt-3 border-2 border-destructive text-destructive`}
              >
                <Siren className="size-7" aria-hidden /> SOS — pedir ajuda
              </Link>
            </div>
          </nav>
        </div>
      ) : null}
    </>
  );
}
