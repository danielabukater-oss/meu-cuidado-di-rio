import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { ShieldCheck } from "lucide-react";
import { BigButton, ErrorBox, Field, Loading, Screen } from "@/components/big-ui";
import { profileQuery, saveProfile } from "@/lib/profile";

export const Route = createFileRoute("/_authenticated/boas-vindas")({
  head: () => ({ meta: [{ title: "Boas-vindas — Cuidar+" }] }),
  component: Welcome,
});

function Welcome() {
  const { data: p, isLoading } = useQuery(profileQuery);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [step, setStep] = useState<1 | 2>(1);
  const [err, setErr] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [fail, setFail] = useState(false);
  if (isLoading) return <Loading />;

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const name = String(f.get("name") ?? "").trim();
    const birth = String(f.get("birth") ?? "");
    const ename = String(f.get("ename") ?? "").trim();
    const ephone = String(f.get("ephone") ?? "").replace(/\D/g, "");
    const er: Record<string, string> = {};
    if (name.length < 2) er["name"] = "Escreva o nome.";
    if (ephone && (ephone.length < 10 || ephone.length > 11))
      er["ephone"] = "Celular com DDD, por exemplo 11 98765-4321.";
    setErr(er);
    if (Object.keys(er).length) return;
    setSaving(true);
    setFail(false);
    try {
      await saveProfile({
        full_name: name,
        birth_date: birth || null,
        emergency_name: ename || null,
        emergency_phone: ephone || null,
        consent_at: new Date().toISOString(),
      });
      await qc.invalidateQueries({ queryKey: ["profile"] });
      void navigate({ to: "/app" });
    } catch {
      setFail(true);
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
      <p className="mb-4 text-lg">Um familiar pode preencher para você.</p>
      <form onSubmit={(e) => void submit(e)} className="space-y-5" noValidate>
        <Field
          id="name"
          name="name"
          label="Nome da pessoa idosa"
          defaultValue={p?.full_name ?? ""}
          autoComplete="name"
          error={err["name"]}
        />
        <Field
          id="birth"
          name="birth"
          type="date"
          label="Data de nascimento (opcional)"
          defaultValue={p?.birth_date ?? ""}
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
        {fail ? <ErrorBox>Não conseguimos salvar. Tente de novo.</ErrorBox> : null}
        <BigButton type="submit" loading={saving}>
          Salvar e começar
        </BigButton>
      </form>
    </Screen>
  );
}
