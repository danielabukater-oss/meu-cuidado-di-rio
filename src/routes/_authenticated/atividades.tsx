import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import {
  Footprints,
  Mic,
  CalendarPlus,
  MessageCircle,
  Contact,
  RotateCcw,
  Minus,
  Plus,
  CalendarClock,
  History,
  Trash2,
  ChevronDown,
  ChevronUp,
  Check,
} from "lucide-react";
import { BigButton, Screen, Success, bigBtn } from "@/components/big-ui";
import { ModuleTabs, tabCls } from "@/components/module-tabs";
import { DataState } from "@/components/data-state";
import { PeriodBar } from "@/components/health-history-ui";
import { VoiceWizard, type WizardStep, type WizardValue } from "@/components/voice-wizard";
import { profileQuery } from "@/lib/profile";
import { buildIcs, downloadIcs, whatsappLink } from "@/lib/phone-links";
import { parsePhone } from "@/lib/voice-tools";
import { logEvent } from "@/lib/logger";
import { useList, useSave } from "@/lib/db";
import {
  ACTS,
  actLine,
  actOf,
  actSummary,
  pastActs,
  upcomingActs,
  type ActFilter,
  type Activity,
} from "@/lib/activities";

export const Route = createFileRoute("/_authenticated/atividades")({
  validateSearch: z.object({
    v: z.enum(["proximos", "marcar", "historico", "relatorio"]).optional(),
    /** 1 = abrir já com o assistente guiado por voz. */
    voz: z.number().optional(),
  }),
  head: () => ({ meta: [{ title: "Exercício e amigos — Cuidar+" }] }),
  component: Atividades,
});

const DAYS = ["Hoje", "Amanhã", "Depois de amanhã"];
const pad = (n: number) => String(n).padStart(2, "0");

type ContactsApi = {
  select: (p: string[], o: { multiple: boolean }) => Promise<{ name?: string[]; tel?: string[] }[]>;
};

type ActTab = "proximos" | "marcar" | "historico";

function AtividadesTabs({ v }: { v: ActTab }) {
  return (
    <ModuleTabs label="Partes de Exercício e amigos">
      {(
        [
          ["proximos", "Próximos", CalendarClock],
          ["marcar", "Marcar", Footprints],
          ["historico", "Histórico", History],
        ] as const
      ).map(([k, t, I]) => (
        <Link
          key={k}
          to="/atividades"
          search={{ v: k }}
          aria-current={v === k ? "page" : undefined}
          className={tabCls(v === k)}
        >
          <I aria-hidden /> {t}
        </Link>
      ))}
    </ModuleTabs>
  );
}

const TITLE = "Exercício e amigos";

function Atividades() {
  const { voz, v } = Route.useSearch();
  // O relatório fica na área Relatórios (barra de baixo); links antigos vão para lá.
  if (v === "relatorio") return <Navigate to="/relatorios" search={{ p: "atividades" }} replace />;
  if (v === "marcar" || voz === 1) return <Marcar />;
  const tab: ActTab = v === "historico" ? "historico" : "proximos";
  return (
    <Screen title={TITLE} back mod="atividades" icon={Footprints} tabs={<AtividadesTabs v={tab} />}>
      {tab === "historico" ? <Historico /> : <Proximos />}
    </Screen>
  );
}

const fmtWhen = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });

function Proximos() {
  const q = useList<Activity>("activities", { order: "starts_at", ascending: true, limit: 200 });
  const { remove } = useSave("activities");
  const { data: p } = useQuery(profileQuery);
  const meuNome = p?.full_name?.split(" ")[0] ?? "Eu";
  const list = upcomingActs(q.data ?? [], new Date());
  return (
    <div className="space-y-4">
      <Link
        to="/atividades"
        search={{ v: "marcar" }}
        className={`${bigBtn("primary")} min-h-16 text-xl`}
      >
        <Plus aria-hidden /> Marcar exercício ou encontro
      </Link>
      <DataState q={q}>
        {list.length ? (
          <ul className="space-y-3" aria-label="Próximos">
            {list.map((a) => {
              const k = actOf(a.kind);
              const lembrete = `Lembrete do Cuidar+: ${k.t.toLowerCase()} ${fmtWhen(a.starts_at)}. Te espero! — ${meuNome}`;
              return (
                <li key={a.id} className="space-y-2 rounded-2xl border-2 bg-card p-4">
                  <p className="text-2xl font-bold">
                    <span aria-hidden>{k.e} </span>
                    {k.t}
                  </p>
                  <p className="text-xl first-letter:uppercase">{fmtWhen(a.starts_at)}</p>
                  <p className="text-lg text-muted-foreground">
                    {k.g === "exercicio" ? "Exercício" : "Encontro"}
                    {a.friend_name
                      ? ` · com ${a.friend_name}`
                      : a.friend_phone
                        ? " · com um amigo"
                        : ""}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {a.friend_phone ? (
                      <a
                        href={whatsappLink(a.friend_phone, lembrete)}
                        target="_blank"
                        rel="noreferrer"
                        className={bigBtn("secondary")}
                      >
                        <MessageCircle aria-hidden /> Lembrar amigo
                      </a>
                    ) : null}
                    <BigButton
                      variant="outline"
                      className={a.friend_phone ? "" : "col-span-2"}
                      onClick={() =>
                        confirm(`Apagar ${k.t.toLowerCase()}?`) && void remove.mutateAsync(a.id)
                      }
                    >
                      <Trash2 aria-hidden /> Apagar
                    </BigButton>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-xl">Nada marcado. Que tal uma caminhada com alguém?</p>
        )}
      </DataState>
    </div>
  );
}

function Historico() {
  const q = useList<Activity>("activities", { order: "starts_at", all: true });
  const { save } = useSave("activities");
  const [days, setDays] = useState(30);
  const [f, setF] = useState<ActFilter>("tudo");
  const [fiz, setFiz] = useState(false);
  const [ok, setOk] = useState<string | null>(null);
  const now = new Date();
  const list = pastActs(q.data ?? [], now, days, f);
  const summary = actSummary(list, days);
  const chip = (on: boolean) =>
    `press flex min-h-12 items-center justify-center rounded-xl border-2 px-2 text-lg font-bold ${on ? "mod-solid mod-edge" : "bg-card"}`;
  const anotar = async (k: string) => {
    await save.mutateAsync({ kind: k, starts_at: new Date(Date.now() - 3700000).toISOString() });
    void logEvent("info", "Ação: atividade feita anotada", { extra: { atividade: k } });
    setOk(`Anotado: ${actOf(k).t}. Muito bem!`);
    setFiz(false);
  };
  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-2xl border-2 bg-card p-3">
        <PeriodBar days={days} onChange={setDays} />
        <div className="space-y-1">
          <p className="text-lg font-bold">Mostrar</p>
          <div role="group" aria-label="O que mostrar" className="grid grid-cols-3 gap-2">
            {(
              [
                ["tudo", "Tudo"],
                ["exercicio", "Exercício"],
                ["encontro", "Encontros"],
              ] as const
            ).map(([k, t]) => (
              <button
                key={k}
                type="button"
                aria-pressed={f === k}
                className={chip(f === k)}
                onClick={() => setF(k)}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      </section>

      {ok ? <Success>{ok}</Success> : null}
      <section className="rounded-2xl border-2 bg-card">
        <button
          type="button"
          aria-expanded={fiz}
          onClick={() => {
            setFiz(!fiz);
            setOk(null);
          }}
          className="press flex min-h-16 w-full items-center gap-3 px-4 text-left"
        >
          <Check className="size-7 shrink-0" aria-hidden />
          <span className="flex-1 text-xl font-bold">Anotar o que fiz hoje</span>
          {fiz ? (
            <ChevronUp className="size-8" aria-hidden />
          ) : (
            <ChevronDown className="size-8" aria-hidden />
          )}
        </button>
        {fiz ? (
          <div className="grid grid-cols-2 gap-2 px-3 pb-3">
            {ACTS.map((x) => (
              <button
                key={x.k}
                type="button"
                disabled={save.isPending}
                onClick={() => void anotar(x.k)}
                className="press flex min-h-16 items-center justify-center gap-2 rounded-xl border-2 bg-card text-lg font-bold"
              >
                <span aria-hidden>{x.e}</span> {x.t}
              </button>
            ))}
          </div>
        ) : null}
      </section>

      <DataState q={q}>
        <div className="space-y-4">
          {summary.length ? (
            <section className="mod-tint rounded-2xl border-2 mod-edge p-4">
              <h2 className="text-xl font-bold">Resumo — principais pontos</h2>
              <ul className="mt-1 list-disc space-y-1 pl-6 text-lg">
                {summary.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </section>
          ) : null}
          {list.length ? (
            <ul className="space-y-2" aria-label="Atividades do mais novo ao mais antigo">
              {list.map((a) => {
                const l = actLine(a);
                return (
                  <li
                    key={a.id}
                    className="flex min-h-16 items-center gap-3 rounded-xl border-2 bg-card px-3 py-2"
                  >
                    <span className="w-14 shrink-0 text-center leading-tight">
                      <span className="block text-lg font-bold">{l.day}</span>
                      <span className="block text-sm">{l.time}</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-lg font-bold">{l.title}</span>
                      <span className="block text-base text-muted-foreground">{l.sub}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-xl">Nada neste período.</p>
          )}
        </div>
      </DataState>
    </div>
  );
}

function Marcar() {
  const { voz } = Route.useSearch();
  const { data: p } = useQuery(profileQuery);
  const [act, setAct] = useState<string | null>(null);
  const [day, setDay] = useState(0);
  const [hour, setHour] = useState(8);
  const [minute, setMinute] = useState(0);
  const [friend, setFriend] = useState({ name: "", phone: "" });
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [saved, setSaved] = useState(false);
  const [wizard, setWizard] = useState(voz === 1);
  // Pedido por voz feito com a tela já aberta: abre o assistente.
  useEffect(() => {
    if (voz === 1) {
      setStep(1);
      setWizard(true);
    }
  }, [voz]);
  const { save } = useSave("activities");

  const a = ACTS.find((x) => x.k === act);
  const when = new Date();
  when.setDate(when.getDate() + day);
  when.setHours(hour, minute, 0, 0);
  const quando = `${DAYS[day]?.toLowerCase()}, ${when.toLocaleDateString("pt-BR", { day: "numeric", month: "long" })}, às ${hour}h${minute ? pad(minute) : ""}`;
  const meuNome = p?.full_name?.split(" ")[0] ?? "Eu";
  const site = typeof window !== "undefined" ? window.location.origin : "";

  // Assistente guiado: o quê → que dia → que horas → celular do amigo (opcional).
  const actRef = useRef(act);
  actRef.current = act;
  const steps: WizardStep[] = [
    {
      id: "act",
      kind: "choice",
      ask: "O que vamos fazer? Por exemplo: caminhada, café ou missa.",
      options: ACTS.map((x) => ({ value: x.k, label: x.t, aliases: x.a })),
    },
    {
      id: "day",
      kind: "choice",
      ask: "Quando? Hoje, amanhã ou depois de amanhã?",
      options: [
        { value: "2", label: "Depois de amanhã" },
        { value: "1", label: "Amanhã", aliases: ["amanha"] },
        { value: "0", label: "Hoje" },
      ],
    },
    {
      id: "time",
      kind: "times",
      ask: "Que horas? Por exemplo: sete da manhã.",
      show: (v) => (Array.isArray(v) ? (v[0] ?? "").replace(":", "h") : String(v)),
    },
    {
      id: "phone",
      kind: "text",
      optional: true,
      ask: "Quer convidar alguém? Fale o celular com DDD. Se não quiser, diga pular.",
      check: (v) => (parsePhone(String(v)) ? undefined : "Não entendi o número."),
      show: (v) => parsePhone(String(v)) ?? String(v),
    },
  ];
  const onValue = (id: string, v: WizardValue) => {
    if (id === "act") {
      setAct(String(v));
      actRef.current = String(v);
    }
    if (id === "day") setDay(Number(v));
    if (id === "time" && Array.isArray(v) && v[0]) {
      const [h, m] = v[0].split(":").map(Number);
      setHour(h ?? 8);
      setMinute(m ?? 0);
    }
    if (id === "phone") setFriend((f) => ({ ...f, phone: parsePhone(String(v)) ?? f.phone }));
  };

  const pickContact = async () => {
    const c = (navigator as unknown as { contacts?: ContactsApi }).contacts;
    if (!c) return;
    try {
      const [r] = await c.select(["name", "tel"], { multiple: false });
      if (r) setFriend({ name: r.name?.[0] ?? "", phone: r.tel?.[0] ?? "" });
    } catch {
      /* usuário cancelou */
    }
  };
  const hasContacts = typeof navigator !== "undefined" && "contacts" in navigator;

  const reset = () => {
    setWizard(false);
    setAct(null);
    setStep(1);
    setSaved(false);
    setFriend({ name: "", phone: "" });
  };

  if (step === 1)
    return (
      <Screen
        title={TITLE}
        back
        mod="atividades"
        icon={Footprints}
        voice={!wizard}
        tabs={<AtividadesTabs v="marcar" />}
      >
        <div className="space-y-5">
          <h2 className="text-2xl font-bold">O que vamos fazer?</h2>
          {wizard ? (
            <VoiceWizard
              title="Marcar atividade"
              steps={steps}
              finishAsk="Pronto. Posso mostrar o convite?"
              onValue={onValue}
              onFinish={() => {
                setWizard(false);
                setStep(actRef.current ? 3 : 1);
              }}
              onClose={() => setWizard(false)}
            />
          ) : (
            <BigButton
              variant="primary"
              className="min-h-16 text-xl"
              onClick={() => setWizard(true)}
            >
              <Mic aria-hidden /> Marcar falando
            </BigButton>
          )}
          <div className="grid grid-cols-2 gap-3">
            {ACTS.map((x) => (
              <button
                key={x.k}
                onClick={() => {
                  setAct(x.k);
                  setStep(2);
                }}
                className="press mod-edge flex min-h-28 flex-col items-center justify-center gap-1 rounded-2xl border-2 bg-card p-2 text-xl font-bold"
              >
                <span className="text-4xl" aria-hidden>
                  {x.e}
                </span>{" "}
                {x.t}
              </button>
            ))}
          </div>
        </div>
      </Screen>
    );

  if (step === 2)
    return (
      <Screen
        title={TITLE}
        back
        mod="atividades"
        icon={Footprints}
        tabs={<AtividadesTabs v="marcar" />}
      >
        <div className="space-y-6">
          <h2 className="text-2xl font-bold">
            <span aria-hidden>{a?.e} </span>
            {a?.t}: quando?
          </h2>
          <div className="grid gap-3">
            {DAYS.map((d, i) => (
              <button
                key={d}
                aria-pressed={day === i}
                onClick={() => setDay(i)}
                className={`min-h-16 rounded-2xl border-2 text-2xl font-bold ${day === i ? "mod-solid mod-edge" : "bg-card"}`}
              >
                {d}
              </button>
            ))}
          </div>
          <div className="space-y-2">
            <p className="text-xl font-bold">Horário</p>
            <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3">
              <BigButton
                variant="outline"
                aria-label="Mais cedo"
                onClick={() => {
                  const t = hour * 60 + minute - 30;
                  setHour(Math.floor(((t + 1440) % 1440) / 60));
                  setMinute(((t % 60) + 60) % 60);
                }}
              >
                <Minus aria-hidden />
              </BigButton>
              <p className="text-center text-5xl font-bold" aria-live="polite">
                {hour}h{minute ? pad(minute) : ""}
              </p>
              <BigButton
                variant="outline"
                aria-label="Mais tarde"
                onClick={() => {
                  const t = (hour * 60 + minute + 30) % 1440;
                  setHour(Math.floor(t / 60));
                  setMinute(t % 60);
                }}
              >
                <Plus aria-hidden />
              </BigButton>
            </div>
          </div>
          <BigButton onClick={() => setStep(3)}>Continuar</BigButton>
          <BigButton variant="outline" onClick={() => setStep(1)}>
            Voltar
          </BigButton>
        </div>
      </Screen>
    );

  const titulo = `${a?.t ?? "Atividade"} ${quando}`;
  const convite = `Oi${friend.name ? ` ${friend.name.split(" ")[0]}` : ""}! É ${meuNome}. Vamos fazer ${a?.t.toLowerCase() ?? "uma atividade"} juntos ${quando}? Responda SIM ou NÃO. 😊 Se quiser, instale o Cuidar+: ${site}`;
  const lembrete = `Lembrete do Cuidar+: ${a?.t.toLowerCase() ?? "nossa atividade"} ${quando}. Te espero! — ${meuNome}`;

  const doSave = () => {
    if (saved) return;
    save.mutate({
      kind: a?.k ?? "passeio",
      starts_at: when.toISOString(),
      friend_name: friend.name || null,
      friend_phone: friend.phone || null,
    });
    setSaved(true);
    void logEvent("info", "Ação: atividade marcada", { extra: { atividade: a?.t ?? "" } });
  };

  return (
    <Screen
      title={TITLE}
      back
      mod="atividades"
      icon={Footprints}
      tabs={<AtividadesTabs v="marcar" />}
    >
      <div className="space-y-5">
        <h2 className="text-2xl font-bold first-letter:uppercase">{titulo}</h2>
        {saved ? <Success>Salvo! Aparece em Próximos.</Success> : null}
        {!saved ? (
          <BigButton onClick={doSave} loading={save.isPending}>
            <Check aria-hidden /> Salvar
          </BigButton>
        ) : null}
        <BigButton
          variant="secondary"
          onClick={() => {
            downloadIcs(
              "cuidar-atividade",
              buildIcs([
                {
                  uid: `atv-${when.getTime()}`,
                  title: `Cuidar+: ${a?.t ?? "Atividade"}`,
                  start: when,
                  durationMin: 60,
                  alarmsMin: [1440, 60],
                },
              ]),
            );
            doSave();
          }}
        >
          <CalendarPlus aria-hidden /> Colocar no calendário do celular
        </BigButton>

        <section className="space-y-3 rounded-2xl border-2 bg-card p-4">
          <h2 className="text-2xl font-bold">Convidar um amigo</h2>
          {hasContacts ? (
            <BigButton variant="outline" onClick={() => void pickContact()}>
              <Contact aria-hidden /> Escolher da minha agenda
            </BigButton>
          ) : null}
          <label htmlFor="tel" className="block text-lg font-bold">
            Celular do amigo (com DDD)
          </label>
          <input
            id="tel"
            type="tel"
            inputMode="numeric"
            value={friend.phone}
            onChange={(e) => setFriend({ ...friend, phone: e.target.value })}
            className="min-h-16 w-full rounded-xl border-2 border-input bg-card px-4 text-2xl"
            placeholder="15 99999-9999"
          />
          {friend.name ? (
            <p className="text-lg">
              Amigo: <b>{friend.name}</b>
            </p>
          ) : null}
          <a
            href={whatsappLink(friend.phone || null, convite)}
            target="_blank"
            rel="noreferrer"
            className={bigBtn("primary")}
          >
            <MessageCircle aria-hidden /> Enviar convite no WhatsApp
          </a>
          <a
            href={whatsappLink(friend.phone || null, lembrete)}
            target="_blank"
            rel="noreferrer"
            className={bigBtn("outline")}
          >
            <MessageCircle aria-hidden /> Mandar lembrete perto da hora
          </a>
        </section>

        <Link to="/atividades" search={{ v: "proximos" }} className={bigBtn("secondary")}>
          <CalendarClock aria-hidden /> Ver meus próximos
        </Link>
        <BigButton variant="outline" onClick={reset}>
          <RotateCcw aria-hidden /> Marcar outra atividade
        </BigButton>
      </div>
    </Screen>
  );
}
