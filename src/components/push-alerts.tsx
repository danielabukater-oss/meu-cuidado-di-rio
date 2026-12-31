import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bell, BellOff, CalendarDays, Check, Pill, Syringe, type LucideIcon } from "lucide-react";
import { BigButton, ErrorBox, Success } from "@/components/big-ui";
import { UpdateButton } from "@/components/update-button";
import { logEvent } from "@/lib/logger";
import { platformOf } from "@/lib/phone-alarm";
import {
  NEED_UPDATE,
  changePrefs,
  pushState,
  sendTest,
  supportOf,
  syncPush,
  turnOff,
  turnOn,
  type PushPrefs,
  type PushState,
} from "@/lib/push-client";
import { sampleDue, type PushKind, type PushLevel } from "@/lib/push-due";
import { usePeople } from "@/lib/person-data";
import { titularQuery } from "@/lib/profile";
import { isStandalone } from "@/lib/pwa";

const KINDS: { k: PushKind; t: string; d: string; icon: LucideIcon }[] = [
  { k: "consultas", t: "Consultas", d: "Na véspera e 2 horas antes", icon: CalendarDays },
  { k: "vacinas", t: "Vacinas", d: "Véspera, dia e se ficar sem resposta", icon: Syringe },
  { k: "estoque", t: "Remédio acabando", d: "Faltando 5 dias e no último", icon: Pill },
];
const LEVELS: { l: PushLevel; t: string }[] = [
  { l: "discreto", t: "Discreto" },
  { l: "pessoa", t: "Com o nome" },
  { l: "completo", t: "Completo" },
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

/** Como o aviso aparece, com a tela bloqueada ou o celular em uso. */
function Preview({
  k,
  level,
  who,
  icon: Icon,
}: {
  k: PushKind;
  level: PushLevel;
  who: string;
  icon: LucideIcon;
}) {
  const d = sampleDue(k, level, who);
  return (
    <div className="flex gap-2 rounded-2xl border-2 border-dashed bg-card p-2.5">
      <Icon className="mt-0.5 size-6 shrink-0 text-primary" aria-hidden />
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <p className="text-sm text-muted-foreground">Exemplo</p>
        <p className="text-base font-bold leading-tight">{d.title}</p>
        <p className="text-base leading-tight">{d.body}</p>
      </div>
    </div>
  );
}

/** Perfil → Celular e conta → Avisos no celular. */
export function PushAlerts() {
  const [st, setSt] = useState<PushState | null>(pushState);
  const [sup, setSup] = useState(support);
  const [busy, setBusy] = useState(false);
  const { list } = usePeople();
  const { data: owner } = useQuery(titularQuery());
  const first = (n?: string | null) => (n ?? "").trim().split(/\s+/)[0] ?? "";
  const people = [
    { id: "eu", name: first(owner?.full_name) || "Eu" },
    ...list.map((x) => ({ id: x.id, name: first(x.name) })),
  ];
  const who = people[1]?.name ?? first(owner?.full_name);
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
  const change = (p: Partial<PushPrefs>) =>
    void run(async () => {
      const now = pushState();
      if (now) setSt(await changePrefs({ ...now, ...p }));
      return null;
    });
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
          O aviso mostra de quem é, o médico, a vacina e o remédio, também com a tela bloqueada. Dá
          para esconder os nomes depois de ligar.
        </p>
      </div>
    );

  return (
    <div className="space-y-3">
      {box}
      {KINDS.map(({ k, t, d, icon }) => {
        const on = st.kinds.includes(k);
        const level = st.levels[k] ?? "discreto";
        return (
          <section
            key={k}
            aria-label={t}
            className={`rounded-2xl border-2 ${on ? "border-success bg-success-soft" : "bg-card"}`}
          >
            <button
              type="button"
              aria-pressed={on}
              disabled={busy}
              className="press flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left"
              onClick={() =>
                change({ kinds: on ? st.kinds.filter((x) => x !== k) : [...st.kinds, k] })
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
            {on ? (
              <div className="space-y-2 px-2 pb-2">
                <div
                  role="group"
                  aria-label={`Quanto mostrar: ${t}`}
                  className="grid grid-cols-3 gap-1.5 letrao:grid-cols-1"
                >
                  {LEVELS.map((x) => (
                    <button
                      key={x.l}
                      type="button"
                      aria-pressed={level === x.l}
                      disabled={busy}
                      className={`press min-h-12 rounded-xl border-2 px-1 text-[min(1rem,3.9vw)] font-bold leading-tight ${level === x.l ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`}
                      onClick={() => {
                        // Tocar de novo desmarca: volta ao que não mostra nome.
                        const l = level === x.l ? "discreto" : x.l;
                        if (l !== level) change({ levels: { ...st.levels, [k]: l } });
                      }}
                    >
                      {x.t}
                    </button>
                  ))}
                </div>
                <Preview k={k} level={level} who={who} icon={icon} />
              </div>
            ) : null}
          </section>
        );
      })}
      {people.length > 1 ? (
        <div className="space-y-1.5">
          <p className="text-lg font-bold">De quem avisar</p>
          <div role="group" aria-label="De quem avisar" className="flex flex-wrap gap-2">
            {people.map((x) => {
              const on = !st.skip.includes(x.id);
              return (
                <button
                  key={x.id}
                  type="button"
                  aria-pressed={on}
                  disabled={busy}
                  className={`press flex min-h-12 max-w-full items-center gap-1.5 rounded-full border-2 px-4 text-base font-bold ${on ? "border-success bg-success-soft" : "bg-card"}`}
                  onClick={() =>
                    change({ skip: on ? [...st.skip, x.id] : st.skip.filter((y) => y !== x.id) })
                  }
                >
                  {on ? <Check className="size-5 shrink-0" aria-hidden /> : null}
                  <span className="truncate">{x.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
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
        O texto é o mesmo com a tela bloqueada e com o celular em uso. O aviso pode atrasar: para a
        hora do remédio, continue usando o alarme do celular.
      </p>
    </div>
  );
}
