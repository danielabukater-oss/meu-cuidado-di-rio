import { useEffect, useState } from "react";
import { Bell, BellOff, Check } from "lucide-react";
import { BigButton, ErrorBox, Success } from "@/components/big-ui";
import { UpdateButton } from "@/components/update-button";
import { logEvent } from "@/lib/logger";
import { platformOf } from "@/lib/phone-alarm";
import {
  NEED_UPDATE,
  changeKinds,
  pushState,
  sendTest,
  supportOf,
  syncPush,
  turnOff,
  turnOn,
  type PushState,
} from "@/lib/push-client";
import type { PushKind } from "@/lib/push-due";
import { isStandalone } from "@/lib/pwa";

const KINDS: { k: PushKind; t: string; d: string }[] = [
  { k: "consultas", t: "Consultas", d: "Na véspera e 2 horas antes" },
  { k: "vacinas", t: "Vacinas", d: "Na véspera, no dia e se ficar sem resposta" },
  { k: "estoque", t: "Remédio acabando", d: "Quando faltam 5 dias e no último" },
];

/** Mantém a inscrição deste celular em dia, sem nada na tela. */
export function PushSync() {
  useEffect(() => {
    void syncPush().catch(() => undefined);
  }, []);
  return null;
}

const support = () =>
  supportOf({
    ios: platformOf(navigator.userAgent, navigator.maxTouchPoints) === "ios",
    standalone: isStandalone(),
    push: "serviceWorker" in navigator && "PushManager" in window,
    permission: "Notification" in window ? Notification.permission : null,
  });

/** Perfil → Avisos no celular. */
export function PushAlerts() {
  const [st, setSt] = useState<PushState | null>(pushState);
  const [sup, setSup] = useState(support);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  const run = async (f: () => Promise<string | null>) => {
    setBusy(true);
    setMsg(null);
    try {
      const t = await f();
      if (t) setMsg({ ok: true, t });
    } catch (e) {
      setMsg({ ok: false, t: e instanceof Error ? e.message : "Não deu certo. Tente de novo." });
    } finally {
      setSup(support());
      setBusy(false);
    }
  };
  const box = msg ? (
    msg.ok ? (
      <Success>{msg.t}</Success>
    ) : (
      <>
        <ErrorBox>{msg.t}</ErrorBox>
        {msg.t === NEED_UPDATE ? <UpdateButton /> : null}
      </>
    )
  ) : null;

  if (sup === "icone")
    return (
      <div className="space-y-2 text-lg">
        <p className="font-bold">No iPhone, os avisos só chegam pelo ícone do Cuidar+.</p>
        <ol className="list-decimal space-y-1 pl-6">
          <li>No Safari, toque em Compartilhar.</li>
          <li>Toque em “Adicionar à Tela de Início”.</li>
          <li>Abra o Cuidar+ pelo ícone, entre e volte aqui.</li>
        </ol>
      </div>
    );
  if (sup === "nao")
    return (
      <p className="text-lg">
        Este navegador não recebe avisos. No Android, use o Chrome. No iPhone, atualize o iOS (16.4
        ou mais novo).
      </p>
    );
  if (sup === "bloqueado")
    return (
      <p className="text-lg">
        Os avisos do Cuidar+ estão <b>bloqueados neste celular</b>. Abra os Ajustes do celular,
        entre em Notificações, procure o Cuidar+ (ou o Chrome) e permita. Depois volte aqui.
      </p>
    );

  if (!st)
    return (
      <div className="space-y-3">
        {box}
        <p className="text-lg">
          O celular avisa sobre consulta, vacina e remédio acabando, mesmo com o app fechado.
        </p>
        <BigButton
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const s = await turnOn();
              if (!s) throw new Error("O celular não deu a permissão. Toque de novo e permita.");
              setSt(s);
              void logEvent("info", "Ação: avisos no celular ligados");
              return "Pronto, avisos ligados neste celular!";
            })
          }
        >
          <Bell aria-hidden /> {busy ? "Ligando…" : "Permitir avisos"}
        </BigButton>
        <p className="text-base text-muted-foreground">
          Na tela bloqueada não aparece nome de remédio, médico ou pessoa.
        </p>
      </div>
    );

  return (
    <div className="space-y-3">
      {box}
      <div role="group" aria-label="O que avisar" className="space-y-2">
        {KINDS.map(({ k, t, d }) => {
          const on = st.kinds.includes(k);
          return (
            <button
              key={k}
              type="button"
              aria-pressed={on}
              disabled={busy}
              className={`press flex min-h-14 w-full items-center gap-3 rounded-2xl border-2 px-3 py-2 text-left ${on ? "border-success bg-success-soft" : "bg-card"}`}
              onClick={() =>
                void run(async () => {
                  setSt(await changeKinds(on ? st.kinds.filter((x) => x !== k) : [...st.kinds, k]));
                  return null;
                })
              }
            >
              <span
                aria-hidden
                className={`flex size-8 shrink-0 items-center justify-center rounded-lg border-2 ${on ? "border-success bg-success text-white" : ""}`}
              >
                {on ? <Check className="size-5" /> : null}
              </span>
              <span className="min-w-0">
                <span className="block text-lg font-bold leading-tight">{t}</span>
                <span className="block text-base leading-tight">{d}</span>
              </span>
            </button>
          );
        })}
      </div>
      <BigButton
        variant="outline"
        disabled={busy}
        onClick={() =>
          void run(async () => {
            await sendTest(st);
            return "Enviado. Deve aparecer em alguns segundos.";
          })
        }
      >
        <Bell aria-hidden /> Mandar um aviso de teste
      </BigButton>
      <BigButton
        variant="outline"
        disabled={busy}
        onClick={() =>
          void run(async () => {
            await turnOff();
            setSt(null);
            void logEvent("info", "Ação: avisos no celular desligados");
            return "Avisos desligados neste celular.";
          })
        }
      >
        <BellOff aria-hidden /> Desligar os avisos
      </BigButton>
      <p className="text-base text-muted-foreground">
        O aviso pode atrasar para poupar bateria. Para a hora do remédio, continue usando o alarme
        do celular.
      </p>
    </div>
  );
}
