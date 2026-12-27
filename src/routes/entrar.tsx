import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Logo } from "@/components/logo";
import { useEffect, useState } from "react";
import { LogIn, UserPlus, KeyRound, ArrowLeft, Mail } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { BigButton, ErrorBox, Field, Success } from "@/components/big-ui";
import { logEvent, reportBackendError } from "@/lib/logger";
import { canEnterApp } from "@/lib/auth-session";
import { pendingInvite } from "@/lib/shared-account";
import { InstallButton } from "@/components/install-button";
import { isNativeApp } from "@/lib/native-health";
import { isStandalone } from "@/lib/pwa";
import { siteUrl } from "@/lib/site";

export const Route = createFileRoute("/entrar")({
  head: () => ({
    meta: [
      { title: "Entrar — Cuidar+" },
      { name: "description", content: "Entre ou crie sua conta no Cuidar+." },
      { property: "og:title", content: "Entrar — Cuidar+" },
      { property: "og:description", content: "Entre ou crie sua conta no Cuidar+." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

type Mode = "login" | "signup" | "forgot";
const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());

function friendly(msg: string): string {
  if (/banned/i.test(msg)) return "Esta conta está bloqueada. Fale com o responsável pelo Cuidar+.";
  if (/invalid login/i.test(msg)) return "E-mail ou senha incorretos. Confira e tente de novo.";
  if (/not confirmed/i.test(msg))
    return "Falta confirmar seu e-mail. Abra a mensagem que enviamos e toque no link.";
  if (/already registered|already exists/i.test(msg))
    return "Este e-mail já tem conta. Toque em “Já tenho conta” para entrar.";
  if (/weak|pwned|leaked/i.test(msg)) return "Essa senha é fácil de adivinhar. Escolha outra.";
  if (/not authorized|sending recovery/i.test(msg))
    return "Não consegui mandar o e-mail. Peça ao responsável pelo Cuidar+ um link de nova senha pelo WhatsApp.";
  if (/rate|too many/i.test(msg))
    return "Muitas tentativas. Espere alguns minutos e tente de novo.";
  return "Não foi possível agora. Verifique a internet e tente de novo.";
}

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [loading, setLoading] = useState(false);

  // Já entrou antes neste celular: vai direto para o app (só sai quem tocar em "Sair").
  useEffect(() => {
    void canEnterApp().then((ok) => {
      if (ok) void navigate({ to: "/app", replace: true });
    });
  }, [navigate]);

  function switchTo(m: Mode) {
    setMode(m);
    setErrors({});
    setError("");
    setDone("");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: { email?: string; password?: string } = {};
    if (!emailOk(email)) errs.email = "Digite um e-mail válido, como maria@email.com";
    if (mode !== "forgot" && password.length < 8)
      errs.password = "A senha precisa ter pelo menos 8 letras ou números.";
    setErrors(errs);
    setError("");
    if (Object.keys(errs).length) return;
    setLoading(true);
    try {
      if (mode === "login") {
        const { error: err } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (err) {
          if (!/invalid login|not confirmed|banned/i.test(err.message))
            reportBackendError("entrar", err);
          setError(friendly(err.message));
          return;
        }
        void logEvent("info", "Ação: entrou no app");
        await navigate({ to: "/app" });
      } else if (mode === "signup") {
        const { data, error: err } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: siteUrl("/app") },
        });
        if (err) {
          reportBackendError("cadastro", err);
          setError(friendly(err.message));
          return;
        }
        if (data.session) {
          void logEvent("info", "Ação: criou a conta");
          await navigate({ to: "/app" });
          return;
        }
        setDone(
          "Conta criada! Enviamos um e-mail para você. Abra a mensagem e toque no link para confirmar.",
        );
      } else {
        const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: siteUrl("/reset-password"),
        });
        if (err) {
          reportBackendError("recuperar senha", err);
          setError(friendly(err.message));
          return;
        }
        setDone("Enviamos um e-mail com um link para criar uma nova senha.");
      }
    } finally {
      setLoading(false);
    }
  }

  const title =
    mode === "login"
      ? "Entrar no Cuidar+"
      : mode === "signup"
        ? "Criar minha conta"
        : "Esqueci minha senha";

  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <Logo size={52} className="mb-6" />
      <h1 className="mb-6 text-3xl font-bold">{title}</h1>
      {pendingInvite() && !done ? (
        <p className="mb-5 rounded-2xl border-2 border-primary bg-card p-3 text-lg font-bold">
          Você recebeu um convite para cuidar junto. Entre com o seu e-mail ou crie a sua conta.
        </p>
      ) : null}
      {done ? (
        <div className="space-y-6">
          <Success>{done}</Success>
          <BigButton variant="outline" onClick={() => switchTo("login")}>
            <ArrowLeft aria-hidden /> Voltar para entrar
          </BigButton>
        </div>
      ) : (
        <form onSubmit={(e) => void submit(e)} className="space-y-5" noValidate>
          <Field
            id="email"
            label="Seu e-mail"
            type="email"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={errors.email}
          />
          {mode !== "forgot" ? (
            <Field
              id="password"
              label="Sua senha"
              type="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              hint={mode === "signup" ? "Pelo menos 8 letras ou números." : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={errors.password}
            />
          ) : null}
          {error ? <ErrorBox>{error}</ErrorBox> : null}
          <BigButton type="submit" loading={loading}>
            {mode === "login" ? (
              <LogIn aria-hidden />
            ) : mode === "signup" ? (
              <UserPlus aria-hidden />
            ) : (
              <Mail aria-hidden />
            )}
            {mode === "login"
              ? "Entrar"
              : mode === "signup"
                ? "Criar conta"
                : "Enviar link por e-mail"}
          </BigButton>
          <div className="space-y-3 border-t-2 pt-5">
            {mode !== "signup" ? (
              <BigButton type="button" variant="outline" onClick={() => switchTo("signup")}>
                <UserPlus aria-hidden /> Ainda não tenho conta
              </BigButton>
            ) : null}
            {mode !== "login" ? (
              <BigButton type="button" variant="outline" onClick={() => switchTo("login")}>
                <LogIn aria-hidden /> Já tenho conta
              </BigButton>
            ) : null}
            {mode === "login" ? (
              <BigButton type="button" variant="outline" onClick={() => switchTo("forgot")}>
                <KeyRound aria-hidden /> Esqueci minha senha
              </BigButton>
            ) : null}
          </div>
        </form>
      )}
      {!isStandalone() && !isNativeApp() ? (
        <div className="mt-6 border-t-2 pt-5">
          <InstallButton />
        </div>
      ) : null}
    </main>
  );
}
