import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  Footprints,
  CalendarPlus,
  MessageCircle,
  Contact,
  RotateCcw,
  Minus,
  Plus,
} from "lucide-react";
import { BigButton, Screen, Success, bigBtn } from "@/components/big-ui";
import { VoiceButton } from "@/components/voice-button";
import { profileQuery } from "@/lib/profile";
import { buildIcs, downloadIcs, whatsappLink } from "@/lib/phone-links";
import type { VoiceIntent } from "@/lib/voice-parser";
import { logEvent } from "@/lib/logger";
import { useSave } from "@/lib/db";

export const Route = createFileRoute("/_authenticated/atividades")({
  head: () => ({ meta: [{ title: "Atividades e amigos — Cuidar+" }] }),
  component: Atividades,
});

const ACTS = [
  { k: "caminhada", t: "Caminhada", e: "🚶" },
  { k: "ginastica", t: "Ginástica", e: "🤸" },
  { k: "hidroginastica", t: "Hidroginástica", e: "🏊" },
  { k: "danca", t: "Dança", e: "💃" },
  { k: "cafe", t: "Café", e: "☕" },
  { k: "jogo", t: "Jogo", e: "🃏" },
  { k: "missa", t: "Missa / Culto", e: "⛪" },
  { k: "passeio", t: "Passeio", e: "🌳" },
];
const DAYS = ["Hoje", "Amanhã", "Depois de amanhã"];
const pad = (n: number) => String(n).padStart(2, "0");

type ContactsApi = {
  select: (p: string[], o: { multiple: boolean }) => Promise<{ name?: string[]; tel?: string[] }[]>;
};

function Atividades() {
  const { data: p } = useQuery(profileQuery);
  const [act, setAct] = useState<string | null>(null);
  const [day, setDay] = useState(0);
  const [hour, setHour] = useState(8);
  const [minute, setMinute] = useState(0);
  const [friend, setFriend] = useState({ name: "", phone: "" });
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [saved, setSaved] = useState(false);
  const { save } = useSave("activities");

  const a = ACTS.find((x) => x.k === act);
  const when = new Date();
  when.setDate(when.getDate() + day);
  when.setHours(hour, minute, 0, 0);
  const quando = `${DAYS[day]?.toLowerCase()}, ${when.toLocaleDateString("pt-BR", { day: "numeric", month: "long" })}, às ${hour}h${minute ? pad(minute) : ""}`;
  const meuNome = p?.full_name?.split(" ")[0] ?? "Eu";
  const site = typeof window !== "undefined" ? window.location.origin : "";

  const onVoice = (i: VoiceIntent) => {
    if (i.kind !== "activity") return;
    setAct(ACTS.find((x) => x.k === i.activity)?.k ?? "passeio");
    setDay(Math.min(2, i.dayOffset));
    setHour(i.hour);
    setMinute(i.minute);
    setStep(3);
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
    setAct(null);
    setStep(1);
    setSaved(false);
    setFriend({ name: "", phone: "" });
  };

  if (step === 1)
    return (
      <Screen title="O que vamos fazer?" back mod="atividades" icon={Footprints}>
        <div className="space-y-5">
          <VoiceButton
            label="Falar (ex.: caminhada amanhã às 7)"
            accept={["activity"]}
            onConfirm={onVoice}
          />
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
