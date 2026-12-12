import { supabase } from "@/integrations/supabase/client";
import { APP_VERSION } from "./version";

// Never pass health data (medicines, symptoms, exams, notes) to these functions.
export type LogLevel = "error" | "warn" | "info" | "user_report";
type Extra = Record<string, string | number | boolean>;

let lastKey = "";
let sent = 0;

export async function logEvent(
  level: LogLevel,
  message: string,
  opts: { stack?: string | undefined; extra?: Extra } = {},
): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const key = level + message;
  if (level !== "user_report" && (key === lastKey || sent > 30)) return false;
  lastKey = key;
  sent++;
  try {
    const { data } = await supabase.auth.getSession();
    const { error } = await supabase.from("app_logs").insert({
      user_id: data.session?.user.id ?? null,
      app_version: APP_VERSION,
      level,
      message: message.slice(0, 1000),
      stack: opts.stack ? opts.stack.slice(0, 4000) : null,
      route: window.location.pathname,
      user_agent: navigator.userAgent.slice(0, 300),
      screen_size: `${window.innerWidth}x${window.innerHeight}`,
      extra: opts.extra ?? null,
    });
    return !error;
  } catch {
    return false;
  }
}

export function reportBackendError(
  operation: string,
  error: { message?: string | undefined; code?: string | undefined } | null,
) {
  if (!error) return;
  void logEvent("error", `Falha no servidor: ${operation}`, {
    extra: { code: error.code ?? "", detail: (error.message ?? "").slice(0, 200) },
  });
}

let installed = false;
export function installGlobalErrorCapture() {
  if (installed) return;
  installed = true;
  window.addEventListener("error", (e) => {
    const err: unknown = e.error;
    if (isNetworkNoise(e.message ?? "")) return;
    void logEvent("error", e.message || "Erro desconhecido", {
      stack: err instanceof Error ? err.stack : undefined,
    });
  });
  window.addEventListener("unhandledrejection", (e) => {
    const r: unknown = e.reason;
    if (isNetworkNoise(r instanceof Error ? r.message : String(r))) return;
    void logEvent("error", r instanceof Error ? r.message : String(r), {
      stack: r instanceof Error ? r.stack : undefined,
    });
  });
}

/** Falhas de rede do navegador (sem internet, atualização do app) que não são bugs do app. */
export function isNetworkNoise(msg: string): boolean {
  return /Failed to update a ServiceWorker|Failed to register a ServiceWorker|^Failed to fetch$|NetworkError when attempting|Load failed$/i.test(
    msg.trim(),
  );
}
