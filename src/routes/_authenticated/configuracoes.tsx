import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent, type ReactNode } from "react";
import {
  LogOut,
  Trash2,
  Contrast,
  Siren,
  UserRound,
  Pencil,
  Droplet,
  Smartphone,
  Type,
  ShieldCheck,
  X,
  Plus,
  Users,
  ClipboardList,
  ChevronUp,
  UsersRound,
} from "lucide-react";
import { BigButton, ErrorBox, Field, Loading, Screen, Success } from "@/components/big-ui";
import { DataState } from "@/components/data-state";
import { ModuleTabs, tabCls } from "@/components/module-tabs";
import { HealthSync } from "@/components/health-sync";
import { InstallButton } from "@/components/install-button";
import { UpdateButton } from "@/components/update-button";
import { FONT_SIZES, profileQuery, saveProfile } from "@/lib/profile";
import { useHealthProfile, bloodLongLabel, type HealthProfile } from "@/lib/health-profile";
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
import { Settings2 } from "lucide-react";

const ABAS = ["dados", "saude", "pessoas", "familia", "registros", "leitura", "app"] as const;
type Aba = (typeof ABAS)[number];

export const Route = createFileRoute("/_authenticated/configuracoes")({
  validateSearch: z.object({
    aba: z.enum(ABAS).optional(),
    /** 1 = abrir o cadastro da família com o assistente de voz. */
    voz: z.number().optional(),
  }),
  head: () => ({ meta: [{ title: "Meu perfil — Cuidar+" }] }),
  component: Perfil,
});

function Section({
  title,
  icon,
  children,
  mod,
}: {
  title: string;
  icon: ReactNode;
  children: ReactNode;
  mod?: string;
}) {
  return (
    <section
      className={`space-y-3 rounded-2xl border-2 bg-card p-4 ${mod ? `mod-${mod} mod-edge` : ""}`}
    >
      <h2 className="flex items-center gap-2 text-2xl font-bold [&_svg]:size-8">
        {icon}
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * Caixa do perfil que abre e fecha: fechada mostra o resumo do que está preenchido;
 * aberta mostra o formulário. Ao salvar, fecha de novo (tela curta).
 */
function Fold({
  title,
  icon,
  summary,
  open,
  onToggle,
  children,
  editLabel = "Editar",
}: {
  title: string;
  icon: ReactNode;
  summary: ReactNode;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
  editLabel?: string;
}) {
  return (
    <section className="rounded-3xl border-2 bg-card">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="press block w-full p-4 text-left"
      >
        <span className="flex items-center gap-3">
          <span className="shrink-0 [&_svg]:size-8">{icon}</span>
          <span className="min-w-0 flex-1 text-2xl font-bold leading-tight">{title}</span>
          <span className="flex shrink-0 items-center gap-1 rounded-xl border-2 px-2 py-1 text-base font-bold text-primary">
            {open ? (
              <>
                Fechar <ChevronUp className="size-5" aria-hidden />
              </>
            ) : (
              <>
                <Pencil className="size-5" aria-hidden /> {editLabel}
              </>
            )}
          </span>
        </span>
        {!open ? <span className="mt-2 block space-y-0.5 text-lg">{summary}</span> : null}
      </button>
      {open ? <div className="space-y-4 border-t-2 p-4">{children}</div> : null}
    </section>
  );
}

const Line = ({ label, value }: { label: string; value: string | null | undefined }) => (
  <span className="block">
    <span className="text-muted-foreground">{label}: </span>
    <b className={value ? "" : "font-semibold text-muted-foreground"}>{value || "não informado"}</b>
  </span>
);

const fmtPhone = (d?: string | null) =>
  d && d.length >= 10 ? `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}` : (d ?? null);

function Perfil() {
  const { data: p, isLoading } = useQuery(profileQuery);
  const health = useHealthProfile();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const del = deleteMyAccount;
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [editing, setEditing] = useState<null | "dados" | "saude" | "sos">(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const search = Route.useSearch();
  const person = useActivePerson();
  const aba: Aba = search.aba ?? "dados";
  if (isLoading || !p) return <Loading />;
  const h = health.data;

  const done = (t = "Pronto, salvo!") => {
    setMsg({ ok: true, t });
    setEditing(null);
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
  const age = p.birth_date
    ? Math.floor((Date.now() - new Date(p.birth_date).getTime()) / 31557600000)
    : null;

  return (
    <Screen
      title="Meu perfil"
      back
      mod="neutro"
      icon={UserRound}
      voice={false}
      tabs={
        <ModuleTabs label="Ajustes do perfil">
          {(
            [
              ["leitura", "Leitura", Type],
              ["app", "App e conta", Settings2],
            ] as const
          ).map(([k, t, I]) => (
            <Link
              key={k}
              to="/configuracoes"
              search={{ aba: k }}
              aria-current={aba === k ? "page" : undefined}
              className={tabCls(aba === k)}
            >
              <I aria-hidden /> {t}
            </Link>
          ))}
        </ModuleTabs>
      }
    >
      <nav
        aria-label="Partes do perfil"
        className="mb-5 grid grid-cols-5 gap-1.5 letrao:grid-cols-3"
      >
        {(
          [
            ["dados", "Meus dados", UserRound],
            ["saude", "Saúde", Droplet],
            ["pessoas", "Pessoas", UsersRound],
            ["familia", "Família", Users],
            ["registros", "Meus registros", ClipboardList],
          ] as const
        ).map(([k, t, I]) => (
          <Link
            key={k}
            to="/configuracoes"
            search={{ aba: k }}
            aria-current={aba === k ? "page" : undefined}
            className={`press flex min-h-20 flex-col items-center justify-center gap-1 rounded-2xl border-2 px-0.5 text-center text-xs font-bold leading-tight ${aba === k ? "border-primary bg-primary text-primary-foreground shadow-md" : "bg-card"}`}
          >
            <I className="size-7" aria-hidden /> {t}
          </Link>
        ))}
      </nav>
      <div className="space-y-6">
        {msg ? msg.ok ? <Success>{msg.t}</Success> : <ErrorBox>{msg.t}</ErrorBox> : null}

        {aba === "dados" ? (
          <>
            {/* Meus dados */}
            <Fold
              title="Meus dados"
              icon={<UserRound aria-hidden />}
              open={editing === "dados"}
              onToggle={() => setEditing(editing === "dados" ? null : "dados")}
              summary={
                <>
                  <Line label="Nome" value={p.full_name} />
                  <Line label="Idade" value={age != null ? `${age} anos` : null} />
                  <Line label="Celular" value={fmtPhone(h.phone)} />
                  <Line label="Endereço" value={h.address} />
                </>
              }
            >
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
                <BigButton type="button" variant="outline" onClick={() => setEditing(null)}>
                  Cancelar
                </BigButton>
              </form>
            </Fold>
          </>
        ) : null}
        {aba === "familia" ? <FamilyContacts key={search.voz} voz={!!search.voz} /> : null}
        {aba === "registros" ? <MyRecords /> : null}
        {aba === "pessoas" ? <PeopleManager /> : null}
        {aba === "saude" ? (
          <>
            {person ? (
              <p className="rounded-2xl border-2 border-primary bg-card p-3 text-lg">
                Peso, altura e IMC abaixo são de <b>{person.name}</b>. A ficha de saúde dele(a) fica
                em <b>Pessoas</b>.
              </p>
            ) : null}
            {/* Peso, altura e IMC (o peso entra no Histórico de Como estou) */}
            <BodyMeasures />
            {/* Ficha de saúde */}
            <Fold
              title="Ficha de saúde"
              icon={<Droplet className="text-destructive" aria-hidden />}
              open={editing === "saude"}
              onToggle={() => setEditing(editing === "saude" ? null : "saude")}
              summary={
                <>
                  <Line label="Tipo sanguíneo" value={bloodLongLabel(h)} />
                  <Line label="Alergias" value={h.allergies.join(", ")} />
                  <Line label="Doenças / condições" value={h.conditions.join(", ")} />
                  <Line
                    label="Plano de saúde"
                    value={[h.health_plan, h.health_plan_number].filter(Boolean).join(" — ")}
                  />
                  <Line label="Recado para emergência" value={h.emergency_notes} />
                  <span className="block pt-1 text-base text-muted-foreground">
                    Aparece na tela do SOS, para quem vier ajudar.
                  </span>
                </>
              }
            >
              <DataState q={health.q}>
                <HealthForm
                  h={h}
                  onSave={(v) => void updateHealth(v)}
                  onCancel={() => setEditing(null)}
                  saving={health.saving}
                />
              </DataState>
            </Fold>
          </>
        ) : null}
        {aba === "dados" ? (
          <>
            {/* Contato SOS */}
            <Fold
              title="Contato do SOS"
              icon={<Siren className="text-destructive" aria-hidden />}
              open={editing === "sos"}
              onToggle={() => setEditing(editing === "sos" ? null : "sos")}
              summary={
                <>
                  <Line
                    label="Principal"
                    value={
                      p.emergency_name
                        ? `${p.emergency_name} — ${fmtPhone(p.emergency_phone) ?? ""}`
                        : null
                    }
                  />
                  <span className="block pt-1 text-base text-muted-foreground">
                    Mais pessoas: aba Família.
                  </span>
                </>
              }
            >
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
                <BigButton type="button" variant="outline" onClick={() => setEditing(null)}>
                  Cancelar
                </BigButton>
              </form>
            </Fold>
          </>
        ) : null}
        {aba === "leitura" ? (
          <>
            {/* Leitura */}
            <Section title="Leitura" icon={<Type aria-hidden />}>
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
            </Section>
          </>
        ) : null}
        {aba === "saude" && !person ? <HealthSync /> : null}
        {aba === "app" ? (
          <>
            {/* Partes que aparecem para cada pessoa da conta */}
            <VisibleModsSettings />

            <Section title="Aplicativo" icon={<Smartphone aria-hidden />}>
              <InstallButton />
              <UpdateButton />
            </Section>

            <Section title="Privacidade" icon={<ShieldCheck aria-hidden />}>
              <Link to="/privacidade" className="text-lg font-bold text-primary underline">
                Como cuidamos dos seus dados
              </Link>
            </Section>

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
              <BigButton variant="danger" onClick={() => setConfirm(true)}>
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
          </>
        ) : null}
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
