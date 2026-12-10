import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { z } from "zod";
import { Users, Phone, MessageCircle, Trash2, Plus, ArrowUp, Siren, Mic } from "lucide-react";
import { BigButton, ErrorBox, Field, Screen, Success, bigBtn } from "@/components/big-ui";
import { ModuleTabs, ReportTabLabel, tabCls } from "@/components/module-tabs";
import { AreaReport } from "@/components/area-report";
import { DataState } from "@/components/data-state";
import { VoiceWizard, type WizardStep, type WizardValue } from "@/components/voice-wizard";
import { parsePhone } from "@/lib/voice-tools";
import { useList, useSave } from "@/lib/db";
import { logEvent } from "@/lib/logger";
import { telLink, whatsappLink } from "@/lib/phone-links";

export const Route = createFileRoute("/_authenticated/familia")({
  validateSearch: z.object({
    v: z.enum(["contatos", "relatorio"]).optional(),
    /** 1 = abrir já o cadastro com o assistente guiado por voz. */
    voz: z.number().optional(),
  }),
  head: () => ({ meta: [{ title: "Minha família — Cuidar+" }] }),
  component: Familia,
});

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

function FamiliaTabs({ v }: { v: "contatos" | "relatorio" }) {
  return (
    <ModuleTabs label="Partes de Minha família">
      <Link
        to="/familia"
        search={{ v: "contatos" }}
        aria-current={v === "contatos" ? "page" : undefined}
        className={tabCls(v === "contatos")}
      >
        <Users aria-hidden /> Contatos
      </Link>
      <Link
        to="/familia"
        search={{ v: "relatorio" }}
        aria-current={v === "relatorio" ? "page" : undefined}
        className={tabCls(v === "relatorio")}
      >
        <ReportTabLabel />
      </Link>
    </ModuleTabs>
  );
}

function Familia() {
  const { voz, v } = Route.useSearch();
  const q = useList<Contact>("emergency_contacts", { order: "priority", ascending: true });
  const { save, remove } = useSave("emergency_contacts");
  const [adding, setAdding] = useState(voz === 1);
  const [wizard, setWizard] = useState(voz === 1);
  const [name, setName] = useState("");
  const [relation, setRelation] = useState("");
  const [phone, setPhone] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const list = q.data ?? [];
  // Pedido por voz feito com a tela já aberta: abre o cadastro com o assistente.
  useEffect(() => {
    if (voz === 1) {
      setAdding(true);
      setWizard(true);
    }
  }, [voz]);

  const salvar = async () => {
    const n = name.trim();
    const ph = phone.replace(/\D/g, "");
    if (!n || ph.length < 10 || ph.length > 11)
      return setMsg({ ok: false, t: "Preencha o nome e o celular com DDD." });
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
    } catch {
      setMsg({ ok: false, t: "Não consegui salvar." });
    }
  };
  const add = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void salvar();
  };

  const steps: WizardStep[] = [
    { id: "name", kind: "text", ask: "Qual é o nome da pessoa?" },
    {
      id: "relation",
      kind: "text",
      optional: true,
      ask: "Quem é essa pessoa para você? Por exemplo: filha, neto ou vizinha. Se não quiser, diga pular.",
      show: (v) => {
        const t = String(v).toLowerCase();
        return (
          RELATIONS.find((r) =>
            [r.label, ...(r.aliases ?? [])].some((k) => t.includes(k.toLowerCase())),
          )?.value ?? String(v)
        );
      },
    },
    {
      id: "phone",
      kind: "text",
      ask: "Qual é o celular, com DDD? Fale os números devagar.",
      check: (v) => (parsePhone(String(v)) ? undefined : "Não entendi o número."),
      show: (v) => {
        const d = parsePhone(String(v)) ?? "";
        return d ? `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}` : String(v);
      },
    },
  ];
  const onValue = (id: string, v: WizardValue) => {
    if (id === "name") setName(String(v));
    if (id === "relation") {
      const t = String(v).toLowerCase();
      const r = RELATIONS.find((x) =>
        [x.label, ...(x.aliases ?? [])].some((k) => t.includes(k.toLowerCase())),
      );
      setRelation(r?.value ?? String(v));
    }
    if (id === "phone") setPhone(parsePhone(String(v)) ?? "");
  };
  const up = async (c: Contact, i: number) => {
    const prev = list[i - 1];
    if (!prev) return;
    await save.mutateAsync({ id: c.id, priority: prev.priority });
    await save.mutateAsync({ id: prev.id, priority: c.priority });
  };

  if (v === "relatorio")
    return (
      <Screen
        title="Minha família"
        back
        mod="familia"
        icon={Users}
        tabs={<FamiliaTabs v="relatorio" />}
      >
        <AreaReport area="familia" />
      </Screen>
    );

  return (
    <Screen
      title="Minha família"
      back
      mod="familia"
      icon={Users}
      voice={!wizard}
      tabs={<FamiliaTabs v="contatos" />}
    >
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
                steps={steps}
                finishAsk={`Vou salvar ${name || "a pessoa"}. Posso salvar?`}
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
              <Field
                id="name"
                name="name"
                label="Nome"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <Field
                id="relation"
                name="relation"
                label="Parentesco (ex.: filha)"
                value={relation}
                onChange={(e) => setRelation(e.target.value)}
              />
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
    </Screen>
  );
}
