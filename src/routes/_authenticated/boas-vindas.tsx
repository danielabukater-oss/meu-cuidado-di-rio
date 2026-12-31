import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { ShieldCheck } from "lucide-react";
import { BigButton, ErrorBox, Field, Loading, Screen } from "@/components/big-ui";
import { EasyDate } from "@/components/easy-date";
import { cleanPhone, NoSession, profileQuery, saveProfile } from "@/lib/profile";
import { logEvent } from "@/lib/logger";
import { turnOff } from "@/lib/push-client";
import { supabase } from "@/integrations/supabase/client";
import { ModsPicker } from "@/components/visible-mods";
import { ALL_MODS, type ModId } from "@/lib/visible-mods";
import { useSaveVisibleMods } from "@/lib/visible-mods-data";

export const Route = createFileRoute("/_authenticated/boas-vindas")({
  head: () => ({ meta: [{ title: "Boas-vindas — Cuidar+" }] }),
  component: Welcome,
});

function Welcome() {
  const { data: p, isLoading } = useQuery(profileQuery);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [step, setStep] = useState<1 | 2>(1);
  const [birthDay, setBirthDay] = useState<string | null>(null);
  const [err, setErr] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [fail, setFail] = useState<null | "erro" | "sessao">(null);
  const [mods, setMods] = useState<ModId[]>([...ALL_MODS]);
  const saveMods = useSaveVisibleMods();
  if (isLoading) return <Loading />;

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const name = String(f.get("name") ?? "").trim();
    const birth = String(f.get("birth") ?? "");
    const ename = String(f.get("ename") ?? "").trim();
    const ephone = cleanPhone(String(f.get("ephone") ?? ""));
    const er: Record<string, string> = {};
    if (name.length < 2) er["name"] = "Escreva o nome.";
    if (ephone && (ephone.length < 10 || ephone.length > 11))
      er["ephone"] = "Celular com DDD, por exemplo 11 98765-4321.";
    setErr(er);
    if (Object.keys(er).length) return;
    setSaving(true);
    setFail(null);
    try {
      await saveProfile({
        full_name: name,
        birth_date: birth || null,
        emergency_name: ename || null,
        emergency_phone: ephone || null,
        consent_at: new Date().toISOString(),
      });
      // Partes que aparecem para a titular (se escolheu todas, não precisa guardar nada).
      if (mods.length < ALL_MODS.length) await saveMods(null, mods).catch(() => undefined);
      void logEvent("info", "Ação: cadastro inicial concluído");
      await qc.invalidateQueries({ queryKey: ["profile"] });
      void navigate({ to: "/app" });
    } catch (e) {
      setFail(e instanceof NoSession ? "sessao" : "erro");
    } finally {
      setSaving(false);
    }
  };

  if (step === 1)
    return (
      <Screen title="Seus dados ficam protegidos">
        <div className="space-y-4 text-xl">
          <ShieldCheck className="size-16 text-secondary" aria-hidden />
          <p>O Cuidar+ guarda informações de saúde para ajudar você e sua família.</p>
          <ul className="list-disc space-y-2 pl-6">
            <li>Só você e quem você autorizar podem ver.</li>
            <li>Não vendemos nem mostramos seus dados a ninguém.</li>
            <li>Você pode baixar ou apagar tudo quando quiser.</li>
            <li>O app não substitui o médico. Em perigo de vida, ligue 192.</li>
          </ul>
          <BigButton onClick={() => setStep(2)}>Eu concordo</BigButton>
        </div>
      </Screen>
    );

  return (
    <Screen title="Quem vai usar o Cuidar+?">
      <p className="mb-4 text-lg">Um familiar pode preencher para você. Só o nome é obrigatório.</p>
      <form onSubmit={(e) => void submit(e)} className="space-y-5" noValidate>
        <Field
          id="name"
          name="name"
          label="Nome de quem vai usar"
          defaultValue={p?.full_name ?? ""}
          autoComplete="name"
          error={err["name"]}
        />
        <EasyDate
          id="birth"
          name="birth"
          label="Data de nascimento (opcional)"
          side="past"
          value={birthDay ?? p?.birth_date ?? ""}
          onChange={setBirthDay}
        />
        <Field
          id="ename"
          name="ename"
          label="Contato de emergência — nome (opcional)"
          defaultValue={p?.emergency_name ?? ""}
        />
        <Field
          id="ephone"
          name="ephone"
          type="tel"
          inputMode="numeric"
          label="Contato de emergência — celular (opcional)"
          defaultValue={p?.emergency_phone ?? ""}
          error={err["ephone"]}
        />
        <fieldset className="space-y-2">
          <legend className="text-lg font-bold">O que vai aparecer no app?</legend>
          <p className="text-base text-muted-foreground">
            Toque para tirar o que não vai usar. Dá para mudar depois no Perfil.
          </p>
          <ModsPicker value={mods} onChange={setMods} />
        </fieldset>
        {Object.keys(err).length ? (
          <ErrorBox>Falta arrumar: {Object.values(err).join(" ")}</ErrorBox>
        ) : null}
        {fail === "sessao" ? (
          <ErrorBox>
            Sua entrada no app expirou. Toque em “Entrar de novo” e use o seu e-mail e senha.
            <BigButton
              type="button"
              variant="outline"
              className="mt-3"
              onClick={() =>
                void turnOff()
                  .then(() => supabase.auth.signOut())
                  .then(() => navigate({ to: "/entrar" }))
              }
            >
              Entrar de novo
            </BigButton>
          </ErrorBox>
        ) : fail ? (
          <ErrorBox>
            Não conseguimos salvar. Verifique a internet e toque de novo em “Salvar e começar”.
          </ErrorBox>
        ) : null}
        <BigButton type="submit" loading={saving}>
          Salvar e começar
        </BigButton>
      </form>
    </Screen>
  );
}
