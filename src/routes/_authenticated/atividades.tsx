import { siteUrl } from "@/lib/site";
import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { z } from "zod";
import {
  AlertTriangle,
  CalendarClock,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Contact,
  Footprints,
  History,
  MessageCircle,
  Mic,
  NotebookPen,
  Trash2,
  X,
} from "lucide-react";
import { BigButton, ErrorBox, Field, Screen, Success, bigBtn } from "@/components/big-ui";
import { EasyDate } from "@/components/easy-date";
import { DataState } from "@/components/data-state";
import { DayMap } from "@/components/day-map";
import { Pick } from "@/components/day-rows";
import { ChartCard } from "@/components/area-report";
import { plusDays, quickPast } from "@/lib/easy-date";
import { activitiesReport } from "@/lib/reports";
import { spanDays } from "@/lib/report-period";
import { EasyTime } from "@/components/easy-time";
import { More, useFirst } from "@/components/compact";
import { useVoiceHere } from "@/lib/voice-here";
import {
  VoiceWizard,
  type Values,
  type WizardStep,
  type WizardValue,
} from "@/components/voice-wizard";
import { fillActivity, fillDone, parseMinutes } from "@/lib/voice-fill";
import { normalize } from "@/lib/voice-parser";
import { parseDate } from "@/lib/voice-tools";
import { useList, useSave } from "@/lib/db";
import { logEvent } from "@/lib/logger";
import { dayKey } from "@/lib/med-schedule";
import { buildIcs, downloadIcs, whatsappLink } from "@/lib/phone-links";
import { profileQuery } from "@/lib/profile";
import {
  ACTS,
  ACT_GROUPS,
  FEELINGS,
  doneDays,
  monthWeeks,
  MINUTES,
  RED_FLAGS,
  STATUS_ICON,
  STATUS_TEXT,
  actLine,
  actOf,
  actStatus,
  actSummary,
  googleEventLink,
  nextDays,
  parseActPlace,
  pastActs,
  pendingActs,
  serializeActPlace,
  upcomingActs,
  type ActAfter,
  type Activity,
  type Intensity,
} from "@/lib/activities";

export const Route = createFileRoute("/_authenticated/atividades")({
  validateSearch: z.object({
    v: z.enum(["proximos", "marcar", "fiz", "historico", "registrar", "relatorio"]).optional(),
    /** Atividade a registrar "como foi". */
    id: z.string().optional(),
    /** 1 = abrir já com o assistente guiado por voz. */
    voz: z.number().optional(),
    /** 1 = já abre o formulário de marcar. */
    nova: z.number().optional(),
  }),
  head: () => ({ meta: [{ title: "Exercício — Cuidar+" }] }),
  component: Atividades,
});

const TITLE = "Exercício";
// Cores diferentes: rosa = marcar para depois; verde = já fez (azul é o da voz).
const MARCAR = `${bigBtn("primary")} mod-solid !min-h-16 !text-xl`;
const FIZ = `${bigBtn("secondary")} !min-h-16 !text-xl`;
// Opções para a voz.
const ACT_OPTIONS = ACTS.map((x) => ({ value: x.k, label: x.t, aliases: x.a }));
const INTENSITY_OPTIONS = [
  { value: "leve", label: "Leve", aliases: ["devagar", "tranquilo", "fraco"] },
  { value: "moderada", label: "Moderada", aliases: ["moderado", "medio", "media"] },
  { value: "forte", label: "Forte", aliases: ["pesado", "puxado", "intenso"] },
];
const FEEL_ALIASES: Record<string, string[]> = {
  "Bem / disposto": ["bem", "disposto", "disposta", "otimo", "otima"],
  Cansado: ["cansada", "exausto", "exausta"],
  "Dor nas pernas ou joelhos": ["dor nas pernas", "dor na perna", "dor no joelho", "joelho"],
  "Falta de ar": ["sem ar"],
  Tontura: ["tonto", "tonta"],
  "Dor no peito": ["peito"],
  "Pressão subiu": ["pressao subiu", "pressao alta"],
};
const FEEL_OPTIONS = FEELINGS.map((f) => ({ value: f, label: f, aliases: FEEL_ALIASES[f] ?? [] }));
type ActTab = "proximos" | "marcar" | "historico";

const chip = (on: boolean) =>
  `press flex min-h-14 items-center justify-center gap-1 rounded-xl border-2 px-2 text-center text-lg font-bold leading-tight ${on ? "mod-solid mod-edge" : "bg-card"}`;
const fmtWhen = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });

function Atividades() {
  const { voz, v, id, nova } = Route.useSearch();
  // O relatório fica na área Relatórios (barra de baixo); links antigos vão para lá.
  if (v === "relatorio") return <Navigate to="/relatorios" search={{ p: "atividades" }} replace />;
  if (v === "registrar" && id) return <ComoFoiScreen id={id} />;
  const tab: ActTab =
    voz || v === "fiz" ? "marcar" : v === "marcar" || v === "historico" ? v : "proximos";
  return (
    <Screen title={TITLE} back mod="atividades" icon={Footprints}>
      {tab === "historico" ? (
        <Historico />
      ) : tab === "marcar" ? (
        <MarcarTab key={`${voz}${v}${nova}`} voz={!!voz} fiz={v === "fiz"} nova={!!nova} />
      ) : (
        <Proximos />
      )}
    </Screen>
  );
}

/** Caixa que abre e fecha. */
function Fold({
  title,
  sub,
  open,
  onToggle,
  children,
}: {
  title: ReactNode;
  sub?: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border-2 bg-card">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="press flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-xl font-bold">{title}</span>
          {sub ? <span className="block text-base text-muted-foreground">{sub}</span> : null}
        </span>
        {open ? (
          <ChevronUp className="size-8 shrink-0" aria-hidden />
        ) : (
          <ChevronDown className="size-8 shrink-0" aria-hidden />
        )}
      </button>
      {open ? <div className="space-y-2 px-3 pb-3">{children}</div> : null}
    </section>
  );
}

// ---------- Calendário e convite (o convite é sempre o último) ----------

function CalendarButtons({ a }: { a: Activity }) {
  const k = actOf(a.kind);
  const place = parseActPlace(a.place).place;
  const start = new Date(a.starts_at);
  const title = `Cuidar+: ${k.t}`;
  return (
    <div className="grid grid-cols-2 gap-2">
      <a
        href={googleEventLink(title, start, 60, "Marcado no Cuidar+.", place)}
        target="_blank"
        rel="noreferrer"
        className={`${bigBtn("outline")} px-2 text-base`}
      >
        <CalendarPlus aria-hidden /> Google Agenda
      </a>
      <BigButton
        variant="outline"
        className="px-2 text-base"
        onClick={() =>
          downloadIcs(
            "cuidar-atividade",
            buildIcs([
              {
                uid: `atv-${a.id}`,
                title,
                ...(place ? { location: place } : {}),
                start,
                durationMin: 60,
                alarmsMin: [1440, 60],
              },
            ]),
          )
        }
      >
        <CalendarPlus aria-hidden /> Calendário do celular
      </BigButton>
    </div>
  );
}

type ContactsApi = {
  select: (p: string[], o: { multiple: boolean }) => Promise<{ name?: string[]; tel?: string[] }[]>;
};

function InviteFriend({ a }: { a: Activity }) {
  const { data: p } = useQuery(profileQuery);
  const { save } = useSave("activities");
  const [open, setOpen] = useState(false);
  const [friend, setFriend] = useState({ name: a.friend_name ?? "", phone: a.friend_phone ?? "" });
  const k = actOf(a.kind);
  const meuNome = p?.full_name?.split(" ")[0] ?? "Eu";
  const site = siteUrl();
  const quando = fmtWhen(a.starts_at);
  const convite = `Oi${friend.name ? ` ${friend.name.split(" ")[0]}` : ""}! É ${meuNome}. Vamos fazer ${k.t.toLowerCase()} juntos ${quando}? Responda SIM ou NÃO. 😊 Se quiser, instale o Cuidar+: ${site}`;
  const hasContacts = typeof navigator !== "undefined" && "contacts" in navigator;
  const pick = async () => {
    const c = (navigator as unknown as { contacts?: ContactsApi }).contacts;
    if (!c) return;
    try {
      const [r] = await c.select(["name", "tel"], { multiple: false });
      if (r) setFriend({ name: r.name?.[0] ?? "", phone: r.tel?.[0] ?? "" });
    } catch {
      /* fechou a agenda */
    }
  };
  const send = () => {
    if (friend.name !== (a.friend_name ?? "") || friend.phone !== (a.friend_phone ?? ""))
      void save.mutateAsync({
        id: a.id,
        friend_name: friend.name || null,
        friend_phone: friend.phone.replace(/\D/g, "") || null,
      });
    void logEvent("info", "Ação: convite de atividade enviado");
  };
  return (
    <Fold
      title="Chamar alguém para ir junto (se quiser)"
      sub={a.friend_name ? `Convidado: ${a.friend_name}` : "Pelo WhatsApp"}
      open={open}
      onToggle={() => setOpen(!open)}
    >
      {hasContacts ? (
        <BigButton variant="outline" onClick={() => void pick()}>
          <Contact aria-hidden /> Escolher da minha agenda
        </BigButton>
      ) : null}
      <Field
        id={`fn-${a.id}`}
        label="Nome do amigo"
        value={friend.name}
        onChange={(e) => setFriend({ ...friend, name: e.target.value })}
      />
      <Field
        id={`fp-${a.id}`}
        type="tel"
        inputMode="numeric"
        label="Celular com DDD"
        value={friend.phone}
        onChange={(e) => setFriend({ ...friend, phone: e.target.value })}
      />
      <a
        href={whatsappLink(friend.phone || null, convite)}
        target="_blank"
        rel="noreferrer"
        onClick={send}
        className={bigBtn("whatsapp")}
      >
        <MessageCircle aria-hidden /> Enviar convite no WhatsApp
      </a>
    </Fold>
  );
}

// ---------- Próximos ----------

function Proximos() {
  const q = useList<Activity>("activities", { order: "starts_at", ascending: true, all: true });
  const { remove } = useSave("activities");
  const now = new Date();
  const list = upcomingActs(q.data ?? [], now);
  const pend = pendingActs(q.data ?? [], now);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      <div className="grid gap-2">
        <Link to="/atividades" search={{ v: "marcar", nova: 1 }} className={MARCAR}>
          <CalendarPlus aria-hidden /> Marcar exercício
        </Link>
        <Link to="/atividades" search={{ v: "fiz" }} className={FIZ}>
          <Check aria-hidden /> Já fiz: registrar agora
        </Link>
      </div>
      <DataState q={q}>
        <div className="space-y-3">
          {pend.length ? (
            <Link
              to="/atividades"
              search={{ v: "marcar" }}
              className="block rounded-xl border-2 border-yellow-500 bg-yellow-50 p-3 text-lg"
            >
              ⏳ <b>{pend.length}</b> exercício(s) já passaram. Toque para dizer como foi.
            </Link>
          ) : null}
          {list.length ? (
            <ul className="space-y-3" aria-label="Próximos">
              {list.map((a) => {
                const k = actOf(a.kind);
                const place = parseActPlace(a.place).place;
                const isOpen = open === a.id;
                return (
                  <li key={a.id} className="rounded-2xl border-2 bg-card">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpen(isOpen ? null : a.id)}
                      className="press flex w-full items-center gap-3 p-4 text-left"
                    >
                      <span className="text-4xl" aria-hidden>
                        {k.e}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xl font-bold">{k.t}</span>
                        <span className="block text-lg first-letter:uppercase">
                          {fmtWhen(a.starts_at)}
                        </span>
                        <span className="block text-base text-muted-foreground">
                          {[place, a.friend_name ? `com ${a.friend_name}` : ""]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                      {isOpen ? (
                        <ChevronUp className="size-7 shrink-0" aria-hidden />
                      ) : (
                        <ChevronDown className="size-7 shrink-0" aria-hidden />
                      )}
                    </button>
                    {isOpen ? (
                      <div className="space-y-2 border-t-2 p-3">
                        <CalendarButtons a={a} />
                        <Link
                          to="/atividades"
                          search={{ v: "registrar", id: a.id }}
                          className={bigBtn("secondary")}
                        >
                          <NotebookPen aria-hidden /> Já fiz: contar como foi
                        </Link>
                        <BigButton
                          variant="outline"
                          onClick={() =>
                            confirm(`Apagar ${k.t.toLowerCase()}?`) && void remove.mutateAsync(a.id)
                          }
                        >
                          <Trash2 aria-hidden /> Apagar
                        </BigButton>
                        <InviteFriend a={a} />
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-xl">Nada marcado. Que tal uma caminhada?</p>
          )}
        </div>
      </DataState>
    </div>
  );
}

// ---------- Marcar (como "Registrar consulta"): marcar, falar, já fiz e escolher da lista ----------

function MarcarTab({ voz, fiz, nova }: { voz: boolean; fiz: boolean; nova: boolean }) {
  const q = useList<Activity>("activities", { order: "starts_at", ascending: true, all: true });
  const [mode, setMode] = useState<null | "form" | "voz" | "fiz">(
    fiz ? "fiz" : voz ? "voz" : nova ? "form" : null,
  );
  useVoiceHere(mode ? null : { to: "/atividades", open: () => setMode("voz") });
  const [openPend, setOpenPend] = useState(true);
  const [openNext, setOpenNext] = useState(false);
  const now = new Date();
  const pend = pendingActs(q.data ?? [], now);
  const next = upcomingActs(q.data ?? [], now);
  const toggle = (m: "form" | "voz" | "fiz") => setMode(mode === m ? null : m);
  return (
    <div className="space-y-3">
      {!mode || mode === "form" ? (
        <button
          type="button"
          aria-expanded={mode === "form"}
          className={MARCAR}
          onClick={() => toggle("form")}
        >
          <CalendarPlus aria-hidden /> Marcar exercício
        </button>
      ) : null}
      {mode === "form" ? (
        <AgendarForm key="form" voz={false} onCancel={() => setMode(null)} />
      ) : null}
      {mode === "voz" ? <AgendarForm key="voz" voz onCancel={() => setMode(null)} /> : null}
      {!mode || mode === "fiz" ? (
        <button
          type="button"
          aria-expanded={mode === "fiz"}
          className={FIZ}
          onClick={() => toggle("fiz")}
        >
          <Check aria-hidden /> Já fiz: registrar agora
        </button>
      ) : null}
      {mode === "fiz" ? (
        <div className="rounded-2xl border-2 mod-edge p-3">
          <ComoFoiForm voz={voz && fiz} onCancel={() => setMode(null)} />
        </div>
      ) : null}

      {mode ? null : (
        <DataState q={q}>
          <div className="space-y-3">
            <h2 className="pt-2 text-xl font-bold">Ou escolha um exercício marcado</h2>
            {pend.length ? (
              <Fold
                title={`⏳ Falta dizer como foi (${pend.length})`}
                sub="Já passaram. Toque para registrar."
                open={openPend}
                onToggle={() => setOpenPend(!openPend)}
              >
                <ul className="space-y-2">
                  {pend.map((a) => (
                    <PickRow key={a.id} a={a} />
                  ))}
                </ul>
              </Fold>
            ) : null}
            <Fold
              title={`📅 Marcados (${next.length})`}
              sub={
                next[0]
                  ? `Próximo: ${actOf(next[0].kind).t}, ${fmtWhen(next[0].starts_at)}`
                  : "Nenhum"
              }
              open={openNext}
              onToggle={() => setOpenNext(!openNext)}
            >
              {next.length ? (
                <ul className="space-y-2">
                  {next.map((a) => (
                    <PickRow key={a.id} a={a} />
                  ))}
                </ul>
              ) : (
                <p className="text-lg">Nada marcado.</p>
              )}
            </Fold>
          </div>
        </DataState>
      )}
    </div>
  );
}

function PickRow({ a }: { a: Activity }) {
  const l = actLine(a);
  return (
    <li>
      <Link
        to="/atividades"
        search={{ v: "registrar", id: a.id }}
        className="press flex min-h-16 items-center gap-3 rounded-xl border-2 bg-card px-3 py-2"
      >
        <span className="w-14 shrink-0 text-center leading-tight">
          <span className="block text-lg font-bold">{l.day}</span>
          <span className="block text-sm">{l.time}</span>
        </span>
        <span className="min-w-0 flex-1 text-lg font-bold">{l.title}</span>
        <NotebookPen className="size-7 shrink-0" aria-hidden />
      </Link>
    </li>
  );
}

/** Escolher o exercício: grupos fechados, um aberto por vez. Escolheu, a lista se recolhe. */
function ActPick({ value, onPick }: { value: string | null; onPick: (k: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const chosen = value?.trim() ? actOf(value) : null;
  const own = !!chosen && !ACTS.some((x) => x.k === value);
  if (chosen && !editing)
    return (
      <div className="mod-solid flex min-h-16 items-center gap-3 letrao:flex-wrap rounded-2xl border-2 mod-edge px-3 py-2">
        <span className="text-3xl" aria-hidden>
          {chosen.e}
        </span>
        <span className="min-w-0 flex-1 break-words text-xl font-bold leading-tight letrao:min-w-[60%]">
          {chosen.t}
        </span>
        <button
          type="button"
          className="press min-h-12 shrink-0 rounded-xl border-2 bg-card px-4 text-base font-bold text-foreground letrao:w-full"
          onClick={() => {
            setOpen(null);
            setEditing(true);
          }}
        >
          Trocar
        </button>
      </div>
    );
  return (
    <div className="divide-y-2 overflow-hidden rounded-2xl border-2 bg-card">
      {ACT_GROUPS.map((g, i) => {
        const on = open === g.title;
        const last = i === ACT_GROUPS.length - 1;
        return (
          <div key={g.title}>
            <button
              type="button"
              aria-expanded={on}
              onClick={() => setOpen(on ? null : g.title)}
              className="press flex min-h-16 w-full items-center gap-3 px-3 py-2 text-left"
            >
              <span className="text-2xl letrao:hidden" aria-hidden>
                {g.e}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-bold leading-tight">{g.title}</span>
                <span className="block truncate text-base leading-snug text-muted-foreground">
                  {g.acts.map((x) => x.t).join(", ")}
                  {last ? " ou escrever" : ""}
                </span>
              </span>
              {on ? (
                <ChevronUp className="size-7 shrink-0" aria-hidden />
              ) : (
                <ChevronDown className="size-7 shrink-0" aria-hidden />
              )}
            </button>
            {on ? (
              <div className="space-y-2 px-3 pb-3">
                {g.acts.map((x) => (
                  <button
                    key={x.k}
                    type="button"
                    aria-pressed={value === x.k}
                    onClick={() => {
                      onPick(x.k);
                      setEditing(false);
                    }}
                    className={`press flex min-h-14 w-full items-center gap-3 rounded-xl border-2 px-3 text-left text-lg font-bold ${value === x.k ? "mod-solid mod-edge" : "bg-background"}`}
                  >
                    <span className="text-2xl letrao:hidden" aria-hidden>
                      {x.e}
                    </span>
                    {x.t}
                  </button>
                ))}
                {last ? (
                  <Field
                    id="act-outro-nome"
                    label="Não achou? Escreva o nome"
                    maxLength={40}
                    value={own ? (value ?? "") : ""}
                    onChange={(e) => {
                      // Só recolhe ao sair do campo, para não atrapalhar quem digita.
                      setEditing(true);
                      onPick(e.target.value);
                    }}
                    onBlur={() => setEditing(false)}
                  />
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/** Marcar: o quê → que dia → que horas → onde (se quiser) → Salvar. */
function AgendarForm({ voz, onCancel }: { voz: boolean; onCancel: () => void }) {
  const { upsert } = useSave("activities");
  const today = new Date();
  const days = nextDays(today, 7);
  const [act, setAct] = useState<string | null>(null);
  const [day, setDay] = useState(days[0]!.key);
  const [other, setOther] = useState(false);
  const [time, setTime] = useState("");
  const [place, setPlace] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState<Activity | null>(null);
  const [wizard, setWizard] = useState(voz);
  useVoiceHere({ to: "/atividades", v: "marcar", open: () => setWizard(true) });

  useEffect(() => {
    if (voz) setWizard(true);
  }, [voz]);

  /** Mostra o erro na tela e devolve para o assistente de voz falar. */
  const fail = (t: string) => {
    setErr(t);
    return t;
  };
  const salvar = async (): Promise<string | undefined> => {
    const name = act?.trim();
    if (!name) return fail("Escolha o que vai fazer.");
    if (!time) return fail("Escolha o horário.");
    const starts = new Date(`${day}T${time}`);
    if (starts.getTime() < Date.now() - 3600000)
      return fail("Esse horário já passou. Para algo que já fez, use “Já fiz: registrar agora”.");
    const a: Activity = {
      id: crypto.randomUUID(),
      kind: name,
      starts_at: starts.toISOString(),
      place: place.trim() || null,
    };
    setErr(null);
    try {
      await upsert.mutateAsync({ onConflict: "id", rows: [{ ...a }] });
      void logEvent("info", "Ação: atividade marcada", { extra: { atividade: name } });
      setSaved(a);
    } catch {
      return fail("Não consegui salvar. Confira a internet e tente de novo.");
    }
    return undefined;
  };

  const steps: WizardStep[] = [
    {
      id: "act",
      label: "O que",
      words: ["atividade"],
      kind: "choice",
      ask: "O que vamos fazer? Por exemplo: caminhada, academia ou yoga.",
      options: ACT_OPTIONS,
    },
    {
      id: "day",
      label: "Dia",
      words: ["data"],
      kind: "text",
      // Sem dia: hoje, se o horário ainda vai chegar; senão amanhã.
      assume: (v) => {
        const h = Array.isArray(v["time"]) ? (v["time"][0] ?? "") : "";
        const d = new Date();
        const later =
          `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` < h;
        return (later ? days[0] : days[1])?.key;
      },
      ask: "Que dia? Hoje, amanhã, ou outro dia?",
      parse: (t) => parseDate(t),
      show: (v) =>
        new Date(`${String(v)}T12:00`).toLocaleDateString("pt-BR", {
          weekday: "long",
          day: "numeric",
          month: "long",
        }),
    },
    {
      id: "time",
      label: "Horário",
      words: ["hora", "horas"],
      kind: "times",
      single: true,
      assume: (v) =>
        v["day"] === days[0]?.key
          ? [`${String(Math.min(23, new Date().getHours() + 1)).padStart(2, "0")}:00`]
          : ["08:00"],
      ask: "Que horas? Por exemplo: sete da manhã.",
    },
    {
      id: "place",
      label: "Onde",
      words: ["lugar", "local", "endereco"],
      kind: "text",
      optional: true,
      ask: "Onde vai ser?",
    },
  ];
  const onValue = (id: string, v: WizardValue) => {
    if (id === "act") setAct(String(v));
    if (id === "day" && v) {
      setDay(String(v));
      setOther(!days.slice(0, 3).some((d) => d.key === v));
    }
    if (id === "time" && Array.isArray(v) && v[0]) setTime(v[0]);
    if (id === "place") setPlace(String(v));
  };

  if (saved) {
    const k = actOf(saved.kind);
    return (
      <div className="space-y-3 rounded-2xl border-2 mod-edge p-3">
        <Success>
          Salvo! {k.e} {k.t},{" "}
          <span className="first-letter:uppercase">{fmtWhen(saved.starts_at)}</span>. Aparece em
          Próximos.
        </Success>
        <p className="text-lg font-bold">Colocar no calendário (se quiser)</p>
        <CalendarButtons a={saved} />
        <Link to="/atividades" search={{ v: "proximos" }} className={bigBtn("secondary")}>
          <CalendarClock aria-hidden /> Ver meus próximos
        </Link>
        <InviteFriend a={saved} />
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-2xl border-2 mod-edge p-3">
      {wizard ? (
        <VoiceWizard
          title="Marcar exercício"
          example="caminhada amanhã às sete da manhã no parque."
          steps={steps}
          extract={(t) => fillActivity(t, ACT_OPTIONS, new Date())}
          onValue={onValue}
          onFinish={salvar}
          onClose={() => setWizard(false)}
        />
      ) : null}
      <fieldset className="space-y-2">
        <legend className="text-xl font-bold">1. O que vai fazer?</legend>
        <ActPick value={act} onPick={setAct} />
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-xl font-bold">2. Que dia?</legend>
        <div role="group" aria-label="Dia" className="grid grid-cols-4 gap-2 letrao:grid-cols-2">
          {days.slice(0, 3).map((d) => (
            <button
              key={d.key}
              type="button"
              aria-pressed={!other && day === d.key}
              onClick={() => {
                setOther(false);
                setDay(d.key);
              }}
              className={`press flex min-h-16 flex-col items-center justify-center rounded-xl border-2 leading-tight ${!other && day === d.key ? "mod-solid mod-edge" : "bg-card"}`}
            >
              <span className="text-base font-bold">{d.label}</span>
              <span className="text-sm">{d.sub}</span>
            </button>
          ))}
          <button
            type="button"
            aria-pressed={other}
            onClick={() => setOther(true)}
            className={`press min-h-16 rounded-xl border-2 text-base font-bold ${other ? "mod-solid mod-edge" : "bg-card"}`}
          >
            Outro dia
          </button>
        </div>
        {other ? (
          <EasyDate
            id="act-outro"
            label="Outro dia"
            hideLabel
            side="future"
            min={dayKey(today)}
            value={day}
            onChange={(d) => d && setDay(d)}
          />
        ) : null}
      </fieldset>
      <EasyTime value={time} onChange={setTime} label="3. Que horas?" />
      <More title="Onde vai ser?" sub={place || "Se quiser"}>
        <Field
          id="act-place"
          label="Lugar"
          placeholder="Ex.: praça, academia do bairro"
          value={place}
          onChange={(e) => setPlace(e.target.value)}
        />
      </More>
      {err ? <ErrorBox>{err}</ErrorBox> : null}
      <BigButton loading={upsert.isPending} onClick={() => void salvar()}>
        <Check aria-hidden /> Salvar
      </BigButton>
      <BigButton variant="outline" onClick={onCancel}>
        <X aria-hidden /> Cancelar
      </BigButton>
    </div>
  );
}

// ---------- Como foi (como o registro da consulta) ----------

function ComoFoiScreen({ id }: { id: string }) {
  const q = useList<Activity>("activities", { order: "starts_at", all: true });
  const a = q.data?.find((x) => x.id === id);
  return (
    <Screen title={TITLE} back mod="atividades" icon={Footprints}>
      <DataState q={q}>
        {a ? <ComoFoiForm a={a} /> : <p className="text-xl">Exercício não encontrado.</p>}
      </DataState>
    </Screen>
  );
}

function ComoFoiForm({
  a,
  voz = false,
  onCancel,
}: {
  a?: Activity;
  voz?: boolean;
  onCancel?: () => void;
}) {
  const [wizard, setWizard] = useState(voz);
  useVoiceHere({ to: "/atividades", v: "fiz", open: () => setWizard(true) });

  const nav = Route.useNavigate();
  const { save, upsert } = useSave("activities");
  const prev = parseActPlace(a?.place);
  const af = prev.after;
  const [kind, setKind] = useState<string | null>(a?.kind ?? null);
  const [done, setDone] = useState<boolean | undefined>(af?.done ?? (a ? undefined : true));
  const [minutes, setMinutes] = useState<number | undefined>(af?.minutes);
  const [other, setOther] = useState("");
  const [intensity, setIntensity] = useState<Intensity | undefined>(af?.intensity);
  const [feel, setFeel] = useState<string[]>(af?.feel ?? []);
  const [notes, setNotes] = useState(af?.notes ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const today = dayKey(new Date());
  const old = a ? new Date(a.starts_at) : null;
  const oldDay = old ? dayKey(old) : today;
  // Marcado para depois e já fez: vale hoje.
  const [day, setDay] = useState(oldDay > today ? today : oldDay);
  const oldTime = old
    ? `${String(old.getHours()).padStart(2, "0")}:${String(old.getMinutes()).padStart(2, "0")}`
    : "";
  const [time, setTime] = useState(oldDay > today ? "" : oldTime);
  const flags = feel.filter((f) => RED_FLAGS.includes(f));
  const k = kind ? actOf(kind) : null;

  /** Mostra o erro na tela e devolve para o assistente de voz falar. */
  const fail = (t: string) => {
    setErr(t);
    return t;
  };
  const salvar = async (): Promise<string | undefined> => {
    const name = kind?.trim();
    if (!name) return fail("Escolha o que foi feito.");
    if (done === undefined) return fail("Responda se foi feito: Sim ou Não.");
    if (!day) return fail("Diga o dia.");
    if (done && day > today) return fail("Esse dia ainda não chegou.");
    // Sem hora: agora (hoje) ou meio-dia (outro dia).
    const at = day === today && !time ? new Date() : new Date(`${day}T${time || "12:00"}`);
    const starts_at = !done && a ? a.starts_at : (at > new Date() ? new Date() : at).toISOString();
    const mins = minutes ?? (other ? Number(other.replace(/\D/g, "")) || 0 : 0);
    const after: ActAfter = {
      done,
      at: new Date().toISOString(),
      ...(done && mins ? { minutes: mins } : {}),
      ...(done && intensity ? { intensity } : {}),
      ...(done && feel.length ? { feel } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    };
    const place = serializeActPlace({ place: prev.place, after });
    setErr(null);
    try {
      if (a) await save.mutateAsync({ id: a.id, kind: name, place, starts_at });
      else
        await upsert.mutateAsync({
          onConflict: "id",
          rows: [
            {
              id: crypto.randomUUID(),
              kind: name,
              starts_at,
              place,
            },
          ],
        });
      void logEvent("info", "Ação: atividade registrada", {
        extra: { atividade: name, feito: String(done) },
      });
      setOk(true);
    } catch {
      return fail("Não consegui salvar. Confira a internet e tente de novo.");
    }
    return undefined;
  };

  const did = (v: Values) => v["done"] !== false;
  const steps: WizardStep[] = [
    ...(a
      ? []
      : ([
          {
            id: "act",
            label: "O que fez",
            words: ["atividade", "exercicio"],
            kind: "choice",
            ask: "O que você fez? Por exemplo: caminhada ou ginástica.",
            options: ACT_OPTIONS,
          },
        ] satisfies WizardStep[])),
    {
      id: "done",
      label: "Foi feito",
      kind: "yesno",
      initial: done,
      ask: "Você fez? Diga sim ou não.",
    },
    {
      id: "minutes",
      label: "Tempo",
      words: ["minutos", "duracao"],
      kind: "number",
      optional: true,
      initial: minutes,
      when: did,
      ask: "Por quanto tempo? Por exemplo: meia hora.",
      parse: parseMinutes,
      show: (v) => `${v} minutos`,
      check: (v) => (Number(v) > 0 && Number(v) <= 600 ? undefined : "Tempo estranho."),
    },
    {
      id: "intensity",
      label: "Intensidade",
      kind: "choice",
      optional: true,
      initial: intensity,
      when: did,
      ask: "Foi leve, moderado ou forte?",
      options: INTENSITY_OPTIONS,
    },
    {
      id: "feel",
      label: "Como se sentiu",
      words: ["senti", "sensacao"],
      kind: "multi",
      optional: true,
      ...(feel.length ? { initial: feel } : {}),
      when: did,
      ask: "Como você se sentiu?",
      options: FEEL_OPTIONS,
    },
  ];
  const onValue = (id: string, v: WizardValue) => {
    if (id === "act") setKind(String(v));
    if (id === "done" && typeof v === "boolean") setDone(v);
    if (id === "minutes") setMinutes(typeof v === "number" ? v : undefined);
    if (id === "intensity") setIntensity(v ? (v as Intensity) : undefined);
    if (id === "feel") setFeel(Array.isArray(v) ? v.map(String) : []);
  };

  if (ok)
    return (
      <div className="space-y-3">
        <Success>Registrado! Fica no Histórico e no Relatório.</Success>
        {flags.length ? (
          <ErrorBox>
            Você marcou {flags.join(", ").toLowerCase()}. Conte ao seu médico. Se estiver sentindo
            isso agora, pare e peça ajuda (SAMU 192).
          </ErrorBox>
        ) : null}
        <BigButton variant="secondary" onClick={() => void nav({ search: { v: "historico" } })}>
          <History aria-hidden /> Ver o histórico
        </BigButton>
        {onCancel ? (
          <BigButton variant="outline" onClick={onCancel}>
            Fechar
          </BigButton>
        ) : null}
      </div>
    );

  const yesNo = (v: boolean) => (
    <button
      type="button"
      aria-pressed={done === v}
      onClick={() => setDone(v)}
      className={chip(done === v)}
    >
      {v ? "Sim" : "Não"}
    </button>
  );

  return (
    <div className="space-y-3">
      {wizard ? (
        <VoiceWizard
          title="Como foi"
          example={
            a
              ? "fiz sim, meia hora, leve, me senti bem."
              : "caminhada de meia hora, leve, me senti bem."
          }
          steps={steps}
          extract={(t) => {
            const { act, ...rest } = fillDone(t, ACT_OPTIONS, INTENSITY_OPTIONS, FEEL_OPTIONS);
            const no = /\bnao (fiz|fui|deu|consegui|foi)\b/.test(normalize(t));
            const yes = /\b(fiz|fui|consegui)\b/.test(normalize(t));
            if (!a && /\bontem\b/.test(normalize(t))) setDay(plusDays(today, -1));
            return {
              ...(no || yes ? { done: !no } : {}),
              ...(no ? {} : rest),
              ...(act && !a ? { act } : {}),
            };
          }}
          onValue={onValue}
          onFinish={salvar}
          onClose={() => setWizard(false)}
        />
      ) : null}
      {a ? (
        <p className="text-xl">
          <b>
            {k?.e} {k?.t}
          </b>{" "}
          — <span className="first-letter:uppercase">{fmtWhen(a.starts_at)}</span>
        </p>
      ) : (
        <fieldset className="space-y-2">
          <legend className="text-xl font-bold">O que você fez?</legend>
          <ActPick value={kind} onPick={setKind} />
        </fieldset>
      )}
      {a ? (
        <fieldset className="space-y-2">
          <legend className="text-xl font-bold">Foi feito?</legend>
          <div className="grid grid-cols-2 gap-2">
            {yesNo(true)}
            {yesNo(false)}
          </div>
        </fieldset>
      ) : null}
      {done ? (
        <>
          <EasyDate
            id="act-dia"
            label="Que dia foi?"
            side="past"
            quick={quickPast(today)}
            max={today}
            value={day}
            onChange={setDay}
          />
          <fieldset className="space-y-2">
            <legend className="text-xl font-bold">Quanto tempo?</legend>
            <div className="grid grid-cols-3 gap-2 letrao:grid-cols-2">
              {MINUTES.map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={minutes === m}
                  onClick={() => {
                    setMinutes(minutes === m ? undefined : m);
                    setOther("");
                  }}
                  className={chip(minutes === m)}
                >
                  {m} min
                </button>
              ))}
              <input
                aria-label="Outro tempo em minutos"
                inputMode="numeric"
                placeholder="Outro"
                value={other}
                onChange={(e) => {
                  setOther(e.target.value);
                  setMinutes(undefined);
                }}
                className="min-h-14 rounded-xl border-2 border-input bg-card px-2 text-center text-lg"
              />
            </div>
          </fieldset>
          <fieldset className="space-y-2">
            <legend className="text-xl font-bold">Foi puxado?</legend>
            <div className="grid grid-cols-3 gap-2 letrao:grid-cols-2">
              {(["leve", "moderada", "forte"] as const).map((i) => (
                <button
                  key={i}
                  type="button"
                  aria-pressed={intensity === i}
                  onClick={() => setIntensity(intensity === i ? undefined : i)}
                  className={chip(intensity === i)}
                >
                  {i === "leve" ? "Leve" : i === "moderada" ? "Médio" : "Forte"}
                </button>
              ))}
            </div>
          </fieldset>
          <More title="Que horas foi" sub={time ? time.replace(":", "h") : "Se quiser"}>
            <EasyTime value={time} onChange={setTime} />
          </More>
        </>
      ) : null}
      <More
        title="Como se sentiu"
        sub={[...feel, notes].filter(Boolean).join(" · ") || "Se quiser contar"}
      >
        {done ? (
          <>
            <fieldset className="space-y-2">
              <legend className="text-xl font-bold">Como se sentiu? (pode marcar vários)</legend>
              <div className="grid grid-cols-2 gap-2">
                {FEELINGS.map((f) => (
                  <button
                    key={f}
                    type="button"
                    aria-pressed={feel.includes(f)}
                    onClick={() =>
                      setFeel(feel.includes(f) ? feel.filter((x) => x !== f) : [...feel, f])
                    }
                    className={chip(feel.includes(f))}
                  >
                    {f}
                  </button>
                ))}
              </div>
              {flags.length ? (
                <p className="flex items-start gap-2 rounded-xl border-2 border-destructive p-3 text-lg">
                  <AlertTriangle className="mt-0.5 size-6 shrink-0 text-destructive" aria-hidden />
                  Se estiver sentindo isso agora, pare e peça ajuda (SAMU 192). Conte ao seu médico.
                </p>
              ) : null}
            </fieldset>
          </>
        ) : null}
        <Field
          id="act-notes"
          label="Observação para o médico"
          placeholder="Ex.: senti o joelho na subida"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </More>
      {err ? <ErrorBox>{err}</ErrorBox> : null}
      <BigButton loading={save.isPending || upsert.isPending} onClick={() => void salvar()}>
        <Check aria-hidden /> Salvar
      </BigButton>
      {onCancel ? (
        <BigButton variant="outline" onClick={onCancel}>
          <X aria-hidden /> Cancelar
        </BigButton>
      ) : null}
    </div>
  );
}

// ---------- Histórico (mesmo padrão de Como estou) ----------

function Historico() {
  const q = useList<Activity>("activities", { order: "starts_at", all: true });
  const { remove } = useSave("activities");
  const now = new Date();
  const today = dayKey(now);
  const [range, setRange] = useState("30");
  const [dates, setDates] = useState({ from: plusDays(today, -29), to: today });
  const [kind, setKind] = useState("*");
  const [intensity, setIntensity] = useState("*");
  const [open, setOpen] = useState<string | null>(null);
  const { from, to } =
    range === "datas" ? dates : { from: plusDays(today, 1 - Number(range)), to: today };
  const days = spanDays(from, to);
  const all = pastActs(q.data ?? [], now, { from, to });
  const kinds = [...new Set(all.map((a) => a.kind))].sort((a, b) =>
    actOf(a).t.localeCompare(actOf(b).t, "pt-BR"),
  );
  const only = kinds.includes(kind) ? kind : "*";
  const list = pastActs(all, now, { from, to, kind: only, intensity });
  const [first, more] = useFirst(list, 5);
  const report = activitiesReport(list, days, to < today ? new Date(`${to}T23:59:59`) : now);
  const summary = actSummary(list, days, now);
  const done = doneDays(list, now);
  const minutes = [...done.values()].reduce((x, y) => x + y, 0);
  const times = list.filter((a) => actStatus(a, now) === "feito").length;
  const big = (n: string, label: string) => (
    <div className="rounded-xl border-2 bg-card p-2 text-center">
      <dd className="text-2xl font-bold">{n}</dd>
      <dt className="text-base leading-tight">{label}</dt>
    </div>
  );
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-2">
        <Pick
          label="Período"
          value={range}
          empty="30"
          options={[
            { key: "7", label: "7 dias" },
            { key: "30", label: "30 dias" },
            { key: "90", label: "3 meses" },
            { key: "180", label: "6 meses" },
            { key: "365", label: "1 ano" },
            { key: "datas", label: "Outras datas" },
          ]}
          onChange={(v) => {
            if (v === "datas") setDates({ from, to });
            setRange(v);
          }}
        />
        <Pick
          label="Exercício"
          all="Todos"
          value={only}
          options={kinds.map((k) => ({ key: k, label: actOf(k).t }))}
          onChange={setKind}
        />
        <Pick
          label="Intensidade"
          all="Todas"
          value={intensity}
          options={[
            { key: "leve", label: "Leve" },
            { key: "moderada", label: "Médio" },
            { key: "forte", label: "Forte" },
          ]}
          onChange={setIntensity}
        />
      </div>
      {range === "datas" ? (
        <div className="space-y-2">
          <EasyDate
            id="act-de"
            label="De"
            compact
            side="past"
            value={dates.from}
            onChange={(d) => d && setDates({ from: d, to: d > dates.to ? d : dates.to })}
          />
          <EasyDate
            id="act-ate"
            label="Até"
            compact
            side="past"
            value={dates.to}
            onChange={(d) => d && setDates({ from: d < dates.from ? d : dates.from, to: d })}
          />
        </div>
      ) : null}
      <DataState q={q}>
        <div className="space-y-4">
          {times ? (
            <>
              <dl className="grid grid-cols-3 gap-2 letrao:grid-cols-1">
                {big(String(done.size), done.size === 1 ? "dia" : "dias")}
                {big(String(times), times === 1 ? "vez" : "vezes")}
                {big(String(minutes), "minutos")}
              </dl>
              <DayMap key={`${from}${to}`} days={done} from={from} to={to} />
              {report.charts
                .filter((c) => c.items.some((i) => i.value > 0))
                .map((c) => (
                  <ChartCard key={c.title} chart={c} />
                ))}
            </>
          ) : null}
          {summary.length ? (
            <More title="Resumo" sub={summary[0]}>
              <ul className="list-disc space-y-1 pl-6 text-lg">
                {summary.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </More>
          ) : null}
          {list.length ? <h2 className="text-xl font-bold">Todos os registros</h2> : null}
          {list.length ? (
            <>
              <ul className="space-y-2" aria-label="Exercícios do mais novo ao mais antigo">
                {first.map((a) => {
                  const l = actLine(a, now);
                  const isOpen = open === a.id;
                  const st = actStatus(a, now);
                  const af = parseActPlace(a.place).after;
                  return (
                    <li key={a.id} className="rounded-xl border-2 bg-card">
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setOpen(isOpen ? null : a.id)}
                        className="press flex min-h-16 w-full items-center gap-3 px-3 py-2 text-left"
                      >
                        <span className="w-14 shrink-0 text-center leading-tight">
                          <span className="block text-lg font-bold">{l.day}</span>
                          <span className="block text-sm">{l.time}</span>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-lg font-bold">{l.title}</span>
                          <span className="block text-base text-muted-foreground">{l.sub}</span>
                        </span>
                        <span className="text-2xl" role="img" aria-label={STATUS_TEXT[st]}>
                          {STATUS_ICON[st]}
                        </span>
                      </button>
                      {isOpen ? (
                        <div className="space-y-2 border-t-2 p-3 text-lg">
                          {af?.notes ? <p>Observação: {af.notes}</p> : null}
                          <div className="grid grid-cols-2 gap-2">
                            <Link
                              to="/atividades"
                              search={{ v: "registrar", id: a.id }}
                              className={`${bigBtn(st === "pendente" ? "primary" : "outline")} px-2 text-base`}
                            >
                              <NotebookPen aria-hidden />
                              {st === "pendente" ? "Contar como foi" : "Editar"}
                            </Link>
                            <BigButton
                              variant="outline"
                              className="px-2 text-base"
                              onClick={() =>
                                confirm("Apagar este registro?") && void remove.mutateAsync(a.id)
                              }
                            >
                              <Trash2 aria-hidden /> Apagar
                            </BigButton>
                          </div>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              {more}
            </>
          ) : (
            <p className="text-xl">Nada neste período.</p>
          )}
        </div>
      </DataState>
    </div>
  );
}
