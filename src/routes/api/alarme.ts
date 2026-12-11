import { createFileRoute } from "@tanstack/react-router";
import { alarmIcs, decodeAlarm } from "@/lib/phone-alarm";

// /api/alarme?d=... — devolve o alarme do remédio como calendário (.ics).
// No iPhone, abrir este link mostra "Adicionar ao Calendário"; o alarme toca na hora.
// Não lê o banco nem precisa de login: tudo o que vai no arquivo veio no próprio link.
export const Route = createFileRoute("/api/alarme")({
  server: {
    handlers: {
      GET: ({ request }) => {
        const a = decodeAlarm(new URL(request.url).searchParams.get("d"));
        if (!a) return new Response("Alarme inválido.", { status: 400 });
        return new Response(alarmIcs(a), {
          headers: {
            "Content-Type": "text/calendar; charset=utf-8",
            "Content-Disposition": 'inline; filename="cuidar-alarme.ics"',
            "Cache-Control": "no-store",
          },
        });
      },
    },
  },
});
