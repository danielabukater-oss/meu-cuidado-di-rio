import { useEffect, useState } from "react";
import { HeartPulse, RefreshCw, Link2, Settings2 } from "lucide-react";
import { BigButton, ErrorBox, Success } from "@/components/big-ui";
import {
  healthStatus,
  openHealthSettings,
  VITAL_LABEL,
  type HealthStatus,
  type VitalReading,
} from "@/lib/native-health";
import { connectHealth, readFromPhone, syncNow } from "@/lib/health-link";

const nomeApp = (p: HealthStatus["platform"]) => (p === "ios" ? "Apple Saúde" : "Health Connect");

/** Seção "Saúde do celular" em Ajustes: conecta e busca medições da Apple Saúde / Health Connect. */
export function HealthSync() {
  const [st, setSt] = useState<HealthStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [readings, setReadings] = useState<VitalReading[]>([]);

  useEffect(() => {
    void healthStatus().then(setSt);
  }, []);

  if (!st) return null;

  if (st.platform === "web") {
    return (
      <section className="mod-como space-y-3 rounded-2xl border-2 mod-edge p-4">
        <h2 className="flex items-center gap-2 text-2xl font-bold">
          <HeartPulse className="mod-text size-8" aria-hidden /> Saúde do celular
        </h2>
        <p className="text-lg">
          Para trocar medições com a Apple Saúde ou o Health Connect, use o app Cuidar+ baixado no
          celular. Aqui no navegador isso não é permitido pelo celular.
        </p>
      </section>
    );
  }

  const conectar = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = { ok: await connectHealth() };
      if (r.ok) void syncNow();
      setMsg(
        r.ok
          ? { ok: true, text: `Pronto! Cuidar+ conectado ao ${nomeApp(st.platform)}.` }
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
    <section className="mod-como space-y-3 rounded-2xl border-2 mod-edge p-4">
      <h2 className="flex items-center gap-2 text-2xl font-bold">
        <HeartPulse className="mod-text size-8" aria-hidden /> {nomeApp(st.platform)}
      </h2>
      {!st.available ? (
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
          {msg ? msg.ok ? <Success>{msg.text}</Success> : <ErrorBox>{msg.text}</ErrorBox> : null}
          <BigButton loading={busy} onClick={() => void conectar()}>
            <Link2 aria-hidden /> Conectar
          </BigButton>
          <BigButton variant="outline" loading={busy} onClick={() => void buscar()}>
            <RefreshCw aria-hidden /> Buscar medições agora
          </BigButton>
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
