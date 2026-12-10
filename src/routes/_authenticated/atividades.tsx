import { createFileRoute, Link } from "@tanstack/react-router";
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
} from "lucide-react";
import { BigButton, Screen, Success, bigBtn } from "@/components/big-ui";
import { ModuleTabs, ReportTabLabel, tabCls } from "@/components/module-tabs";
import { AreaReport } from "@/components/area-report";
import { VoiceWizard, type WizardStep, type WizardValue } from "@/components/voice-wizard";
import { profileQuery } from "@/lib/profile";
import { buildIcs, downloadIcs, whatsappLink } from "@/lib/phone-links";
import { parsePhone } from "@/lib/voice-tools";
import { logEvent } from "@/lib/logger";
import { useSave } from "@/lib/db";

export const Route = createFileRoute("/_authenticated/atividades")({
  validateSearch: z.object({
    v: z.enum(["marcar", "relatorio"]).optional(),
    /** 1 = abrir já com o assistente guiado por voz. */
    voz: z.number().optional(),
  }),
  head: () => ({ meta: [{ title: "Atividades e amigos — Cuidar+" }] }),
  component: Atividades,
});

const ACTS = [
  { k: "caminhada", t: "Caminhada", e: "🚶", a: ["caminhar", "andar"] },
  { k: "ginastica", t: "Ginástica", e: "🤸", a: ["exercicio", "alongamento"] },
  { k: "hidroginastica", t: "Hidroginástica", e: "🏊", a: ["hidro", "piscina", "natacao"] },
  { k: "danca", t: "Dança", e: "💃", a: ["dancar", "baile", "forro"] },
  { k: "cafe", t: "Café", e: "☕", a: ["tomar cafe", "lanche", "almoco"] },
  { k: "jogo", t: "Jogo", e: "🃏", a: ["baralho", "cartas", "bingo", "domino", "jogar"] },
  { k: "missa", t: "Missa / Culto", e: "⛪", a: ["missa", "culto", "igreja", "reza"] },
  { k: "passeio", t: "Passeio", e: "🌳", a: ["passear", "praca", "shopping", "parque"] },
];
const DAYS = ["Hoje", "Amanhã", "Depois de amanhã"];
const pad = (n: number) => String(n).padStart(2, "0");

type ContactsApi = {
  select: (p: string[], o: { multiple: boolean }) => Promise<{ name?: string[]; tel?: string[] }[]>;
};

function AtividadesTabs({ v }: { v: "marcar" | "relatorio" }) {
  return (
    <ModuleTabs label="Partes de Atividades">
      <Link
        to="/atividades"
        search={{ v: "marcar" }}
        aria-current={v === "marcar" ? "page" : undefined}
        className={tabCls(v === "marcar")}
      >
        <Footprints aria-hidden /> Marcar
      </Link>
      <Link
        to="/atividades"
        search={{ v: "relatorio" }}
        aria-current={v === "relatorio" ? "page" : undefined}
        className={tabCls(v === "relatorio")}
      >
        <ReportTabLabel />
      </Link>
    </ModuleTabs>
  );
}

function Atividades() {
  const { voz, v } = Route.useSearch();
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

  if (v === "relatorio")
    return (
      <Screen
        title="Atividades e amigos"
        back
        mod="atividades"
        icon={Footprints}
        tabs={<AtividadesTabs v="relatorio" />}
      >
        <AreaReport area="atividades" />
      </Screen>
    );

  if (step === 1)
    return (
      <Screen
        title="O que vamos fazer?"
        back
        mod="atividades"
        icon={Footprints}
        voice={!wizard}
        tabs={<AtividadesTabs v="marcar" />}
      >
        <div className="space-y-5">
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
      <Screen title={`${a?.t ?? ""}: quando?`} back mod="atividades" icon={Footprints}>
        <div className="space-y-6">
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
        </div>
      </Screen>
    );

  const titulo = `${a?.t ?? "Atividade"} ${quando}`;
  const convite = `Oi${friend.name ? ` ${friend.name.split(" ")[0]}` : ""}! É ${meuNome}. Vamos fazer ${a?.t.toLowerCase() ?? "uma atividade"} juntos ${quando}? Responda SIM ou NÃO. 😊 Se quiser, instale o Cuidar+: ${site}`;
  const lembrete = `Lembrete do Cuidar+: ${a?.t.toLowerCase() ?? "nossa atividade"} ${quando}. Te espero! — ${meuNome}`;

  return (
    <Screen title={titulo} back mod="atividades" icon={Footprints}>
      <div className="space-y-5">
        {saved ? <Success>Pronto! Toque em Adicionar no calendário do celular.</Success> : null}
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
            setSaved(true);
            save.mutate({
              kind: a?.k ?? "passeio",
              starts_at: when.toISOString(),
              friend_name: friend.name || null,
              friend_phone: friend.phone || null,
            });
            void logEvent("info", "Ação: atividade marcada", { extra: { atividade: a?.t ?? "" } });
          }}
        >
          <CalendarPlus aria-hidden /> Colocar no meu celular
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

        <BigButton variant="outline" onClick={reset}>
          <RotateCcw aria-hidden /> Marcar outra atividade
        </BigButton>
      </div>
    </Screen>
  );
}
