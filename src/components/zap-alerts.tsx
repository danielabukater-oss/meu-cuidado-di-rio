import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, MessageCircle, Pencil, Plus, Send, X } from "lucide-react";
import { BigButton, ErrorBox, Field, Success, bigBtn } from "@/components/big-ui";
import { More } from "@/components/compact";
import { DeleteButton } from "@/components/delete-button";
import { logEvent } from "@/lib/logger";
import { usePeople } from "@/lib/person-data";
import { shortNames } from "@/lib/person-day";
import { whatsappLink } from "@/lib/phone-links";
import { cleanPhone, titularQuery } from "@/lib/profile";
import { zap, type ZapContact, type ZapState } from "@/lib/zap-client";
import { LAST_BOTS, botLink, fetchBots } from "@/lib/zap-bots";
import { ZAP_ALLOW, ZAP_WAITS, cleanZapKey } from "@/lib/zap-late";

const KEY = ["zap"];
const fmtPhone = (p: string) => p.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");
const waitText = (m: number) => (m < 60 ? `${m} min` : `${m / 60} h`);
const first = (n: string) => n.trim().split(/\s+/)[0] ?? n;

const steps = (name: string, bots: string[]) =>
  `Oi, ${first(name)}! Para receber no WhatsApp os avisos de remédio atrasado do Cuidar+:\n\n1. Toque no primeiro link e envie a mensagem que já vem escrita. Não respondeu em 2 minutos? Tente o próximo:\n${bots.map(botLink).join("\n")}\n\n2. A resposta traz um número (apikey). Mande esse número para mim.`;

/** Perfil → Cuidar junto: quem recebe WhatsApp quando um remédio atrasa, e de quem. */
export function ZapAlerts() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: KEY, queryFn: () => zap("listar"), retry: 1 });
  const { list } = usePeople();
  const { data: me } = useQuery(titularQuery());
  const [open, setOpen] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const names = shortNames(list.map((p) => p.name));
  const people = [
    { id: "eu", name: first(me?.full_name ?? "") || "Titular" },
    ...list.map((p, i) => ({ id: p.id, name: names[i] ?? p.name })),
  ];
  const z = q.data;

  const run = async (
    action: Parameters<typeof zap>[0],
    data: Record<string, unknown>,
    done?: string,
  ): Promise<ZapState | null> => {
    setMsg(null);
    try {
      const next = await zap(action, data);
      qc.setQueryData(KEY, next);
      if (done) setMsg({ ok: true, t: done });
      return next;
    } catch (e) {
      setMsg({ ok: false, t: e instanceof Error ? e.message : "Não deu certo. Tente de novo." });
      return null;
    }
  };
  const flip = (c: ZapContact, id: string) =>
    void run("salvar", {
      ...c,
      people: c.people.includes(id) ? c.people.filter((x) => x !== id) : [...c.people, id],
    });
  const adjust = (v: Partial<Pick<ZapState, "wait" | "showMed">>) =>
    z &&
    void run("ajustar", {
      wait: z.wait,
      showMed: z.showMed,
      ...v,
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });

  const ready = z?.contacts.filter((c) => c.state === "ok" && c.people.length).length ?? 0;
  const sub = !z
    ? "Remédio atrasado"
    : ready
      ? `${ready} ${ready === 1 ? "recebe" : "recebem"}`
      : "Ninguém recebe ainda";
  const chip = (on: boolean) =>
    `press min-h-12 rounded-xl border-2 px-2 text-base font-bold leading-tight ${on ? "mod-solid mod-edge" : "bg-card"}`;

  return (
    <More
      title="Remédio atrasado: avisar pelo WhatsApp"
      sub={sub}
      icon={<MessageCircle className="size-7 shrink-0 text-[#1a8d3e]" aria-hidden />}
    >
      {q.isError ? (
        <>
          <ErrorBox>Não consegui carregar. Confira a internet.</ErrorBox>
          <BigButton variant="outline" onClick={() => void q.refetch()}>
            Tentar de novo
          </BigButton>
        </>
      ) : !z ? (
        <p className="text-lg">Carregando…</p>
      ) : (
        <>
          <p className="text-base leading-snug">
            Passou da hora e ninguém marcou o remédio? Quem você escolher recebe uma mensagem.
          </p>
          {z.contacts.length ? (
            <div className="space-y-3" role="group" aria-label="Quem recebe aviso de quem">
              <p className="text-base font-bold">Quem recebe aviso de quem</p>
              {z.contacts.map((c) => (
                <section
                  key={c.id}
                  aria-label={c.name}
                  className="space-y-2 rounded-2xl border-2 p-2"
                >
                  <button
                    type="button"
                    aria-expanded={open === c.id}
                    onClick={() => {
                      setMsg(null);
                      setOpen(open === c.id ? null : c.id);
                    }}
                    className="press flex min-h-12 w-full items-center gap-2 text-left"
                  >
                    <span className="min-w-0 flex-1 break-words leading-tight">
                      <span className="block text-lg font-bold leading-tight">{c.name}</span>
                      <span className="block text-base">
                        {c.state === "ok"
                          ? c.people.length
                            ? "✅ Recebe avisos de:"
                            : "Escolha de quem avisar:"
                          : c.state === "falta"
                            ? "⚠️ Falta a chave. Toque aqui"
                            : "⚠️ Chave recusada. Toque aqui"}
                      </span>
                    </span>
                    <Pencil className="size-6 shrink-0" aria-hidden />
                  </button>
                  <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,6.6rem),1fr))] gap-1">
                    {people.map((p) => {
                      const on = c.people.includes(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          aria-pressed={on}
                          aria-label={`Avisar ${c.name} sobre ${p.name}`}
                          onClick={() => flip(c, p.id)}
                          className={`${chip(on)} flex min-w-0 items-center justify-center gap-1`}
                        >
                          {on ? <Check className="size-5 shrink-0" aria-hidden /> : null}
                          <span className="min-w-0 truncate">{p.name}</span>
                        </button>
                      );
                    })}
                  </div>
                  {open === c.id ? (
                    <Contact
                      c={c}
                      onSave={(d) => run("salvar", { ...c, ...d })}
                      onTest={() =>
                        run("testar", { id: c.id }).then((r) => {
                          const s = r?.contacts.find((x) => x.id === c.id)?.state;
                          if (s)
                            setMsg(
                              s === "ok"
                                ? {
                                    ok: true,
                                    t: `Teste enviado. Chega em 1 ou 2 minutos no WhatsApp de ${first(c.name)}.`,
                                  }
                                : {
                                    ok: false,
                                    t: "O CallMeBot recusou a chave. Confira o número da chave e o celular.",
                                  },
                            );
                        })
                      }
                      onDelete={async () => {
                        if (await run("apagar", { id: c.id }, `${c.name} não recebe mais avisos.`))
                          setOpen(null);
                      }}
                    />
                  ) : null}
                </section>
              ))}
            </div>
          ) : null}
          {msg ? msg.ok ? <Success>{msg.t}</Success> : <ErrorBox>{msg.t}</ErrorBox> : null}
          {open === "novo" ? (
            <NumberForm
              onCancel={() => setOpen(null)}
              onSave={async (d) => {
                const had = new Set(z.contacts.map((c) => c.id));
                const r = await run("salvar", { ...d, people: people.map((p) => p.id) });
                if (!r) return;
                void logEvent("info", "Ação: número de WhatsApp cadastrado para avisos");
                setOpen(r.contacts.find((c) => !had.has(c.id))?.id ?? null);
              }}
            />
          ) : z.contacts.length < 5 ? (
            <BigButton
              onClick={() => {
                setMsg(null);
                setOpen("novo");
              }}
            >
              <Plus aria-hidden />{" "}
              {z.contacts.length ? "Cadastrar outro número" : "Cadastrar número"}
            </BigButton>
          ) : null}
          {z.contacts.length ? (
            <>
              <div role="group" aria-label="Avisar depois de" className="space-y-1">
                <p className="text-base font-bold">Avisar quando atrasar</p>
                <div className="grid grid-cols-4 gap-1">
                  {ZAP_WAITS.map((w) => (
                    <button
                      key={w}
                      type="button"
                      aria-pressed={z.wait === w}
                      className={chip(z.wait === w)}
                      onClick={() => adjust({ wait: w })}
                    >
                      {waitText(w)}
                    </button>
                  ))}
                </div>
              </div>
              <div role="group" aria-label="O que a mensagem mostra" className="space-y-1">
                <p className="text-base font-bold">O que a mensagem mostra</p>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    aria-pressed={!z.showMed}
                    className={chip(!z.showMed)}
                    onClick={() => adjust({ showMed: false })}
                  >
                    Pessoa e hora
                  </button>
                  <button
                    type="button"
                    aria-pressed={z.showMed}
                    className={chip(z.showMed)}
                    onClick={() => adjust({ showMed: true })}
                  >
                    Também o remédio
                  </button>
                </div>
              </div>
            </>
          ) : null}
          <p className="text-base leading-snug text-muted-foreground">
            A mensagem sai pelo CallMeBot, um serviço gratuito de fora do Cuidar+: ele recebe o
            celular e o texto. Pode falhar ou demorar, então não troca o alarme do remédio.
          </p>
        </>
      )}
    </More>
  );
}

/** Nome e celular: número novo ou, com `start`, mudar um que já está na lista. */
function NumberForm({
  start,
  onSave,
  onCancel,
}: {
  start?: { name: string; phone: string };
  onSave: (d: { name: string; phone: string }) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(start?.name ?? "");
  const [phone, setPhone] = useState(start ? fmtPhone(start.phone) : "");
  const [err, setErr] = useState<{ name?: string; phone?: string }>({});
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="space-y-3 rounded-2xl border-2 p-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const p = cleanPhone(phone);
        const bad = {
          ...(name.trim().length < 2 ? { name: "Escreva o nome." } : {}),
          ...(/^[1-9]\d{9,10}$/.test(p) ? {} : { phone: "Escreva o celular com DDD." }),
        };
        setErr(bad);
        if (Object.keys(bad).length) return;
        setBusy(true);
        void onSave({ name: name.trim(), phone: p }).finally(() => setBusy(false));
      }}
    >
      <Field
        id="zap-nome"
        label="Quem vai receber"
        value={name}
        error={err.name}
        onChange={(e) => setName(e.target.value)}
      />
      <Field
        id="zap-celular"
        label="WhatsApp com DDD"
        type="tel"
        inputMode="tel"
        autoComplete="off"
        value={phone}
        error={err.phone}
        onChange={(e) => setPhone(e.target.value)}
      />
      {start ? (
        <p className="text-base leading-snug">
          A chave vale só para um celular: trocando o número, é preciso autorizar de novo.
        </p>
      ) : null}
      <BigButton type="submit" loading={busy}>
        <Check aria-hidden /> {start ? "Salvar" : "Continuar"}
      </BigButton>
      <BigButton type="button" variant="outline" onClick={onCancel}>
        <X aria-hidden /> Cancelar
      </BigButton>
    </form>
  );
}

/** Um número: pedir a chave (cada celular pede a sua), testar e tirar. */
function Contact({
  c,
  onSave,
  onTest,
  onDelete,
}: {
  c: ZapContact;
  onSave: (d: { key: string } | { name: string; phone: string }) => Promise<ZapState | null>;
  onTest: () => Promise<unknown>;
  onDelete: () => Promise<void>;
}) {
  const [key, setKey] = useState("");
  const [change, setChange] = useState(false);
  const [edit, setEdit] = useState(false);
  const [err, setErr] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const who = first(c.name);
  const ask = c.state !== "ok" || change;
  const { data: bots = LAST_BOTS } = useQuery({
    queryKey: ["zap-bots"],
    queryFn: fetchBots,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
    enabled: ask,
  });
  const test = async () => {
    setBusy(true);
    await onTest();
    setBusy(false);
  };
  return (
    <div className="space-y-3 border-t-2 pt-3">
      {edit ? (
        <NumberForm
          start={c}
          onCancel={() => setEdit(false)}
          onSave={async (d) => {
            if (await onSave(d)) setEdit(false);
          }}
        />
      ) : (
        <>
          <p className="text-base">Celular: {fmtPhone(c.phone)}</p>
          <BigButton variant="outline" onClick={() => setEdit(true)}>
            <Pencil aria-hidden /> Editar nome ou celular
          </BigButton>
        </>
      )}
      {edit ? null : ask ? (
        <form
          className="space-y-3"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const k = cleanZapKey(key);
            setErr(k ? undefined : "A chave tem só números. Confira a resposta que chegou.");
            if (!k) return;
            setBusy(true);
            void onSave({ key: k }).then(async (r) => {
              if (r) {
                setKey("");
                setChange(false);
                await onTest();
              }
              setBusy(false);
            });
          }}
        >
          <p className="text-base leading-snug">
            Já tem a chave deste celular em outro app, como o Alerta de Viagem? É a mesma: escreva
            direto no passo 2.
          </p>
          <p className="text-lg leading-snug">
            <b>1.</b> {who} autoriza no próprio WhatsApp, uma vez só. Não respondeu em 2 minutos?
            Tente o número seguinte.
          </p>
          {bots.full ? (
            <p className="rounded-2xl border-2 border-yellow-500 bg-yellow-50 p-3 text-base font-bold leading-snug">
              O CallMeBot avisa que está lotado agora. Pode ser que nenhum responda; tente de novo
              mais tarde.
            </p>
          ) : null}
          <ul className="space-y-2" aria-label="Números do robô">
            {bots.numbers.map((n, i) => (
              <li key={n}>
                <a
                  href={botLink(n)}
                  target="_blank"
                  rel="noreferrer"
                  className="press flex min-h-14 items-center gap-2 rounded-2xl border-2 border-primary bg-card px-3 py-1 text-primary"
                >
                  <MessageCircle className="size-6 shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block text-base font-bold">{i + 1}ª opção: autorizar</span>
                    <span className="block text-base tabular-nums">{n}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
          <p className="break-words text-base text-muted-foreground">
            A frase já vai escrita: “{ZAP_ALLOW}”.
          </p>
          <a
            href={whatsappLink(c.phone, steps(c.name, bots.numbers))}
            target="_blank"
            rel="noreferrer"
            className={bigBtn("whatsapp")}
          >
            <Send aria-hidden /> É outro celular: mandar os links
          </a>
          <p className="text-lg leading-snug">
            <b>2.</b> O robô responde com um número. Escreva aqui:
          </p>
          <Field
            id={`zap-chave-${c.id}`}
            label="Chave (apikey)"
            inputMode="numeric"
            autoComplete="off"
            value={key}
            error={err}
            onChange={(e) => setKey(e.target.value)}
          />
          <BigButton type="submit" loading={busy}>
            <Check aria-hidden /> Salvar e testar
          </BigButton>
        </form>
      ) : (
        <>
          <BigButton variant="outline" loading={busy} onClick={() => void test()}>
            <Send aria-hidden /> Mandar um teste
          </BigButton>
          <button
            type="button"
            className="press min-h-12 w-full text-base font-bold text-primary underline"
            onClick={() => setChange(true)}
          >
            Trocar a chave
          </button>
        </>
      )}
      <DeleteButton
        label="Tirar este número"
        ask={`Parar de avisar ${c.name}?`}
        onDelete={onDelete}
      />
    </div>
  );
}
