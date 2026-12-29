import { useState } from "react";
import { CalendarPlus } from "lucide-react";
import { BigButton, bigBtn } from "@/components/big-ui";
import type { Appt } from "@/lib/appointments";
import { apptAlertSpec, apptGoogleLink, hasApptAlerts } from "@/lib/appt-alert";
import { logEvent } from "@/lib/logger";
import { alarmIcs, alarmIcsUrl, platformOf } from "@/lib/phone-alarm";
import { downloadIcs } from "@/lib/phone-links";

/** Botão que põe a consulta no calendário do celular, do jeito que cada aparelho aceita. */
export function ApptAlert({ a }: { a: Appt }) {
  const plat = platformOf(navigator.userAgent, navigator.maxTouchPoints ?? 0);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const log = (como: string) =>
    void logEvent("info", "Ação: aviso da consulta no celular", { extra: { plat, como } });

  const file = () => {
    log("arquivo");
    downloadIcs("consulta", alarmIcs(apptAlertSpec(a)));
    setSent(true);
  };
  /** iPhone: o link do servidor abre direto o "Adicionar ao Calendário". */
  const ios = async () => {
    setBusy(true);
    const url = alarmIcsUrl(import.meta.env["VITE_SUPABASE_URL"] as string, apptAlertSpec(a));
    const ok = await fetch(url, { signal: AbortSignal.timeout(6000) })
      .then(async (r) => r.ok && hasApptAlerts(await r.text()))
      .catch(() => false);
    setBusy(false);
    if (!ok) return file();
    log("link");
    setSent(true);
    window.location.href = url;
  };

  if (plat === "android")
    return (
      <div className="space-y-2">
        <a
          href={apptGoogleLink(a, Intl.DateTimeFormat().resolvedOptions().timeZone)}
          target="_blank"
          rel="noreferrer"
          onClick={() => log("google")}
          className={bigBtn("primary")}
        >
          <CalendarPlus aria-hidden /> Avisar pelo Google Agenda
        </a>
        <p className="text-base">
          Abre já preenchido. Confira o aviso (sininho), escolha quanto tempo antes e toque em
          Salvar.
        </p>
        <BigButton type="button" variant="outline" onClick={file}>
          <CalendarPlus aria-hidden /> Usar o calendário Samsung
        </BigButton>
        <p className="text-base">
          {sent
            ? "Abra o arquivo “consulta” que baixou, escolha Calendário e toque em Salvar."
            : "Baixa um arquivo com avisos 1 dia e 2 horas antes."}
        </p>
      </div>
    );
  return (
    <div className="space-y-2">
      <BigButton
        type="button"
        loading={busy}
        onClick={() => (plat === "ios" ? void ios() : file())}
      >
        <CalendarPlus aria-hidden /> Avisar no {plat === "ios" ? "iPhone" : "calendário"}
      </BigButton>
      <p className="text-base">
        {!sent
          ? "Avisa 1 dia e 2 horas antes, pelo calendário."
          : plat === "ios"
            ? "No Calendário, toque em Adicionar. Se baixar um arquivo, abra ele primeiro."
            : "Abra o arquivo “consulta” que baixou para pôr no calendário."}
      </p>
    </div>
  );
}
