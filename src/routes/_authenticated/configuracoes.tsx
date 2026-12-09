import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { LogOut, Trash2, Contrast } from "lucide-react";
import { BigButton, ErrorBox, Loading, Screen, Success } from "@/components/big-ui";
import { profileQuery, saveProfile } from "@/lib/profile";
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
  const [msg, setMsg] = useState<"ok" | "err" | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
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
    <Screen title="Configurações" back>
      <div className="space-y-8">
        {msg === "ok" ? (
          <Success>Pronto, salvo!</Success>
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
            <Contrast aria-hidden /> Alto contraste: {p.high_contrast ? "LIGADO" : "DESLIGADO"}
          </BigButton>
        </section>
        <BigButton variant="outline" onClick={() => void signOut()}>
          <LogOut aria-hidden /> Sair
        </BigButton>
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
