import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { LogOut, Trash2, Contrast, Siren, Settings as Gear } from "lucide-react";
import { BigButton, ErrorBox, Field, Loading, Screen, Success } from "@/components/big-ui";
import { profileQuery, saveProfile } from "@/lib/profile";
import { HealthSync } from "@/components/health-sync";
import { logEvent } from "@/lib/logger";
import { checkForUpdate } from "@/lib/pwa";
import { RefreshCw } from "lucide-react";
import { deleteMyAccount } from "@/lib/account.functions";
import { supabase } from "@/integrations/supabase/client";
import { APP_VERSION } from "@/lib/version";

export const Route = createFileRoute("/_authenticated/configuracoes")({
  head: () => ({ meta: [{ title: "Configurações — Cuidar+" }] }),
  component: Settings,
});

function Settings() {
  const { data: p, isLoading } = useQuery(profileQuery);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const del = useServerFn(deleteMyAccount);
  const [msg, setMsg] = useState<"ok" | "err" | "uptodate" | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [phoneErr, setPhoneErr] = useState<string | undefined>();
  if (isLoading || !p) return <Loading />;

  const update = async (patch: Record<string, string | boolean>) => {
    try {
      await saveProfile(patch);
      await qc.invalidateQueries({ queryKey: ["profile"] });
      setMsg("ok");
    } catch {
      setMsg("err");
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
    if (!r.ok) return setMsg("err");
    await supabase.auth.signOut();
    qc.clear();
    void navigate({ to: "/" });
  };

  return (
    <Screen title="Ajustes" back mod="neutro" icon={Gear}>
      <div className="space-y-8">
        {msg === "ok" ? (
          <Success>Pronto, salvo!</Success>
        ) : msg === "uptodate" ? (
          <Success>Você já está com a versão mais nova ({APP_VERSION}).</Success>
        ) : msg === "err" ? (
          <ErrorBox>Não deu certo. Tente de novo.</ErrorBox>
        ) : null}
        <section className="space-y-3">
          <h2 className="text-2xl font-bold">Tamanho da letra</h2>
          <div className="grid grid-cols-3 gap-3">
            {(["A", "A+", "A++"] as const).map((s, i) => (
              <button
                key={s}
                aria-pressed={p.font_scale === s}
                onClick={() => void update({ font_scale: s })}
                className={`min-h-16 rounded-2xl border-2 font-bold ${["text-xl", "text-2xl", "text-3xl"][i]} ${p.font_scale === s ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card"}`}
              >
                {s}
              </button>
            ))}
          </div>
        </section>
        <section className="space-y-3">
          <h2 className="text-2xl font-bold">Cores</h2>
          <BigButton
            variant={p.high_contrast ? "primary" : "outline"}
            aria-pressed={p.high_contrast}
            onClick={() => void update({ high_contrast: !p.high_contrast })}
          >
            <Contrast aria-hidden /> Alto contraste: {p.high_contrast ? "ligado" : "desligado"}
          </BigButton>
        </section>
        <section className="space-y-3">
          <h2 className="text-2xl font-bold">Atualização</h2>
          <p className="text-lg">
            O Cuidar+ se atualiza sozinho sempre que você abre. Se quiser, procure agora.
          </p>
          <BigButton
            variant="outline"
            onClick={() => void checkForUpdate().then((found) => setMsg(found ? "ok" : "uptodate"))}
          >
            <RefreshCw aria-hidden /> Procurar atualização agora
          </BigButton>
        </section>
        <HealthSync />
        <section className="mod-sos space-y-3 rounded-2xl border-2 mod-edge p-4">
          <h2 className="flex items-center gap-2 text-2xl font-bold">
            <Siren className="mod-text size-8" aria-hidden /> Contato do botão SOS
          </h2>
          <p className="text-lg">
            Para um familiar preencher. É para esta pessoa que o SOS liga e manda WhatsApp.
          </p>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const name = String(f.get("ename") ?? "").trim();
              const phone = String(f.get("ephone") ?? "").replace(/\D/g, "");
              if (phone && (phone.length < 10 || phone.length > 11)) {
                setPhoneErr("Celular com DDD, por exemplo 15 99876-5432.");
                return;
              }
              setPhoneErr(undefined);
              void update({ emergency_name: name, emergency_phone: phone });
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
              error={phoneErr}
            />
            <BigButton type="submit">Salvar contato</BigButton>
          </form>
        </section>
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
        <section className="space-y-3">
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
        </section>
        <p className="text-center text-base text-muted-foreground">Versão do app: {APP_VERSION}</p>
      </div>
    </Screen>
  );
}
