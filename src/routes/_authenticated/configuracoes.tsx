import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import {
  Bell,
  ChevronDown,
  Contrast,
  HeartPulse,
  LogOut,
  Pencil,
  Phone,
  Siren,
  Smartphone,
  Trash2,
  Type,
  UserRound,
  Users,
} from "lucide-react";
import { BigButton, ErrorBox, Field, Loading, Screen, Success } from "@/components/big-ui";
import { CareTogether } from "@/components/care-together";
import { FamilyContacts } from "@/components/family-contacts";
import { HealthSync } from "@/components/health-sync";
import { InstallButton } from "@/components/install-button";
import { MyRecords } from "@/components/my-records";
import { PeopleMatrix } from "@/components/people-matrix";
import { PersonEditor } from "@/components/person-editor";
import { PushAlerts } from "@/components/push-alerts";
import { UpdateButton } from "@/components/update-button";
import { supabase } from "@/integrations/supabase/client";
import { deleteMyAccount } from "@/lib/account.functions";
import { turnOff } from "@/lib/push-client";
import { clearSaved } from "@/lib/query-cache";
import { logEvent } from "@/lib/logger";
import { setActivePerson } from "@/lib/person";
import { sharedAccount, setSharedAccount } from "@/lib/shared-account";
import { FONT_SIZES, profileQuery, saveProfile } from "@/lib/profile";
import { z } from "zod";

// Duas abas: "Pessoas e cuidado" (a matriz pessoa × parte do app e a família) e "Celular e conta"
// (o que vale só para este aparelho e para o login). Em cada uma, linhas que abrem no toque.
// `quem` abre o cadastro único: "eu", o id de uma pessoa ou "nova".
const LINHAS = {
  junto: [],
  avisos: [],
  rede: ["sos", "familia"],
  leitura: [],
  celular: [],
  aplicativo: ["app", "registros", "privacidade", "conta"],
} as const;
type Linha = keyof typeof LINHAS;
type Item = (typeof LINHAS)["aplicativo"][number];
/** Endereços antigos que hoje são a matriz ou o cadastro. */
const ANTIGOS = ["eu", "dados", "saude", "pessoas", "partes", "mais"] as const;
/** Linhas da aba "Celular e conta"; o resto é "Pessoas e cuidado". */
const DO_CELULAR: readonly Linha[] = ["avisos", "leitura", "aplicativo"];
/** "aparelho": aba "Celular e conta" com tudo fechado. */
type Aba = Linha | (typeof LINHAS)[Linha][number] | (typeof ANTIGOS)[number] | "aparelho";
const ABAS: string[] = [
  ...Object.entries(LINHAS).flatMap(([k, v]) => [k, ...v]),
  ...ANTIGOS,
  "aparelho",
];
const linhaDe = (aba?: Aba): Linha | undefined =>
  (Object.keys(LINHAS) as Linha[]).find(
    (k) => k === aba || (LINHAS[k] as readonly string[]).includes(aba ?? ""),
  );

export const Route = createFileRoute("/_authenticated/configuracoes")({
  validateSearch: z.object({
    aba: z.enum(ABAS as [Aba, ...Aba[]]).optional(),
    quem: z.string().optional(),
    /** 1 = abrir o cadastro da família com o assistente de voz. */
    voz: z.number().optional(),
  }),
  head: () => ({ meta: [{ title: "Meu perfil — Cuidar+" }] }),
  component: Perfil,
});

/** Uma das linhas de baixo: abre ali mesmo, uma de cada vez. */
function Grande({
  id,
  title,
  icon,
  color,
  open,
  onToggle,
  children,
}: {
  id: string;
  title: string;
  icon: ReactNode;
  color: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-4 rounded-3xl border-2 bg-card">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className="press flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left letrao:gap-2 letrao:px-3"
        >
          <span
            aria-hidden
            className={`flex size-11 shrink-0 items-center justify-center rounded-full [&_svg]:size-6 ${color}`}
          >
            {icon}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xl font-bold leading-tight">{title}</span>
          </span>
          <ChevronDown
            className={`size-7 shrink-0 text-primary ${open ? "rotate-180" : ""}`}
            aria-hidden
          />
        </button>
      </h2>
      {open ? <div className="border-t-2">{children}</div> : null}
    </section>
  );
}

const fmtPhone = (d?: string | null) =>
  d && d.length >= 10 ? `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}` : (d ?? "");

function Perfil() {
  const { data: p, isLoading } = useQuery(profileQuery);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const search = Route.useSearch();
  const aba = search.aba;
  const quem =
    search.quem ?? (aba === "dados" || aba === "saude" || aba === "eu" ? "eu" : undefined);
  const linha = linhaDe(aba);
  const noCelular = aba === "aparelho" || (!!linha && DO_CELULAR.includes(linha));
  // Tocar de novo fecha. Não enche o "voltar" do celular: ele sai do perfil de uma vez.
  const go = (to?: Aba) => {
    setMsg(null);
    setLeaving(false);
    setConfirm(false);
    void navigate({
      to: "/configuracoes",
      search: to ? { aba: to } : {},
      replace: true,
      resetScroll: false,
    });
  };
  const ready = !isLoading && !!p;
  // O que abriu e não coube na tela sobe (embaixo fica a barra fixa).
  useEffect(() => {
    const el = ready && aba ? document.getElementById(`perfil-${aba}`) : null;
    if (el && el.getBoundingClientRect().bottom > window.innerHeight - 90)
      el.scrollIntoView?.({ block: "start" });
  }, [aba, ready]);
  if (isLoading || !p) return <Loading />;

  const fail = () => setMsg({ ok: false, t: "Não deu certo. Tente de novo." });
  const updateProfile = async (patch: Record<string, string | boolean | null>) => {
    try {
      await saveProfile(patch);
      await qc.invalidateQueries({ queryKey: ["profile"] });
      if (aba === "sos") go("rede");
      setMsg({ ok: true, t: "Pronto, salvo!" });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      fail();
    }
  };
  const signOut = async () => {
    await logEvent("info", "Ação: saiu da conta");
    await turnOff();
    await supabase.auth.signOut();
    setSharedAccount(null);
    setActivePerson(null);
    qc.clear();
    clearSaved();
    void navigate({ to: "/" });
  };
  const remove = async () => {
    setBusy(true);
    const r = await deleteMyAccount().catch(() => ({ ok: false }));
    setBusy(false);
    if (!r.ok) return fail();
    await turnOff();
    await supabase.auth.signOut();
    setSharedAccount(null);
    setActivePerson(null);
    qc.clear();
    clearSaved();
    void navigate({ to: "/" });
  };

  if (quem)
    return (
      <PersonEditor
        key={quem}
        who={quem}
        onClose={(t) => {
          go();
          if (t) setMsg({ ok: true, t });
          window.scrollTo({ top: 0 });
        }}
      />
    );

  const item = (k: Item, title: string, children: ReactNode) => (
    <div key={k} id={`perfil-${k}`} className="scroll-mt-20 border-b-2 last:border-b-0">
      <button
        type="button"
        aria-expanded={aba === k}
        onClick={() => go(aba === k ? linha : k)}
        className="press flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left"
      >
        <span className="min-w-0 flex-1 text-lg font-bold leading-tight">{title}</span>
        <ChevronDown
          className={`size-6 shrink-0 text-primary ${aba === k ? "rotate-180" : ""}`}
          aria-hidden
        />
      </button>
      {aba === k ? <div className="space-y-4 px-3 pb-4 pt-1">{children}</div> : null}
    </div>
  );
  const abre = (k: Linha) => ({
    id: `perfil-${k}`,
    open: linha === k,
    onToggle: () => go(linha === k ? (noCelular ? "aparelho" : undefined) : k),
  });

  return (
    <Screen title="Meu perfil" back mod="neutro" icon={UserRound}>
      <div className="space-y-3">
        <nav aria-label="Partes do perfil" className="mod-neutro">
          <ul className="grid grid-cols-2 gap-2">
            {(
              [
                ["Pessoas e cuidado", !noCelular, undefined],
                ["Celular e conta", noCelular, "aparelho"],
              ] as const
            ).map(([label, on, to]) => (
              <li key={label} className="min-w-0">
                <button
                  type="button"
                  aria-current={on ? "page" : undefined}
                  onClick={() => go(to)}
                  className={`press flex min-h-12 w-full items-center justify-center rounded-full border-2 px-2 text-center text-[min(1rem,5vw)] font-bold leading-tight ${on ? "mod-solid mod-edge" : "mod-text bg-card"}`}
                >
                  {label}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        {msg ? msg.ok ? <Success>{msg.t}</Success> : <ErrorBox>{msg.t}</ErrorBox> : null}

        {noCelular ? null : (
          <>
            <PeopleMatrix
              onOpen={(who) => {
                setMsg(null);
                void navigate({ to: "/configuracoes", search: { quem: who } });
              }}
            />

            <Grande
              title="Cuidar junto"
              icon={<Users />}
              color="bg-blue-100 text-blue-800"
              {...abre("junto")}
            >
              <div className="p-3">
                <CareTogether />
              </div>
            </Grande>

            <Grande
              title="Saúde do celular"
              icon={<HeartPulse />}
              color="bg-green-100 text-green-800"
              {...abre("celular")}
            >
              <div className="p-3">
                <HealthSync />
              </div>
            </Grande>

            <Grande
              title="Rede de Apoio"
              icon={<Phone />}
              color="bg-red-100 text-red-800"
              {...abre("rede")}
            >
              <div className="space-y-4 p-3">
                {aba === "sos" ? (
                  <div className="space-y-3 rounded-2xl border-2 border-destructive p-3">
                    <p className="text-xl font-bold">Quem o SOS chama</p>
                    <form
                      className="space-y-4"
                      noValidate
                      onSubmit={(e) => {
                        e.preventDefault();
                        const f = new FormData(e.currentTarget);
                        const phone = String(f.get("ephone") ?? "").replace(/\D/g, "");
                        if (phone && (phone.length < 10 || phone.length > 11))
                          return setMsg({
                            ok: false,
                            t: "Celular com DDD, por exemplo 15 99876-5432.",
                          });
                        void updateProfile({
                          emergency_name: String(f.get("ename") ?? "").trim() || null,
                          emergency_phone: phone || null,
                        });
                        void logEvent("info", "Ação: contato do SOS alterado");
                      }}
                    >
                      <Field
                        id="ename"
                        name="ename"
                        label="Nome (ex.: Filha Ana)"
                        defaultValue={p.emergency_name ?? ""}
                      />
                      <Field
                        id="ephone"
                        name="ephone"
                        type="tel"
                        inputMode="numeric"
                        label="Celular com DDD"
                        defaultValue={p.emergency_phone ?? ""}
                      />
                      <BigButton type="submit">Salvar</BigButton>
                      <BigButton type="button" variant="outline" onClick={() => go("rede")}>
                        Cancelar
                      </BigButton>
                    </form>
                  </div>
                ) : (
                  <>
                    <div className="space-y-3 rounded-2xl border-2 border-destructive p-3">
                      <p className="text-lg">
                        <span className="flex items-center gap-2 text-xl font-bold">
                          <Siren className="size-7 shrink-0 text-destructive" aria-hidden /> O SOS
                          chama
                        </span>
                        {p.emergency_name || p.emergency_phone ? (
                          <b className="break-words">
                            {[p.emergency_name, fmtPhone(p.emergency_phone)]
                              .filter(Boolean)
                              .join(" · ")}
                          </b>
                        ) : (
                          "Ninguém cadastrado ainda."
                        )}
                      </p>
                      <BigButton variant="outline" onClick={() => go("sos")}>
                        <Pencil aria-hidden /> {p.emergency_phone ? "Mudar" : "Cadastrar"}
                      </BigButton>
                    </div>
                    <FamilyContacts key={search.voz} voz={!!search.voz} />
                  </>
                )}
              </div>
            </Grande>
          </>
        )}
        {noCelular ? (
          <>
            <Grande
              title="Avisos no celular"
              icon={<Bell />}
              color="bg-amber-100 text-amber-800"
              {...abre("avisos")}
            >
              <div className="p-3">
                <PushAlerts />
              </div>
            </Grande>

            <Grande
              title="Letras"
              icon={<Type />}
              color="bg-amber-100 text-amber-900"
              {...abre("leitura")}
            >
              <div className="space-y-4 p-4">
                <p className="text-lg">
                  Tamanho das letras e dos ícones:{" "}
                  <b>{(FONT_SIZES.find((x) => x.key === p.font_scale) ?? FONT_SIZES[2]).label}</b>
                </p>
                <div
                  role="group"
                  aria-label="Tamanho das letras e dos ícones"
                  className="grid grid-cols-5 gap-2"
                >
                  {FONT_SIZES.map((x) => (
                    <button
                      key={x.key}
                      type="button"
                      aria-label={x.label}
                      aria-pressed={p.font_scale === x.key}
                      onClick={() =>
                        void updateProfile({ font_scale: p.font_scale === x.key ? "A" : x.key })
                      }
                      className={`press flex h-16 items-center justify-center rounded-2xl border-2 font-bold leading-none ${p.font_scale === x.key ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card"}`}
                      style={{ fontSize: x.show }}
                    >
                      A
                    </button>
                  ))}
                </div>
                <BigButton
                  variant={p.high_contrast ? "primary" : "outline"}
                  aria-pressed={p.high_contrast}
                  onClick={() => void updateProfile({ high_contrast: !p.high_contrast })}
                >
                  <Contrast aria-hidden /> Alto contraste:{" "}
                  {p.high_contrast ? "ligado" : "desligado"}
                </BigButton>
              </div>
            </Grande>

            <Grande
              title="Aplicativo e conta"
              icon={<Smartphone />}
              color="bg-slate-200 text-slate-800"
              {...abre("aplicativo")}
            >
              {item(
                "app",
                "Instalar ou atualizar o app",
                <>
                  <InstallButton />
                  <UpdateButton />
                </>,
              )}
              {/* Cuidar junto: apagar tudo de uma vez só no próprio cadastro. */}
              {!sharedAccount() ? item("registros", "Apagar anotações", <MyRecords />) : null}
              {item(
                "privacidade",
                "Privacidade",
                <Link to="/privacidade" className="text-lg font-bold text-primary underline">
                  Como cuidamos dos seus dados
                </Link>,
              )}
              {item(
                "conta",
                "Sair ou apagar a conta",
                <>
                  {!leaving ? (
                    <BigButton variant="outline" onClick={() => setLeaving(true)}>
                      <LogOut aria-hidden /> Sair da conta
                    </BigButton>
                  ) : (
                    <div className="space-y-3 rounded-2xl border-2 p-4">
                      <p className="text-xl font-bold">
                        Tem certeza? Para voltar, vai precisar do e-mail e da senha.
                      </p>
                      <BigButton variant="danger" onClick={() => void signOut()}>
                        <LogOut aria-hidden /> Sim, sair
                      </BigButton>
                      <BigButton variant="outline" onClick={() => setLeaving(false)}>
                        Não, ficar
                      </BigButton>
                    </div>
                  )}
                  {!confirm ? (
                    <BigButton variant="outline" onClick={() => setConfirm(true)}>
                      <Trash2 aria-hidden /> Apagar minha conta
                    </BigButton>
                  ) : (
                    <div className="space-y-3 rounded-2xl border-2 border-destructive p-4">
                      <p className="text-xl font-bold">
                        Tem certeza? Todos os seus dados serão apagados para sempre.
                      </p>
                      <BigButton variant="danger" loading={busy} onClick={() => void remove()}>
                        Sim, apagar tudo
                      </BigButton>
                      <BigButton variant="outline" onClick={() => setConfirm(false)}>
                        Não, voltar
                      </BigButton>
                    </div>
                  )}
                </>,
              )}
            </Grande>
          </>
        ) : null}
      </div>
    </Screen>
  );
}
