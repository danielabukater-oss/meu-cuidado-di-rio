import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Home, MessageCircle, UserPlus, Users, X } from "lucide-react";
import { BigButton, ErrorBox, Field, Success, bigBtn } from "@/components/big-ui";
import { DeleteButton } from "@/components/delete-button";
import { ZapAlerts } from "@/components/zap-alerts";
import { logEvent } from "@/lib/logger";
import { isNativeApp } from "@/lib/native-health";
import { PERSON_TABLES } from "@/lib/person";
import { whatsappLink } from "@/lib/phone-links";
import { cleanCode, clearInvite, pendingInvite, sharedAccount } from "@/lib/shared-account";
import {
  acceptInvite,
  createInvite,
  inviteFrom,
  openAccount,
  removeLink,
  useCareLinks,
  type CareLink,
} from "@/lib/share-data";
import { siteUrl } from "@/lib/site";

const REFRESH = 30_000;
const LIVE = new Set([
  ...PERSON_TABLES,
  "dose_logs",
  "dose_log_changes",
  "doctors",
  "people",
  "health_profiles",
]);

/**
 * Fica na casca do app. Sai do cadastro compartilhado se tiraram o acesso (ou se outra conta
 * entrou neste celular) e, quando duas pessoas anotam juntas, busca as novidades sozinho.
 */
export function CareProbe() {
  const { data } = useCareLinks();
  const qc = useQueryClient();
  const s = sharedAccount();
  useEffect(() => {
    if (!data || !s) return;
    if (s.me !== data.me || !data.joined.some((l) => l.owner_id === s.owner)) openAccount(null);
  }, [data, s]);
  const together = !!data && (!!s || data.given.some((l) => l.member_id));
  useEffect(() => {
    if (!together) return;
    const t = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void qc.invalidateQueries({ predicate: (q) => LIVE.has(String(q.queryKey[0])) });
    }, REFRESH);
    return () => clearInterval(t);
  }, [together, qc]);
  return null;
}

const first = (n: string) => n.trim().split(/\s+/)[0] ?? n;

/** Aviso no Início: convite recebido pelo link, ou de quem é o cadastro aberto. */
export function CareBanner() {
  const [code, setCode] = useState(pendingInvite);
  const s = sharedAccount();
  if (code)
    return (
      <Invite
        code={code}
        onDone={() => {
          clearInvite();
          setCode(null);
        }}
      />
    );
  return s ? (
    <p className="mt-2 flex items-center gap-2 rounded-2xl border-2 bg-card px-3 py-2 text-base font-bold">
      <Users className="size-6 shrink-0 text-primary" aria-hidden />
      Cuidando junto com {first(s.name)}
    </p>
  ) : null;
}

function Invite({ code, onDone }: { code: string; onDone: () => void }) {
  const q = useQuery({ queryKey: ["convite", code], queryFn: () => inviteFrom(code), retry: 1 });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  const [gone, setGone] = useState(false);
  if (q.isLoading) return null;
  const from = q.data;
  return (
    <section aria-label="Convite" className="mt-3 space-y-3 rounded-2xl border-2 bg-card p-3">
      {q.isError ? (
        <>
          <ErrorBox>Não consegui abrir o convite. Confira a internet.</ErrorBox>
          <BigButton onClick={() => void q.refetch()}>Tentar de novo</BigButton>
        </>
      ) : !from || gone ? (
        <p className="text-lg font-bold">
          Este convite não vale mais. Peça um novo para quem enviou.
        </p>
      ) : (
        <>
          <p className="text-xl font-bold leading-tight">{from} convidou você para cuidar junto</p>
          <p className="text-lg leading-snug">
            Vocês vão ver e anotar no mesmo cadastro: remédios, sintomas, consultas e vacinas.
          </p>
          {err ? (
            <ErrorBox>Não consegui aceitar. Confira a internet e tente de novo.</ErrorBox>
          ) : null}
          <BigButton
            loading={busy}
            onClick={async () => {
              setBusy(true);
              setErr(false);
              try {
                if (await acceptInvite(code, from)) {
                  void logEvent("info", "Ação: aceitou cuidar junto");
                  return;
                }
                setGone(true);
              } catch {
                setErr(true);
              }
              setBusy(false);
            }}
          >
            <Check aria-hidden /> Aceitar
          </BigButton>
        </>
      )}
      <BigButton variant="outline" disabled={busy} onClick={onDone}>
        <X aria-hidden /> {from && !gone ? "Não aceitar" : "Fechar"}
      </BigButton>
    </section>
  );
}

/** No app Android o endereço interno é "localhost": o link do convite é sempre o do site. */
const inviteUrl = (code: string) =>
  isNativeApp()
    ? `https://danielabukater-oss.github.io/meu-cuidado-di-rio/entrar?convite=${code}`
    : siteUrl(`/entrar?convite=${code}`);
const inviteText = (name: string, code: string) =>
  `Oi, ${first(name)}! Quero cuidar junto com você no Cuidar+. Toque no link, entre ou crie a sua conta e aceite o convite:\n${inviteUrl(code)}\n\nSe pedir o código: ${code}\nVale por 7 dias.`;

/** Perfil → Cuidar junto: convidar, ver quem tem acesso, tirar, e usar um convite recebido. */
export function CareTogether() {
  const q = useCareLinks();
  const s = sharedAccount();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [mode, setMode] = useState<null | "convidar" | "codigo">(null);
  const [received, setReceived] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!q.data)
    return q.isError ? (
      <ErrorBox>Não consegui carregar. Confira a internet e abra de novo.</ErrorBox>
    ) : null;
  if (!q.data.ready)
    return (
      <p className="text-lg">
        Falta ligar esta parte no banco de dados. Depois disso, feche e abra o app.
      </p>
    );
  const { given, joined, me } = q.data;

  const invite = async () => {
    setMsg(null);
    if (name.trim().length < 2) return setMsg({ ok: false, t: "Escreva o nome de quem convidar." });
    setBusy(true);
    try {
      await createInvite(name.trim());
      void logEvent("info", "Ação: convite para cuidar junto criado");
      await q.refetch();
      setMode(null);
      setName("");
      setMsg({ ok: true, t: "Convite pronto! Agora envie pelo WhatsApp." });
    } catch (e) {
      setMsg({
        ok: false,
        t: /limite/.test(String(e))
          ? "Já são 5 pessoas. Tire uma para convidar outra."
          : "Não consegui criar o convite. Tente de novo.",
      });
    } finally {
      setBusy(false);
    }
  };
  const drop = async (l: CareLink, t: string) => {
    await removeLink(l.id);
    void logEvent("info", "Ação: acesso de cuidar junto retirado");
    if (s && l.owner_id === s.owner) return openAccount(null);
    await q.refetch();
    setMsg({ ok: true, t });
  };

  if (received)
    return (
      <Invite
        code={received}
        onDone={() => {
          setReceived(null);
          setMode(null);
        }}
      />
    );
  return (
    <div className="space-y-3">
      {msg ? msg.ok ? <Success>{msg.t}</Success> : <ErrorBox>{msg.t}</ErrorBox> : null}

      {joined.map((l) => {
        const on = s?.owner === l.owner_id;
        const who = l.owner_name || "sua família";
        return (
          <div key={l.id} className="space-y-2 rounded-2xl border-2 p-3">
            <p className="text-lg font-bold leading-tight">
              Cadastro de {who}
              <span className="block text-base font-normal">
                {on ? "Aberto agora. Vocês anotam juntos." : "Você pode ver e anotar."}
              </span>
            </p>
            {on ? (
              <BigButton variant="outline" onClick={() => openAccount(null)}>
                <Home aria-hidden /> Abrir o meu cadastro
              </BigButton>
            ) : (
              <BigButton onClick={() => openAccount({ me, owner: l.owner_id, name: who })}>
                <Users aria-hidden /> Abrir este cadastro
              </BigButton>
            )}
            <DeleteButton
              label="Sair deste cadastro"
              ask={`Sair do cadastro de ${who}?`}
              note="Você deixa de ver e anotar. O que já anotou continua lá."
              onDelete={() => drop(l, "Pronto, você saiu.")}
            />
          </div>
        );
      })}

      {s ? null : (
        <>
          <p className="text-lg leading-snug">
            Quem aceitar o convite entra com o próprio e-mail e pode ver, anotar, mudar e apagar{" "}
            <b>tudo desta conta</b>, de todas as pessoas.
          </p>
          {given.map((l) => {
            const waiting = !l.member_id;
            const old = waiting && (!l.expires_at || new Date(l.expires_at) < new Date());
            return (
              <div key={l.id} className="space-y-2 rounded-2xl border-2 p-3">
                <p className="text-lg font-bold leading-tight">
                  {l.name}
                  <span className="block text-base font-normal">
                    {!waiting
                      ? "Cuida junto com você"
                      : old
                        ? "O convite venceu"
                        : `Falta aceitar · vale até ${new Date(l.expires_at ?? "").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}`}
                  </span>
                </p>
                {waiting && !old && l.invite_code ? (
                  <>
                    <a
                      href={whatsappLink(null, inviteText(l.name, l.invite_code))}
                      target="_blank"
                      rel="noreferrer"
                      className={bigBtn("secondary")}
                    >
                      <MessageCircle aria-hidden /> Enviar pelo WhatsApp
                    </a>
                    <p className="text-base">
                      Código: <b className="tracking-wider">{l.invite_code}</b>
                    </p>
                  </>
                ) : null}
                <DeleteButton
                  label={waiting ? "Cancelar convite" : "Tirar acesso"}
                  ask={
                    waiting ? `Cancelar o convite de ${l.name}?` : `Tirar o acesso de ${l.name}?`
                  }
                  note={
                    waiting ? undefined : "A pessoa deixa de ver e anotar. As anotações continuam."
                  }
                  onDelete={() => drop(l, waiting ? "Convite cancelado." : "Acesso retirado.")}
                />
              </div>
            );
          })}
          {mode === "convidar" ? (
            <form
              className="space-y-3"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                void invite();
              }}
            >
              <Field
                id="convidar-nome"
                label="Nome de quem vai cuidar junto"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <BigButton type="submit" loading={busy}>
                <Check aria-hidden /> Criar convite
              </BigButton>
              <BigButton type="button" variant="outline" onClick={() => setMode(null)}>
                <X aria-hidden /> Cancelar
              </BigButton>
            </form>
          ) : (
            <BigButton
              onClick={() => {
                setMsg(null);
                setMode("convidar");
              }}
            >
              <UserPlus aria-hidden /> Convidar alguém
            </BigButton>
          )}
          {mode === "codigo" ? (
            <form
              className="space-y-3"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                const c = cleanCode(code);
                setMsg(c ? null : { ok: false, t: "O código tem 10 letras e números. Confira." });
                if (c) setReceived(c);
              }}
            >
              <Field
                id="convite-codigo"
                label="Código ou link do convite"
                autoCapitalize="characters"
                autoComplete="off"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
              <BigButton type="submit">
                <Check aria-hidden /> Continuar
              </BigButton>
            </form>
          ) : (
            <button
              type="button"
              className="press min-h-12 w-full text-lg font-bold text-primary underline"
              onClick={() => {
                setMsg(null);
                setMode("codigo");
              }}
            >
              Recebi um convite
            </button>
          )}
        </>
      )}
      <ZapAlerts />
    </div>
  );
}
