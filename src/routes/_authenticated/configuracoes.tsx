import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  ChevronDown,
  Contrast,
  LogOut,
  Plus,
  Smartphone,
  Trash2,
  Type,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { BigButton, ErrorBox, Field, Loading, Screen, Success } from "@/components/big-ui";
import { DataState } from "@/components/data-state";
import { HealthSync } from "@/components/health-sync";
import { InstallButton } from "@/components/install-button";
import { UpdateButton } from "@/components/update-button";
import { FONT_SIZES, profileQuery, saveProfile } from "@/lib/profile";
import { useHealthProfile, type HealthProfile } from "@/lib/health-profile";
import { BodyMeasures } from "@/components/body-measures";
import { FamilyContacts } from "@/components/family-contacts";
import { MyRecords } from "@/components/my-records";
import { PeopleManager } from "@/components/people";
import { VisibleModsSettings } from "@/components/visible-mods";
import { useActivePerson } from "@/lib/person-data";
import { logEvent } from "@/lib/logger";
import { deleteMyAccount } from "@/lib/account.functions";
import { supabase } from "@/integrations/supabase/client";
import { z } from "zod";

/** As quatro partes do perfil e o que há dentro de cada uma. Os endereços antigos (?aba=) continuam valendo. */
const PARTES = {
  eu: ["dados", "medidas", "saude", "celular"],
  rede: ["sos", "familia", "pessoas"],
  leitura: [],
  aplicativo: ["app", "partes", "registros", "privacidade", "conta"],
} as const;
type Parte = keyof typeof PARTES;
type Item = (typeof PARTES)[Parte][number];
type Aba = Parte | Item;
const ABAS = Object.entries(PARTES).flatMap(([k, v]) => [k, ...v]) as [Aba, ...Aba[]];
const parteDe = (aba?: Aba): Parte | undefined =>
  (Object.keys(PARTES) as Parte[]).find(
    (k) => k === aba || (PARTES[k] as readonly string[]).includes(aba ?? ""),
  );

export const Route = createFileRoute("/_authenticated/configuracoes")({
  validateSearch: z.object({
    aba: z.enum(ABAS).optional(),
    /** 1 = abrir o cadastro da família com o assistente de voz. */
    voz: z.number().optional(),
  }),
  head: () => ({ meta: [{ title: "Meu perfil — Cuidar+" }] }),
  component: Perfil,
});

/** Uma das quatro linhas grandes: abre ali mesmo, uma de cada vez. */
function Grande({
  id,
  title,
  sub,
  icon,
  color,
  open,
  onToggle,
  children,
}: {
  id: string;
  title: string;
  sub: string;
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
          className={`press flex w-full items-center gap-4 p-4 text-left letrao:min-h-20 letrao:gap-2 letrao:p-3 ${open ? "min-h-20" : "min-h-28"}`}
        >
          <span
            aria-hidden
            className={`flex shrink-0 items-center justify-center rounded-full ${color} ${open ? "size-12 [&_svg]:size-7" : "size-16 letrao:size-12 [&_svg]:size-9 letrao:[&_svg]:size-7"}`}
          >
            {icon}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-2xl font-bold leading-tight">{title}</span>
            {!open ? (
              <span className="block text-lg leading-snug text-muted-foreground letrao:hidden">
                {sub}
              </span>
            ) : null}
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

function Perfil() {
  const { data: p, isLoading } = useQuery(profileQuery);
  const health = useHealthProfile();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const del = deleteMyAccount;
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const search = Route.useSearch();
  const person = useActivePerson();
  const aba = search.aba;
  const parte = parteDe(aba);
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
  const h = health.data;

  const done = (t = "Pronto, salvo!") => {
    if (aba !== "leitura") go(parte);
    setMsg({ ok: true, t });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const fail = () => setMsg({ ok: false, t: "Não deu certo. Tente de novo." });
  const updateProfile = async (patch: Record<string, string | boolean | null>) => {
    try {
      await saveProfile(patch);
      await qc.invalidateQueries({ queryKey: ["profile"] });
      done();
    } catch {
      fail();
    }
  };
  const updateHealth = async (patch: Partial<HealthProfile>) => {
    try {
      await health.save(patch);
      void logEvent("info", "Ação: perfil de saúde atualizado");
      done();
    } catch {
      fail();
    }
  };
  const signOut = async () => {
    await logEvent("info", "Ação: saiu da conta");
    await supabase.auth.signOut();
    qc.clear();
    void navigate({ to: "/" });
  };
  const remove = async () => {
    setBusy(true);
    const r = await del().catch(() => ({ ok: false }));
    setBusy(false);
    if (!r.ok) return fail();
    await supabase.auth.signOut();
    qc.clear();
    void navigate({ to: "/" });
  };
  const linha = (k: Item, title: string, body: ReactNode) => (
    <div key={k} id={`perfil-${k}`} className="scroll-mt-24 border-b-2 last:border-b-0">
      <button
        type="button"
        aria-expanded={aba === k}
        onClick={() => go(aba === k ? parte : k)}
        className="press flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left"
      >
        <span className="min-w-0 flex-1 text-xl font-bold leading-tight">{title}</span>
        <ChevronDown
          className={`size-6 shrink-0 text-primary ${aba === k ? "rotate-180" : ""}`}
          aria-hidden
        />
      </button>
      {aba === k ? <div className="space-y-4 px-3 pb-4 pt-1">{body}</div> : null}
    </div>
  );
  const grande = (k: Parte) => ({
    id: `perfil-${k}`,
    open: parte === k,
    onToggle: () => go(parte === k ? undefined : k),
  });

  return (
    <Screen title="Meu perfil" back mod="neutro" icon={UserRound} voice={false}>
      <div className="space-y-4">
        {msg ? msg.ok ? <Success>{msg.t}</Success> : <ErrorBox>{msg.t}</ErrorBox> : null}

        <Grande
          title="Eu"
          sub="Meus dados e minha saúde"
          icon={<UserRound />}
          color="bg-blue-100 text-blue-800"
          {...grande("eu")}
        >
          {linha(
            "dados",
            "Nome, idade e celular",
            <form
              className="space-y-4"
              noValidate
              onSubmit={(e: FormEvent<HTMLFormElement>) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                const name = String(f.get("name") ?? "").trim();
                if (name.length < 2) return setMsg({ ok: false, t: "Escreva o nome." });
                void updateProfile({
                  full_name: name,
                  birth_date: String(f.get("birth") ?? "") || null,
                });
                void health
                  .save({
                    phone: String(f.get("phone") ?? "").replace(/\D/g, "") || null,
                    address: String(f.get("address") ?? "").trim() || null,
                  })
                  .catch(() => undefined);
              }}
            >
              <Field
                id="name"
                name="name"
                label="Nome"
                defaultValue={p.full_name ?? ""}
                autoComplete="name"
              />
              <Field
                id="birth"
                name="birth"
                type="date"
                label="Data de nascimento"
                defaultValue={p.birth_date ?? ""}
              />
              <Field
                id="phone"
                name="phone"
                type="tel"
                inputMode="numeric"
                label="Meu celular com DDD"
                defaultValue={h.phone ?? ""}
              />
              <Field
                id="address"
                name="address"
                label="Endereço (ajuda no SOS)"
                defaultValue={h.address ?? ""}
              />
              <BigButton type="submit">Salvar</BigButton>
              <BigButton type="button" variant="outline" onClick={() => go("eu")}>
                Cancelar
              </BigButton>
            </form>,
          )}
          {linha(
            "medidas",
            "Peso e altura",
            <>
              {person ? (
                <p className="text-lg">
                  De <b>{person.name}</b>.
                </p>
              ) : null}
              <BodyMeasures />
            </>,
          )}
          {linha(
            "saude",
            "Ficha de saúde",
            <>
              <p className="text-lg text-muted-foreground">
                {person
                  ? `Esta é a ficha do titular. A de ${person.name} fica em Família, Pessoas nesta conta.`
                  : "Aparece na tela do SOS, para quem vier ajudar."}
              </p>
              <DataState q={health.q}>
                <HealthForm
                  h={h}
                  onSave={(v) => void updateHealth(v)}
                  onCancel={() => go("eu")}
                  saving={health.saving}
                />
              </DataState>
            </>,
          )}
          {!person ? linha("celular", "Saúde do celular", <HealthSync />) : null}
        </Grande>

        <Grande
          title="Família"
          sub="SOS, contatos e pessoas"
          icon={<Users />}
          color="bg-red-100 text-red-800"
          {...grande("rede")}
        >
          {linha(
            "sos",
            "Quem o SOS chama",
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
            </form>,
          )}
          {linha(
            "familia",
            "Outros contatos",
            <FamilyContacts key={search.voz} voz={!!search.voz} />,
          )}
          {linha("pessoas", "Pessoas nesta conta", <PeopleManager />)}
        </Grande>

        <Grande
          title="Letras"
          sub="Tamanho e contraste"
          icon={<Type />}
          color="bg-amber-100 text-amber-900"
          {...grande("leitura")}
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
                  onClick={() => void updateProfile({ font_scale: x.key })}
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
              <Contrast aria-hidden /> Alto contraste: {p.high_contrast ? "ligado" : "desligado"}
            </BigButton>
          </div>
        </Grande>

        <Grande
          title="Aplicativo"
          sub="Atualizar e sair"
          icon={<Smartphone />}
          color="bg-slate-200 text-slate-800"
          {...grande("aplicativo")}
        >
          {linha(
            "app",
            "Atualizar o app",
            <>
              <InstallButton />
              <UpdateButton />
            </>,
          )}
          {linha("partes", "O que aparece no app", <VisibleModsSettings />)}
          {linha("registros", "Apagar anotações", <MyRecords />)}
          {linha(
            "privacidade",
            "Privacidade",
            <Link to="/privacidade" className="text-lg font-bold text-primary underline">
              Como cuidamos dos seus dados
            </Link>,
          )}
          {linha(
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
      </div>
    </Screen>
  );
}

const ALLERGIES = [
  "Dipirona",
  "Penicilina",
  "Anti-inflamatório",
  "AAS",
  "Sulfa",
  "Iodo / contraste",
  "Látex",
  "Frutos do mar",
  "Amendoim",
  "Lactose",
  "Glúten",
];
const CONDITIONS = [
  "Pressão alta",
  "Diabetes",
  "Problema do coração",
  "Marca-passo",
  "Asma / bronquite",
  "Alzheimer / memória",
  "Parkinson",
  "AVC (derrame) antes",
  "Problema nos rins",
  "Usa anticoagulante",
  "Usa insulina",
  "Osteoporose",
];

function Chips({
  options,
  value,
  onChange,
}: {
  options: string[];
  value: string[];
  onChange: (v: string[]) => void;
}) {
  const [other, setOther] = useState("");
  const extra = value.filter((v) => !options.includes(v));
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        {[...options, ...extra].map((o) => {
          const on = value.includes(o);
          return (
            <button
              type="button"
              key={o}
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((x) => x !== o) : [...value, o])}
              className={`press min-h-14 rounded-xl border-2 px-2 text-base font-bold ${on ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`}
            >
              {o}
            </button>
          );
        })}
      </div>
      <div className="flex gap-2">
        <input
          value={other}
          onChange={(e) => setOther(e.target.value)}
          placeholder="Outro (o familiar digita)"
          className="min-h-14 flex-1 rounded-xl border-2 bg-card px-3 text-lg"
        />
        <button
          type="button"
          aria-label="Adicionar"
          className="press min-h-14 min-w-14 rounded-xl border-2"
          onClick={() => {
            const v = other.trim();
            if (v && !value.includes(v)) onChange([...value, v]);
            setOther("");
          }}
        >
          <Plus className="mx-auto size-6" aria-hidden />
        </button>
      </div>
    </div>
  );
}

function HealthForm({
  h,
  onSave,
  onCancel,
  saving,
}: {
  h: HealthProfile;
  onSave: (v: Partial<HealthProfile>) => void;
  onCancel: () => void;
  saving: boolean;
}) {
  const [blood, setBlood] = useState(h.blood_type);
  const [rh, setRh] = useState(h.rh);
  const [allergies, setAllergies] = useState(h.allergies);
  const [conditions, setConditions] = useState(h.conditions);
  const pick = (on: boolean) =>
    `press min-h-16 rounded-2xl border-2 text-2xl font-bold ${on ? "border-destructive bg-destructive text-destructive-foreground" : "bg-card"}`;
  return (
    <form
      className="space-y-5"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        onSave({
          blood_type: blood,
          rh,
          allergies,
          conditions,
          health_plan: String(f.get("plan") ?? "").trim() || null,
          health_plan_number: String(f.get("planno") ?? "").trim() || null,
          emergency_notes: String(f.get("notes") ?? "").trim() || null,
        });
      }}
    >
      <fieldset className="space-y-2">
        <legend className="text-lg font-bold">Tipo sanguíneo</legend>
        <div className="grid grid-cols-4 gap-2">
          {(["A", "B", "AB", "O"] as const).map((b) => (
            <button
              type="button"
              key={b}
              aria-pressed={blood === b}
              className={pick(blood === b)}
              onClick={() => setBlood(blood === b ? null : b)}
            >
              {b}
            </button>
          ))}
        </div>
        <legend className="pt-2 text-lg font-bold">Fator Rh</legend>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={rh === "+"}
            className={pick(rh === "+")}
            onClick={() => setRh(rh === "+" ? null : "+")}
          >
            Positivo (+)
          </button>
          <button
            type="button"
            aria-pressed={rh === "-"}
            className={pick(rh === "-")}
            onClick={() => setRh(rh === "-" ? null : "-")}
          >
            Negativo (−)
          </button>
        </div>
        {blood ? (
          <p className="text-xl">
            Ficou:{" "}
            <b>
              {blood}
              {rh ?? ""}
            </b>
          </p>
        ) : null}
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-lg font-bold">Alergias</legend>
        <Chips options={ALLERGIES} value={allergies} onChange={setAllergies} />
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-lg font-bold">Doenças e condições</legend>
        <Chips options={CONDITIONS} value={conditions} onChange={setConditions} />
      </fieldset>
      <Field
        id="plan"
        name="plan"
        label="Plano de saúde (opcional)"
        defaultValue={h.health_plan ?? ""}
      />
      <Field
        id="planno"
        name="planno"
        label="Número da carteirinha (opcional)"
        defaultValue={h.health_plan_number ?? ""}
      />
      <Field
        id="notes"
        name="notes"
        label="Recado para emergência (ex.: usa aparelho auditivo)"
        defaultValue={h.emergency_notes ?? ""}
      />
      <BigButton type="submit" loading={saving}>
        Salvar ficha
      </BigButton>
      <BigButton type="button" variant="outline" onClick={onCancel}>
        <X aria-hidden /> Cancelar
      </BigButton>
    </form>
  );
}
