import { useEffect, useState, type FormEvent } from "react";
import {
  Phone,
  MessageCircle,
  Trash2,
  Plus,
  ArrowUp,
  Siren,
  Mic,
  ContactRound,
} from "lucide-react";
import { BigButton, ErrorBox, Field, Success, bigBtn } from "@/components/big-ui";
import { DataState } from "@/components/data-state";
import { VoiceWizard, type WizardStep, type WizardValue } from "@/components/voice-wizard";
import { parsePhone, phoneDigits } from "@/lib/voice-tools";
import { cleanText, fillContact } from "@/lib/voice-fill";
import { useList, useSave } from "@/lib/db";
import { logEvent } from "@/lib/logger";
import { telLink, whatsappLink } from "@/lib/phone-links";
import { phoneFromContact } from "@/lib/contacts";

// Minha família (contatos do SOS), agora dentro do Perfil.

type ContactsApi = {
  select: (p: string[], o: { multiple: boolean }) => Promise<{ name?: string[]; tel?: string[] }[]>;
};

export type Contact = {
  id: string;
  name: string;
  relation: string | null;
  phone: string;
  priority: number;
};

const RELATIONS = [
  { value: "Filha", label: "Filha" },
  { value: "Filho", label: "Filho" },
  { value: "Neta", label: "Neta" },
  { value: "Neto", label: "Neto" },
  { value: "Esposa", label: "Esposa", aliases: ["mulher"] },
  { value: "Marido", label: "Marido", aliases: ["esposo"] },
  { value: "Irmã", label: "Irmã", aliases: ["irma"] },
  { value: "Irmão", label: "Irmão", aliases: ["irmao"] },
  { value: "Sobrinha", label: "Sobrinha" },
  { value: "Sobrinho", label: "Sobrinho" },
  { value: "Nora", label: "Nora" },
  { value: "Genro", label: "Genro" },
  { value: "Vizinha", label: "Vizinha" },
  { value: "Vizinho", label: "Vizinho" },
  { value: "Amiga", label: "Amiga" },
  { value: "Amigo", label: "Amigo" },
  { value: "Cuidadora", label: "Cuidadora" },
  { value: "Cuidador", label: "Cuidador" },
];

export function FamilyContacts({ voz }: { voz?: boolean }) {
  const q = useList<Contact>("emergency_contacts", { order: "priority", ascending: true });
  const { save, remove } = useSave("emergency_contacts");
  const [adding, setAdding] = useState(!!voz);
  const [wizard, setWizard] = useState(!!voz);
  const [name, setName] = useState("");
  const [relation, setRelation] = useState("");
  const [phone, setPhone] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const list = q.data ?? [];
  // Pedido por voz feito com a tela já aberta: abre o cadastro com o assistente.
  useEffect(() => {
    if (voz) {
      setAdding(true);
      setWizard(true);
    }
  }, [voz]);

  /** Mostra o erro na tela e devolve para o assistente de voz falar. */
  const fail = (t: string) => {
    setMsg({ ok: false, t });
    return t;
  };
  const salvar = async (): Promise<string | undefined> => {
    const n = name.trim();
    const ph = phone.replace(/\D/g, "");
    if (!n || ph.length < 10 || ph.length > 11) return fail("Preencha o nome e o celular com DDD.");
    try {
      await save.mutateAsync({
        name: n,
        phone: ph,
        relation: relation.trim() || null,
        priority: list.length + 1,
      });
      void logEvent("info", "Ação: contato da família cadastrado");
      setAdding(false);
      setWizard(false);
      setName("");
      setRelation("");
      setPhone("");
      setMsg({ ok: true, t: "Contato salvo!" });
      return undefined;
    } catch {
      return fail("Não consegui salvar. Tente de novo.");
    }
  };
  const add = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void salvar();
  };

  const steps: WizardStep[] = [
    {
      id: "name",
      label: "Nome",
      kind: "text",
      ask: "Qual é o nome da pessoa?",
      loose: true,
      parse: (t) => fillContact(t, RELATIONS)["name"] ?? (cleanText(t) || undefined),
    },
    {
      id: "relation",
      label: "Quem é",
      words: ["parentesco"],
      kind: "choice",
      optional: true,
      ask: "Quem é essa pessoa para você? Por exemplo: filha, neto ou vizinha.",
      options: RELATIONS,
    },
    {
      id: "phone",
      label: "Celular",
      words: ["telefone", "numero", "whatsapp"],
      kind: "text",
      ask: "Qual é o celular, com DDD? Fale os números devagar.",
      parse: (t) => phoneDigits(t) || undefined,
      check: (v) => {
        const d = String(v);
        if (parsePhone(d)) return undefined;
        const heard = d.split("").join(" ");
        return d.length < 10
          ? `Ouvi ${heard}. Faltam números. Continue, ou fale tudo com o DDD.`
          : `Ouvi ${heard}. São números demais.`;
      },
      show: (v) => {
        const d = parsePhone(String(v)) ?? "";
        return d ? `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}` : String(v);
      },
    },
  ];
  const onValue = (id: string, v: WizardValue) => {
    if (id === "name") setName(String(v));
    if (id === "relation") setRelation(String(v));
    if (id === "phone") setPhone(parsePhone(String(v)) ?? "");
  };
  // Agenda de contatos do celular (Android/Chrome). O iPhone ainda não permite.
  const hasContacts = typeof navigator !== "undefined" && "contacts" in navigator;
  const pickContact = async () => {
    const api = (navigator as unknown as { contacts?: ContactsApi }).contacts;
    if (!api) return;
    try {
      const [r] = await api.select(["name", "tel"], { multiple: false });
      if (!r) return;
      if (r.name?.[0]) setName(r.name[0]);
      const tel = phoneFromContact(r.tel?.[0] ?? "");
      if (tel) setPhone(tel);
      else if (r.tel?.[0]) setMsg({ ok: false, t: "Confira o celular: precisa ter DDD." });
    } catch {
      /* a pessoa fechou a agenda */
    }
  };
  const up = async (c: Contact, i: number) => {
    const prev = list[i - 1];
    if (!prev) return;
    await save.mutateAsync({ id: c.id, priority: prev.priority });
    await save.mutateAsync({ id: prev.id, priority: c.priority });
  };

  return (
    <div className="mod-familia">
      <p className="mb-4 text-lg">
        <Siren className="mr-1 inline size-6 text-destructive" aria-hidden />
        Estas pessoas recebem o pedido de ajuda do SOS, na ordem da lista.
      </p>
      {msg ? (
        <div className="mb-4">
          {msg.ok ? <Success>{msg.t}</Success> : <ErrorBox>{msg.t}</ErrorBox>}
        </div>
      ) : null}
      <DataState q={q}>
        <ul className="space-y-3">
          {list.map((c, i) => (
            <li key={c.id} className="space-y-2 rounded-2xl border-2 bg-card p-4">
              <p className="text-2xl font-bold">
                {i + 1}. {c.name}
              </p>
              {c.relation ? <p className="text-lg text-muted-foreground">{c.relation}</p> : null}
              <div className="grid grid-cols-2 gap-2">
                <a href={telLink(c.phone)} className={bigBtn("primary")}>
                  <Phone aria-hidden /> Ligar
                </a>
                <a
                  href={whatsappLink(c.phone, "Oi! Mensagem enviada pelo Cuidar+.")}
                  target="_blank"
                  rel="noreferrer"
                  className={bigBtn("secondary")}
                >
                  <MessageCircle aria-hidden /> WhatsApp
                </a>
                {i > 0 ? (
                  <BigButton variant="outline" onClick={() => void up(c, i)}>
                    <ArrowUp aria-hidden /> Subir
                  </BigButton>
                ) : (
                  <span />
                )}
                <BigButton
                  variant="outline"
                  onClick={() =>
                    confirm(`Tirar ${c.name} da lista?`) && void remove.mutateAsync(c.id)
                  }
                >
                  <Trash2 aria-hidden /> Tirar
                </BigButton>
              </div>
            </li>
          ))}
        </ul>
        {adding ? (
          <div className="mt-4 space-y-4 rounded-2xl border-2 p-4">
            {wizard ? (
              <VoiceWizard
                title="Cadastrar pessoa da família"
                example="minha filha Maria, celular quinze, nove nove oito sete seis, cinco quatro três dois."
                steps={steps}
                extract={(t) => fillContact(t, RELATIONS)}
                onValue={onValue}
                onFinish={salvar}
                onClose={() => setWizard(false)}
              />
            ) : (
              <BigButton
                type="button"
                variant="primary"
                className="min-h-16 text-xl"
                onClick={() => setWizard(true)}
              >
                <Mic aria-hidden /> Cadastrar falando
              </BigButton>
            )}
            <form onSubmit={add} className="space-y-4" noValidate>
              <p className="text-lg">Para o familiar preencher.</p>
              {hasContacts ? (
                <BigButton type="button" variant="secondary" onClick={() => void pickContact()}>
                  <ContactRound aria-hidden /> Escolher da agenda do celular
                </BigButton>
              ) : (
                <p className="text-base text-muted-foreground">
                  Neste celular não dá para abrir a agenda de contatos pelo app (o iPhone não
                  permite). Digite o nome e o celular abaixo.
                </p>
              )}
              <Field
                id="name"
                name="name"
                label="Nome"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <fieldset className="space-y-2">
                <legend className="text-lg font-bold">Parentesco</legend>
                <div className="grid grid-cols-3 gap-2">
                  {RELATIONS.map((r) => (
                    <button
                      key={r.value}
                      type="button"
                      aria-pressed={relation === r.value}
                      onClick={() => setRelation(relation === r.value ? "" : r.value)}
                      className={`press min-h-12 rounded-xl border-2 px-1 text-base font-bold ${relation === r.value ? "mod-solid mod-edge" : "bg-card"}`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
                <Field
                  id="relation"
                  name="relation"
                  label="Outro parentesco (se não estiver acima)"
                  value={RELATIONS.some((r) => r.value === relation) ? "" : relation}
                  onChange={(e) => setRelation(e.target.value)}
                />
              </fieldset>
              <Field
                id="phone"
                name="phone"
                type="tel"
                inputMode="numeric"
                label="Celular com DDD"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
              <BigButton type="submit" loading={save.isPending}>
                Salvar contato
              </BigButton>
              <BigButton
                type="button"
                variant="outline"
                onClick={() => {
                  setWizard(false);
                  setAdding(false);
                }}
              >
                Cancelar
              </BigButton>
            </form>
          </div>
        ) : (
          <BigButton className="mt-4" onClick={() => setAdding(true)}>
            <Plus aria-hidden /> Adicionar pessoa
          </BigButton>
        )}
      </DataState>
    </div>
  );
}
