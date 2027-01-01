import type { ReactNode, ButtonHTMLAttributes } from "react";
import { Link } from "@tanstack/react-router";
import { CheckCircle2, AlertTriangle, Home, Loader2, type LucideIcon } from "lucide-react";
import { VoiceFirst } from "@/components/voice-first";
import type { ModKey } from "@/lib/modules";
import { cn } from "@/lib/utils";
import { PersonBadge } from "@/components/person-badge";
import { ShareButton } from "@/components/share-button";
import { NavLevel2, useActiveNav } from "@/components/app-nav";

type Variant = "primary" | "secondary" | "outline" | "danger" | "whatsapp";
const variants: Record<Variant, string> = {
  primary: "bg-primary text-primary-foreground hover:bg-primary/90",
  secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/90",
  outline: "border-2 border-primary bg-card text-primary hover:bg-muted",
  danger: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
  // Verde do WhatsApp, um pouco mais escuro para a letra branca ficar legível.
  whatsapp: "bg-[#1a8d3e] text-white hover:bg-[#167a35]",
};
export const bigBtn = (v: Variant = "primary") =>
  cn(
    "press inline-flex min-h-14 w-full items-center justify-center gap-3 rounded-2xl px-5 py-3 text-lg font-bold transition-colors disabled:opacity-60 [&_svg]:size-7 [&_svg]:shrink-0",
    variants[v],
  );

export function BigButton({
  variant = "primary",
  loading,
  children,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean }) {
  return (
    <button
      {...rest}
      onClick={(e) => {
        // Vibração curtinha confirma o toque (Android; no iPhone é ignorada).
        if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(15);
        rest.onClick?.(e);
      }}
      disabled={loading || rest.disabled}
      className={cn(bigBtn(variant), className)}
    >
      {loading ? <Loader2 className="animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
}

export function Screen({
  title,
  children,
  back,
  mod,
  icon: Icon,
  voice,
  tabs,
}: {
  title: string;
  children: ReactNode;
  back?: boolean;
  /** Cor da parte do app (ver src/lib/modules.ts). */
  mod?: ModKey;
  icon?: LucideIcon;
  /**
   * Botão "Pedir por voz" como PRIMEIRO item da tela (Premissa nº 2).
   * Padrão: ligado em todas as partes do app, menos no SOS (que tem a voz de emergência)
   * e em telas sem cor de parte (boas-vindas). Use voice={false} quando o assistente
   * guiado já estiver aberto na tela.
   */
  voice?: boolean;
  /**
   * Abas próprias de telas fora da navegação (ex.: Perfil). Nas partes do app quem manda é a
   * navegação em 2 níveis (src/lib/nav.ts) e esta prop é ignorada, para não haver 2 barras.
   */
  tabs?: ReactNode;
}) {
  const showVoice = voice ?? (!!mod && mod !== "sos");
  const nav = useActiveNav();
  return (
    <div className={cn("mx-auto w-full max-w-xl", mod ? `mod-${mod}` : "")}>
      <header className={cn("px-4 py-2", mod ? "mod-tint border-b-4 mod-edge" : "")}>
        <div className="flex items-center gap-3">
          {/* Casinha no lugar do ícone: volta ao início (uma linha só no topo, mais simples). */}
          {back ? (
            <Link
              to="/app"
              aria-label="Voltar para o início"
              className="press flex size-14 shrink-0 flex-col items-center justify-center rounded-2xl border-2 bg-card text-sm font-bold leading-tight"
            >
              <Home className="size-6" aria-hidden />
              Início
            </Link>
          ) : Icon ? (
            <span
              className="mod-solid mod-icon flex size-16 shrink-0 items-center justify-center rounded-3xl"
              aria-hidden
            >
              <Icon className="size-9" />
            </span>
          ) : null}
          <h1 className="min-w-0 flex-1 break-words text-[min(1.5rem,6.2vw)] font-bold leading-tight">
            {title}
          </h1>
          {nav && nav.l1 !== "relatorios" ? <ShareButton type={nav.l1} /> : null}
        </div>
        <PersonBadge />
      </header>
      {/* Nível 2: 3 abas logo abaixo do título (ou as abas próprias de telas como o Perfil). */}
      {nav ? <NavLevel2 /> : tabs ? <div className="px-4 pt-3">{tabs}</div> : null}
      <div className="px-4 py-3">
        {showVoice ? <VoiceFirst /> : null}
        {children}
      </div>
    </div>
  );
}

export function Success({ children }: { children: ReactNode }) {
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-2xl border-2 border-success bg-success-soft p-5 text-xl font-bold text-foreground"
    >
      <CheckCircle2 className="size-9 shrink-0 text-success" aria-hidden />
      <div>{children}</div>
    </div>
  );
}

export function ErrorBox({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-2xl border-2 border-destructive bg-card p-4 text-lg font-semibold"
    >
      <AlertTriangle className="size-8 shrink-0 text-destructive" aria-hidden />
      <div>{children}</div>
    </div>
  );
}

export function Field({
  id,
  label,
  error,
  hint,
  ...rest
}: React.InputHTMLAttributes<HTMLInputElement> & {
  id: string;
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
}) {
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-lg font-bold">
        {label}
      </label>
      {hint ? (
        <p id={`${id}-hint`} className="text-base text-muted-foreground">
          {hint}
        </p>
      ) : null}
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined}
        className="min-h-14 w-full rounded-xl border-2 border-input bg-card px-4 text-lg"
        {...rest}
      />
      {error ? (
        <p id={`${id}-err`} className="font-semibold text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function Loading({ label = "Carregando..." }: { label?: string }) {
  return (
    <div
      role="status"
      className="flex min-h-[50vh] items-center justify-center gap-3 text-xl font-bold"
    >
      <Loader2 className="size-8 animate-spin text-primary" aria-hidden /> {label}
    </div>
  );
}
