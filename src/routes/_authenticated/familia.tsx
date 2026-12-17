import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { History, Siren, UserRound, Users } from "lucide-react";
import { Screen, bigBtn } from "@/components/big-ui";
import { FamilyContacts } from "@/components/family-contacts";
import { profileQuery } from "@/lib/profile";

// Rede de Apoio: Família | Médicos | Emergência (Nível 2 da navegação, ver src/lib/nav.ts).
// Links antigos (e a voz, que abre /familia) continuam funcionando.
export const Route = createFileRoute("/_authenticated/familia")({
  validateSearch: z.object({
    v: z.enum(["familia", "medicos", "emergencia", "contatos", "relatorio"]).optional(),
    /** 1 = abrir já o cadastro com o assistente guiado por voz. */
    voz: z.number().optional(),
  }),
  head: () => ({ meta: [{ title: "Rede de Apoio — Cuidar+" }] }),
  component: RedeDeApoio,
});

export type { Contact } from "@/components/family-contacts";

const fmtPhone = (d?: string | null) =>
  d && d.length >= 10 ? `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}` : (d ?? "");

function RedeDeApoio() {
  const { voz, v } = Route.useSearch();
  if (v === "relatorio") return <Navigate to="/relatorios" search={{ v: "exportar" }} replace />;
  const tab = v === "medicos" || v === "emergencia" ? v : "familia";
  return (
    <Screen
      title="Rede de Apoio"
      back
      mod="familia"
      icon={Users}
      voice={!(tab === "familia" && voz === 1)}
    >
      {tab === "familia" ? <FamilyContacts voz={voz === 1} /> : null}
      {tab === "medicos" ? <Medicos /> : null}
      {tab === "emergencia" ? <Emergencia /> : null}
    </Screen>
  );
}

function Medicos() {
  return (
    <div className="space-y-4">
      <p className="text-xl">
        Os médicos das suas consultas ficam guardados no histórico, com as datas e o que foi
        conversado.
      </p>
      <Link to="/consultas" search={{ tab: "historico" }} className={bigBtn("outline")}>
        <History aria-hidden /> Ver médicos no histórico de consultas
      </Link>
    </div>
  );
}

function Emergencia() {
  const { data: p } = useQuery(profileQuery);
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border-2 bg-card p-4 text-lg">
        <p className="font-bold">Contato principal do SOS</p>
        <p className="break-words">
          {p?.emergency_name
            ? `${p.emergency_name} — ${fmtPhone(p.emergency_phone)}`
            : "Ainda não cadastrado."}
        </p>
      </div>
      <Link to="/configuracoes" search={{ aba: "dados" }} className={bigBtn("outline")}>
        <UserRound aria-hidden /> Mudar o contato do SOS
      </Link>
      <div className="mod-sos rounded-2xl border-2 mod-edge mod-tint p-3">
        <Link
          to="/sos"
          className="press mod-solid flex min-h-16 w-full items-center justify-center gap-3 rounded-xl px-4"
        >
          <Siren className="size-8" aria-hidden />
          <span className="text-2xl font-bold">SOS — pedir ajuda</span>
        </Link>
        <p className="mt-2 text-center text-base">Em perigo de vida, ligue 192.</p>
      </div>
    </div>
  );
}
