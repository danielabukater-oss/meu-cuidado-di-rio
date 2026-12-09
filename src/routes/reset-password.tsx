import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { KeyRound, Home } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { BigButton, ErrorBox, Field, Success } from "@/components/big-ui";
import { reportBackendError } from "@/lib/logger";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Nova senha — Cuidar+" },
      { name: "description", content: "Crie uma nova senha para o Cuidar+." },
      { property: "og:title", content: "Nova senha — Cuidar+" },
      { property: "og:description", content: "Crie uma nova senha para o Cuidar+." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPassword,
});

function ResetPassword() {
  const navigate = useNavigate();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState<{ pw?: string; pw2?: string }>({});
  const [error, setError] = useState("");
  const [ok, setOk] = useState(false);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const v: { pw?: string; pw2?: string } = {};
    if (pw.length < 8) v.pw = "A senha precisa ter pelo menos 8 letras ou números.";
    if (pw !== pw2) v.pw2 = "As duas senhas não são iguais.";
    setErr(v);
    if (Object.keys(v).length) return;
    setLoading(true);
    const { error: e2 } = await supabase.auth.updateUser({ password: pw });
    setLoading(false);
    if (e2) {
      reportBackendError("nova senha", e2);
      setError(
        "Não foi possível trocar a senha. O link pode ter vencido: peça um novo em “Esqueci minha senha”.",
      );
      return;
    }
    setOk(true);
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <h1 className="mb-6 text-3xl font-bold">Criar nova senha</h1>
      {ok ? (
        <div className="space-y-6">
          <Success>Senha trocada com sucesso!</Success>
          <BigButton onClick={() => void navigate({ to: "/app" })}>
            <Home aria-hidden /> Ir para o início
          </BigButton>
        </div>
      ) : (
        <form onSubmit={(e) => void submit(e)} className="space-y-5" noValidate>
          <Field
            id="pw"
            label="Nova senha"
            type="password"
            autoComplete="new-password"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            error={err.pw}
          />
          <Field
            id="pw2"
            label="Repita a nova senha"
            type="password"
            autoComplete="new-password"
            value={pw2}
            onChange={(e) => setPw2(e.target.value)}
            error={err.pw2}
          />
          {error ? <ErrorBox>{error}</ErrorBox> : null}
          <BigButton type="submit" loading={loading}>
            <KeyRound aria-hidden /> Salvar nova senha
          </BigButton>
        </form>
      )}
    </main>
  );
}
