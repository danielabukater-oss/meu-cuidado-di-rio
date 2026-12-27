import { useEffect, useState } from "react";
import { Check, RefreshCw, Link2, Settings2, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { BigButton, ErrorBox, Success } from "@/components/big-ui";
import {
  healthStatus,
  openHealthSettings,
  VITAL_LABEL,
  type HealthStatus,
  type VitalReading,
} from "@/lib/native-health";
import {
  changePhoneOwner,
  connectHealth,
  readFromPhone,
  syncNow,
  useHealthLink,
  type PhoneOwner,
} from "@/lib/health-link";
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
  const { data: titular } = useQuery(titularQuery());
  const { q: people, list } = usePeople();
  const [pick, setPick] = useState<string | null>(null);
  const [ask, setAsk] = useState<Omit<PhoneOwner, "since"> | null>(null);

  useEffect(() => {
    void healthStatus().then(setSt);
  }, []);

  if (!st) return null;

  if (st.platform === "web")
    return (
      <div className="space-y-3 text-lg">
        <p>
          Aqui você escolhe <b>de quem é o celular</b>: só essa pessoa recebe as medições do Samsung
          Health.
        </p>
        <p>
          O navegador não tem acesso à saúde do celular. Abra esta mesma parte no{" "}
          <b>app Android do Cuidar+</b> (o arquivo APK). No iPhone ainda não funciona.
        </p>
      </div>
    );
  if (!titular?.id || people.isLoading) return null;

  // Pessoas do cadastro aberto; a ligação guarda a conta, para não confundir com outro cadastro.
  const options: Omit<PhoneOwner, "since">[] = [
    { account: titular.id, person: null, name: titular.full_name || "Eu" },
    ...list.map((p) => ({ account: titular.id, person: p.id as string | null, name: p.name })),
  ];
  const keyOf = (o: Pick<PhoneOwner, "account" | "person">) => `${o.account}:${o.person ?? ""}`;
  // Ligação de outra conta que entrou neste celular não vale. Sem escolha antiga = titular.
  const linked = link.on && (sharedAccount()?.me ?? titular.id) === link.owner;
  const current = linked
    ? (link.target ?? { account: link.owner, person: null, name: "você" })
    : null;
  const chosen = current
    ? keyOf(current)
    : (pick ?? (options.length === 1 ? keyOf(options[0]!) : null));
  const target = options.find((o) => keyOf(o) === chosen);
  const currentName = target?.name ?? current?.name ?? "";

  const conectar = async () => {
    if (!current && !target) return setMsg({ ok: false, text: "Escolha de quem é este celular." });
    setBusy(true);
    setMsg(null);
    try {
      const r = {
        ok: await connectHealth(undefined, undefined, current ? undefined : target),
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
      {!st.available ? (
        <ErrorBox>
          {st.platform === "android"
            ? "O Health Connect não está instalado. Instale pela Play Store e volte aqui."
            : "A Apple Saúde não está disponível neste aparelho."}
        </ErrorBox>
      ) : (
        <>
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
                      if (!current) setPick(keyOf(o));
                      else setAsk(on ? null : o);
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
                Hoje está ligado a <b>{current.name}</b>, que não está neste cadastro.
              </p>
            ) : null}
          </fieldset>
          {ask ? (
            <div role="alert" className="space-y-3 rounded-2xl border-2 border-primary p-3">
              <p className="text-lg">
                <b>Passar este celular para {ask.name}?</b> As medições de hoje em diante vão para{" "}
                {ask.name}. As antigas ficam com {currentName}.
              </p>
              <BigButton
                onClick={() => {
                  changePhoneOwner(ask);
                  setReadings([]);
                  setMsg({ ok: true, text: `Pronto! Agora este celular é de ${ask.name}.` });
                  setAsk(null);
                }}
              >
                <Check aria-hidden /> Sim, passar
              </BigButton>
              <BigButton variant="outline" onClick={() => setAsk(null)}>
                <X aria-hidden /> Não
              </BigButton>
            </div>
          ) : null}
          <p className="text-lg">
            Pressão, glicemia, batimentos, saturação, temperatura e peso vão e voltam entre os dois
            apps.
          </p>
          {msg ? msg.ok ? <Success>{msg.text}</Success> : <ErrorBox>{msg.text}</ErrorBox> : null}
          <BigButton
            variant={current ? "outline" : "primary"}
            loading={busy}
            onClick={() => void conectar()}
          >
            <Link2 aria-hidden />{" "}
            {current ? "Conectar de novo" : `Conectar ao ${nomeApp(st.platform)}`}
          </BigButton>
          {current ? (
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
