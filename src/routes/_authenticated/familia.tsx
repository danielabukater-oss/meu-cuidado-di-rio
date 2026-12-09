import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { Users, Phone, MessageCircle, Trash2, Plus, ArrowUp, Siren } from "lucide-react";
import { BigButton, ErrorBox, Field, Screen, Success, bigBtn } from "@/components/big-ui";
import { DataState } from "@/components/data-state";
import { useList, useSave } from "@/lib/db";
import { logEvent } from "@/lib/logger";
import { telLink, whatsappLink } from "@/lib/phone-links";

export const Route = createFileRoute("/_authenticated/familia")({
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

function Familia() {
  const q = useList<Contact>("emergency_contacts", { order: "priority", ascending: true });
  const { save, remove } = useSave("emergency_contacts");
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const list = q.data ?? [];

  const add = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const name = String(f.get("name") ?? "").trim();
    const phone = String(f.get("phone") ?? "").replace(/\D/g, "");
    if (!name || phone.length < 10 || phone.length > 11)
      return setMsg({ ok: false, t: "Preencha o nome e o celular com DDD." });
    try {
      await save.mutateAsync({
        name,
        phone,
        relation: String(f.get("relation") ?? "").trim() || null,
        priority: list.length + 1,
      });
      void logEvent("info", "Ação: contato da família cadastrado");
      setAdding(false);
      setMsg({ ok: true, t: "Contato salvo!" });
    } catch {
      setMsg({ ok: false, t: "Não consegui salvar." });
    }
  };
  const up = async (c: Contact, i: number) => {
    const prev = list[i - 1];
    if (!prev) return;
    await save.mutateAsync({ id: c.id, priority: prev.priority });
    await save.mutateAsync({ id: prev.id, priority: c.priority });
  };

  return (
    <Screen title="Minha família" back mod="familia" icon={Users}>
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
          <form
            onSubmit={(e) => void add(e)}
            className="mt-4 space-y-4 rounded-2xl border-2 p-4"
            noValidate
          >
            <p className="text-lg">Para o familiar preencher.</p>
            <Field id="name" name="name" label="Nome" />
            <Field id="relation" name="relation" label="Parentesco (ex.: filha)" />
            <Field id="phone" name="phone" type="tel" inputMode="numeric" label="Celular com DDD" />
            <BigButton type="submit" loading={save.isPending}>
              Salvar contato
            </BigButton>
            <BigButton type="button" variant="outline" onClick={() => setAdding(false)}>
              Cancelar
            </BigButton>
          </form>
        ) : (
          <BigButton className="mt-4" onClick={() => setAdding(true)}>
            <Plus aria-hidden /> Adicionar pessoa
          </BigButton>
        )}
      </DataState>
    </Screen>
  );
}
