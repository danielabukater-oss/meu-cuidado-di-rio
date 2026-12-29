import { CalendarPlus } from "lucide-react";
import { bigBtn } from "@/components/big-ui";
import { specGoogleLink } from "@/lib/appt-alert";
import { logEvent } from "@/lib/logger";
import { alarmIcsUrl, platformOf, type AlarmSpec } from "@/lib/phone-alarm";

/**
 * Botão que abre o calendário do aparelho com o compromisso preenchido. Nunca baixa arquivo:
 * iPhone abre o Calendário (link da função "cuidar"); os outros abrem o Google Agenda.
 */
export function CalendarButton({
  spec,
  when,
  variant = "primary",
}: {
  spec: AlarmSpec;
  /** "1 dia e 2 horas antes" */
  when: string;
  variant?: "primary" | "outline";
}) {
  const plat = platformOf(navigator.userAgent, navigator.maxTouchPoints ?? 0);
  const ios = plat === "ios";
  return (
    <div className="space-y-2">
      <a
        href={
          ios
            ? alarmIcsUrl(import.meta.env["VITE_SUPABASE_URL"] as string, spec)
            : specGoogleLink(spec, Intl.DateTimeFormat().resolvedOptions().timeZone)
        }
        {...(ios ? {} : { target: "_blank", rel: "noreferrer" })}
        onClick={() =>
          void logEvent("info", "Ação: aviso no calendário do celular", {
            extra: { plat, tipo: spec.uid.replace(/-.*/, "") },
          })
        }
        className={bigBtn(variant)}
      >
        <CalendarPlus aria-hidden /> Pôr no calendário
      </a>
      <p className="text-base">
        {ios
          ? `Abre o Calendário do iPhone. Toque em Adicionar. Avisa ${when}.`
          : "Abre o Google Agenda já preenchido. Confira o aviso (sininho) e toque em Salvar."}
      </p>
    </div>
  );
}
