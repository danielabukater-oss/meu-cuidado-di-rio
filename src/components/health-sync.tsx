import { useEffect, useState } from "react";
import { Check, RefreshCw, Link2, Settings2, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { BigButton, ErrorBox, Loading, Success } from "@/components/big-ui";
import {
  healthStatus,
  openHealthSettings,
  VITAL_LABEL,
  type HealthStatus,
  type VitalReading,
} from "@/lib/native-health";
import {
  connectHealth,
  readFromPhone,
  syncNow,
  useHealthLink,
  type PhoneOwner,
} from "@/lib/health-link";
import { saveChoice, usePhoneChoice } from "@/lib/phone-choice";
import { usePeople } from "@/lib/person-data";
import { titularQuery } from "@/lib/profile";
import { sharedAccount } from "@/lib/shared-account";

const nomeApp = (p: HealthStatus["platform"]) => (p === "ios" ? "Apple Saúde" : "Health Connect");

/** Perfil → Saúde do celular: de quem é este celular, conecta e busca medições da Apple Saúde / Health Connect. */
export function HealthSync() {
  const [st, setSt] = useState<HealthStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [readings, setReadings] = useState<VitalReading[]>([]);
  const link = useHealthLink();
  const tit = useQuery(titularQuery());
  const titular = tit.data;
  const { q: people, list } = usePeople();
  const choice = usePhoneChoice();
  const [ask, setAsk] = useState<Omit<PhoneOwner, "since"> | null>(null);

  useEffect(() => {
    void healthStatus().then(setSt);
  }, []);

  if (tit.isError || people.isError || choice.isError)
    return (
      <ErrorBox>Não consegui carregar as pessoas. Confira a internet e abra de novo.</ErrorBox>
    );
  if (!st || !titular?.id || people.isLoading || choice.isLoading) return <Loading />;

  // Pessoas do cadastro aberto; a ligação guarda a conta, para não confundir com outro cadastro.
  const options: Omit<PhoneOwner, "since">[] = [
    { account: titular.id, person: null, name: titular.full_name || "Eu" },
    ...list.map((p) => ({ account: titular.id, person: p.id as string | null, name: p.name })),
  ];
  const keyOf = (o: Pick<PhoneOwner, "account" | "person">) => `${o.account}:${o.person ?? ""}`;
  // Ligação de outra conta que entrou neste celular não vale. Sem escolha antiga = titular.
  const linked = link.on && (sharedAccount()?.me ?? titular.id) === link.owner;
  const linkedTo = linked
    ? (link.target ?? { account: link.owner, person: null, name: "você" })
    : null;
  const current = linkedTo ?? choice.data ?? null;
  const chosen = current ? keyOf(current) : options.length === 1 ? keyOf(options[0]!) : null;
  const target = options.find((o) => keyOf(o) === chosen);
  const currentName = target?.name ?? current?.name ?? "";
  const web = st.platform === "web";

  const choose = async (o: Omit<PhoneOwner, "since">) => {
    setBusy(true);
    setMsg(null);
    try {
      await saveChoice(o, !!current);
      await choice.refetch();
      setReadings([]);
      setAsk(null);
      setMsg({ ok: true, text: `Pronto! Este celular é de ${o.name}.` });
    } catch {
      setMsg({ ok: false, text: "Não consegui salvar. Confira a internet e tente de novo." });
    } finally {
      setBusy(false);
    }
  };

  const conectar = async () => {
    if (!target && !linkedTo) return setMsg({ ok: false, text: "Escolha de quem é este celular." });
    setBusy(true);
    setMsg(null);
    try {
      const r = {
        ok: await connectHealth(undefined, undefined, linkedTo ? undefined : target),
      };
      if (r.ok) void syncNow();
      setMsg(
        r.ok
          ? { ok: true, text: `Pronto! As medições deste celular vão para ${currentName}.` }
          : {
              ok: false,
              text: `Nenhuma permissão foi dada. Toque de novo e marque "Permitir tudo".`,
            },
      );
    } catch {
      setMsg({ ok: false, text: "Não deu certo. Peça ajuda a um familiar." });
    } finally {
      setBusy(false);
    }
  };

  const buscar = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await syncNow();
      const r = await readFromPhone(30);
      setReadings(r.slice(0, 10));
      setMsg({
        ok: true,
        text: r.length
          ? `${r.length} medições encontradas nos últimos 30 dias.`
          : "Nenhuma medição nos últimos 30 dias.",
      });
    } catch {
      setMsg({ ok: false, text: "Não consegui ler. Toque em Conectar primeiro." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-3">
      <fieldset className="space-y-2">
        <legend className="text-lg font-bold">De quem é este celular?</legend>
        <div className="grid grid-cols-2 gap-2 letrao:grid-cols-1">
          {options.map((o) => {
            const on = keyOf(o) === chosen;
            return (
              <button
                key={keyOf(o)}
                type="button"
                aria-pressed={on}
                disabled={busy}
                className={`press flex min-h-14 items-center justify-center gap-1 break-words rounded-xl border-2 px-2 text-lg font-bold leading-tight ${on ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`}
                onClick={() => {
                  setMsg(null);
                  if (current) setAsk(on ? null : o);
                  else void choose(o);
                }}
              >
                {on ? <Check className="size-5 shrink-0" aria-hidden /> : null}
                {o.name}
              </button>
            );
          })}
        </div>
        {current && !target ? (
          <p className="text-lg">
            Hoje é de <b>{current.name}</b>, que não está neste cadastro.
          </p>
        ) : null}
      </fieldset>
      {ask ? (
        <div role="alert" className="space-y-3 rounded-2xl border-2 border-primary p-3">
          <p className="text-lg">
            <b>Passar este celular para {ask.name}?</b> As medições de hoje em diante vão para{" "}
            {ask.name}. As antigas ficam com {currentName}.
          </p>
          <BigButton loading={busy} onClick={() => void choose(ask)}>
            <Check aria-hidden /> Sim, passar
          </BigButton>
          <BigButton variant="outline" onClick={() => setAsk(null)}>
            <X aria-hidden /> Não
          </BigButton>
        </div>
      ) : null}
      {msg ? msg.ok ? <Success>{msg.text}</Success> : <ErrorBox>{msg.text}</ErrorBox> : null}
      {web ? (
        <p className="text-lg">
          Só essa pessoa vai trocar medições com o Samsung Health. Para ligar, abra o{" "}
          <b>app Android do Cuidar+</b> (arquivo APK) com este mesmo e-mail e toque em Conectar,
          nesta mesma parte. No navegador e no iPhone ainda não dá.
        </p>
      ) : !st.available ? (
        <ErrorBox>
          {st.platform === "android"
            ? "O Health Connect não está instalado. Instale pela Play Store e volte aqui."
            : "A Apple Saúde não está disponível neste aparelho."}
        </ErrorBox>
      ) : (
        <>
          <p className="text-lg">
            Pressão, glicemia, batimentos, saturação, temperatura e peso vão e voltam entre os dois
            apps.
          </p>
          <BigButton
            variant={linkedTo ? "outline" : "primary"}
            loading={busy}
            onClick={() => void conectar()}
          >
            <Link2 aria-hidden />{" "}
            {linkedTo ? "Conectar de novo" : `Conectar ao ${nomeApp(st.platform)}`}
          </BigButton>
          {linkedTo ? (
            <BigButton variant="outline" loading={busy} onClick={() => void buscar()}>
              <RefreshCw aria-hidden /> Buscar medições agora
            </BigButton>
          ) : null}
          {st.platform === "android" ? (
            <BigButton variant="outline" onClick={() => void openHealthSettings()}>
              <Settings2 aria-hidden /> Abrir Health Connect
            </BigButton>
          ) : null}
          {readings.length ? (
            <ul className="space-y-2 text-lg">
              {readings.map((r, i) => (
                <li key={r.id_externo ?? i} className="rounded-xl bg-card p-3">
                  <b>{VITAL_LABEL[r.tipo]}:</b> {r.valor}
                  {r.valor2 != null ? `/${r.valor2}` : ""} {r.unidade}
                  <span className="block text-base text-muted-foreground">
                    {new Date(r.medido_em).toLocaleString("pt-BR", {
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
    </section>
  );
}
