import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Siren, Phone, MessageCircle, X, Ambulance, Flame, Home } from "lucide-react";
import { BigButton, Loading, Screen, bigBtn } from "@/components/big-ui";
import { VoiceButton } from "@/components/voice-button";
import { profileQuery } from "@/lib/profile";
import { mapsLink, telLink, whatsappLink } from "@/lib/phone-links";
import { speak } from "@/lib/use-speech";
import { logEvent } from "@/lib/logger";
import { useList } from "@/lib/db";
import { useHealthProfile, bloodLabel } from "@/lib/health-profile";
import type { Contact } from "@/components/family-contacts";
import { parseVoice, type VoiceIntent } from "@/lib/voice-parser";
import { takePendingSpeech } from "@/lib/voice-pending";

export const Route = createFileRoute("/_authenticated/sos")({
  head: () => ({ meta: [{ title: "SOS — Cuidar+" }] }),
  component: Sos,
});

type Level = "maxima" | "alta" | "media";
const COUNTDOWN = 5;

const levelText: Record<Level, string> = {
  maxima: "EMERGÊNCIA GRAVE. Ligue 192 agora.",
  alta: "Emergência. Avise sua família agora.",
  media: "Pedido de ajuda. Avise sua família.",
};

function Sos() {
  const { data: p, isLoading } = useQuery(profileQuery);
  const health = useHealthProfile(true).data;
  const family = useList<Contact>("emergency_contacts", { order: "priority", ascending: true });
  const [count, setCount] = useState<number | null>(null);
  const [fired, setFired] = useState<{ level: Level; said?: string } | null>(null);
  const [where, setWhere] = useState<string | null>(null);
  const [noWhere, setNoWhere] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  // Contagem de 5 s com CANCELAR, para evitar toque sem querer.
  useEffect(() => {
    if (count === null) return;
    if (count <= 0) {
      setCount(null);
      setFired({ level: "alta" });
      return;
    }
    timer.current = setTimeout(() => setCount((c) => (c === null ? null : c - 1)), 1000);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [count]);

  // "Socorro, caí" dito em outra tela: já abre com os telefones, sem repetir.
  useEffect(() => {
    const said = takePendingSpeech();
    const i = said ? parseVoice(said, { emergencyMode: true }) : null;
    if (i?.kind === "emergency") setFired({ level: i.level, said: i.text });
  }, []);

  // Ao disparar: pega a localização (se permitida) e avisa em voz alta.
  useEffect(() => {
    if (!fired) return;
    speak(levelText[fired.level]);
    // Registro da ação para a gerência (sem o que a pessoa falou: dado de saúde não vai para logs).
    void logEvent("info", "Ação: SOS disparado", {
      extra: { nivel: fired.level, por_voz: fired.said ? "sim" : "não" },
    });
    if ("vibrate" in navigator) navigator.vibrate([300, 150, 300]);
    let lock: { release: () => Promise<void> } | null = null;
    const wl = (
      navigator as unknown as {
        wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> };
      }
    ).wakeLock;
    wl?.request("screen")
      .then((l) => (lock = l))
      .catch(() => undefined);
    setNoWhere(false);
    if ("geolocation" in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => setWhere(mapsLink(pos.coords.latitude, pos.coords.longitude)),
        () => setNoWhere(true),
        { enableHighAccuracy: true, timeout: 10000 },
      );
    } else setNoWhere(true);
    return () => {
      void lock?.release();
    };
  }, [fired]);

  if (isLoading) return <Loading />;

  const nome = p?.full_name?.split(" ")[0] ?? "Seu familiar";
  // Ordem do SOS: lista da família (Minha família); se vazia, o contato de Ajustes.
  const contatos: { name: string; phone: string }[] = family.data?.length
    ? family.data.map((c) => ({ name: c.name, phone: c.phone }))
    : p?.emergency_phone
      ? [{ name: p.emergency_name ?? "Contato de emergência", phone: p.emergency_phone }]
      : [];
  const contato = contatos[0] ?? null;

  const onVoice = (i: VoiceIntent) => {
    if (i.kind === "emergency") {
      setCount(null);
      setFired({ level: i.level, said: i.text });
    }
  };

  if (fired) {
    const msg =
      `🚨 Cuidar+: ${nome} pediu AJUDA agora` +
      (fired.said ? ` e disse: "${fired.said}"` : "") +
      `. Horário: ${new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}.` +
      (where ? ` Localização: ${where}` : "");
    const grave = fired.level === "maxima";
    return (
      <Screen title={grave ? "Emergência grave" : "Pedido de ajuda"} back mod="sos" icon={Siren}>
        <div className="space-y-4">
          <p
            role="alert"
            className="rounded-2xl bg-destructive p-4 text-2xl font-bold text-destructive-foreground"
          >
            {levelText[fired.level]}
          </p>
          {grave ? (
            <a href={telLink("192")} className={bigBtn("danger") + " min-h-20 text-2xl"}>
              <Ambulance aria-hidden /> Ligar 192 (SAMU)
            </a>
          ) : null}
          {contatos.length ? (
            contatos.map((c, i) => (
              <div key={c.phone + i} className="grid grid-cols-2 gap-2">
                <a
                  href={telLink(c.phone)}
                  className={bigBtn(i === 0 ? "primary" : "outline") + " min-h-20 text-xl"}
                >
                  <Phone aria-hidden /> Ligar {c.name}
                </a>
                <a
                  href={whatsappLink(c.phone, msg)}
                  target="_blank"
                  rel="noreferrer"
                  className={bigBtn(i === 0 ? "secondary" : "outline") + " min-h-20 text-xl"}
                >
                  <MessageCircle aria-hidden /> WhatsApp {c.name}
                </a>
              </div>
            ))
          ) : (
            <a
              href={whatsappLink(null, msg)}
              target="_blank"
              rel="noreferrer"
              className={bigBtn("secondary") + " min-h-20 text-2xl"}
            >
              <MessageCircle aria-hidden /> Avisar alguém no WhatsApp
            </a>
          )}
          {!grave ? (
            <a href={telLink("192")} className={bigBtn("outline")}>
              <Ambulance aria-hidden /> Ligar 192 (SAMU)
            </a>
          ) : null}
          <a href={telLink("193")} className={bigBtn("outline")}>
            <Flame aria-hidden /> Ligar 193 (Bombeiros)
          </a>
          <p className="text-lg">
            {where
              ? "Sua localização vai junto na mensagem."
              : noWhere
                ? "Não consegui sua localização. Diga onde você está ao ligar ou escreva na mensagem."
                : "Buscando sua localização…"}
          </p>
          <section
            aria-label="Ficha de emergência"
            className="space-y-1 rounded-2xl border-4 border-destructive bg-card p-4 text-lg"
          >
            <h2 className="text-2xl font-bold">Ficha de emergência</h2>
            <p>
              <b>{p?.full_name ?? "Nome não informado"}</b>
              {p?.birth_date
                ? `, ${Math.floor((Date.now() - new Date(p.birth_date).getTime()) / 31557600000)} anos`
                : ""}
            </p>
            {bloodLabel(health) ? (
              <p>
                Tipo sanguíneo: <b className="text-2xl">{bloodLabel(health)}</b>
              </p>
            ) : null}
            {health.allergies.length ? (
              <p>
                Alergias: <b>{health.allergies.join(", ")}</b>
              </p>
            ) : null}
            {health.conditions.length ? (
              <p>
                Condições: <b>{health.conditions.join(", ")}</b>
              </p>
            ) : null}
            {health.address ? <p>Endereço: {health.address}</p> : null}
            {health.health_plan ? (
              <p>
                Plano: {health.health_plan} {health.health_plan_number ?? ""}
              </p>
            ) : null}
            {health.emergency_notes ? <p>Recado: {health.emergency_notes}</p> : null}
          </section>
          <BigButton
            variant="outline"
            onClick={() => {
              setFired(null);
              setWhere(null);
            }}
          >
            <X aria-hidden /> Estou bem, fechar
          </BigButton>
        </div>
      </Screen>
    );
  }

  if (count !== null) {
    return (
      <Screen title="Vou pedir ajuda" back mod="sos" icon={Siren}>
        <div className="space-y-6 text-center">
          <p className="text-2xl font-bold">Pedindo ajuda em</p>
          <p className="text-8xl font-bold text-destructive" aria-live="assertive">
            {count}
          </p>
          <BigButton variant="outline" className="min-h-24 text-3xl" onClick={() => setCount(null)}>
            <X aria-hidden /> Cancelar
          </BigButton>
        </div>
      </Screen>
    );
  }

  return (
    <Screen title="Precisa de ajuda?" back mod="sos" icon={Siren}>
      <div className="space-y-5">
        <BigButton
          variant="danger"
          className="min-h-32 text-4xl"
          onClick={() => setCount(COUNTDOWN)}
        >
          <Siren className="!size-14" aria-hidden /> Pedir ajuda
        </BigButton>
        <p className="text-xl">Ou toque abaixo e diga o que está acontecendo:</p>
        <VoiceButton emergencyMode label="Falar a emergência" onConfirm={onVoice} />
        <a href={telLink("192")} className={bigBtn("outline")}>
          <Ambulance aria-hidden /> Ligar 192 (SAMU)
        </a>
        {!contato ? (
          <p className="rounded-2xl border-2 p-4 text-lg">
            Nenhum contato de emergência cadastrado. Peça a um familiar para cadastrar em Perfil →
            Rede de Apoio.
          </p>
        ) : null}
        <p className="text-center text-lg font-bold">Em perigo de vida, ligue 192.</p>
        <Link to="/app" className={bigBtn("outline")}>
          <Home aria-hidden /> Voltar ao início
        </Link>
      </div>
    </Screen>
  );
}
