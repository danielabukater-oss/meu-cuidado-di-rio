import { Link } from "@tanstack/react-router";
import {
  CalendarDays,
  CheckCheck,
  ChevronRight,
  Footprints,
  Pill,
  Plus,
  Syringe,
} from "lucide-react";
import type { ReactNode } from "react";
import { useNow } from "@/components/med-ui";
import { kindOf } from "@/lib/appointments";
import { actOf, type Activity } from "@/lib/activities";
import { useList } from "@/lib/db";
import { brTime } from "@/lib/med-doses";
import { dayKey, groupDone, groupsForDay, minutesLate, nextGroup } from "@/lib/med-schedule";
import { useMeds } from "@/lib/meds-data";
import { brHour, inDays, visits, type VaccineRow } from "@/lib/vaccines";
import { whenLabel } from "@/lib/today";
import type { ModId } from "@/lib/visible-mods";

/** "Seu dia": o que a pessoa precisa saber agora (remédio, consulta e exercício), num cartão só. */
export function TodayCard({ visible }: { visible: ModId[] }) {
  const now = useNow();
  // Desde o começo do dia, para a busca não mudar a cada minuto.
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  const opts = {
    order: "starts_at",
    ascending: true,
    limit: 10,
    filters: [{ col: "starts_at", op: "gte" as const, val: from }],
  };
  const appts = useList<{
    id: string;
    starts_at: string;
    doctor: string | null;
    notes: string | null;
  }>("appointments", opts, visible.includes("consultas"));
  const acts = useList<Activity>("activities", opts, visible.includes("atividades"));
  const upcoming = <T extends { starts_at: string }>(l?: T[]) =>
    l?.find((x) => new Date(x.starts_at) >= now);
  const appt = visible.includes("consultas") ? upcoming(appts.data) : undefined;
  const act = visible.includes("atividades") ? upcoming(acts.data) : undefined;
  const today = dayKey(now);
  const vacs = useList<VaccineRow>(
    "vaccines",
    {
      order: "due_on",
      ascending: true,
      limit: 20,
      filters: [
        { col: "status", op: "eq", val: "marcada" },
        { col: "due_on", op: "gte", val: today },
      ],
    },
    visible.includes("vacinas"),
  );
  const vac = visible.includes("vacinas") ? visits(vacs.data ?? [])[0] : undefined;
  const meds = visible.includes("remedios");
  if (!meds && !appt && !act && !vac) return null;

  return (
    <section aria-label="Seu dia" className="mt-4 overflow-hidden rounded-3xl border-2 bg-card">
      {meds ? <MedRowToday now={now} /> : null}
      {appt ? (
        <Link to="/consultas" className="press mod-consultas block border-t-2 first:border-t-0">
          <Line
            icon={<CalendarDays aria-hidden />}
            title={kindOf(appt) === "retorno" ? "Retorno" : "Consulta"}
            text={[whenLabel(appt.starts_at, now), appt.doctor].filter(Boolean).join(" · ")}
          />
        </Link>
      ) : null}
      {vac ? (
        <Link to="/vacinas" className="press mod-vacinas block border-t-2 first:border-t-0">
          <Line
            icon={<Syringe aria-hidden />}
            title="Vacina"
            text={[
              inDays(vac.day, today).toLowerCase() + (vac.time ? ` às ${brHour(vac.time)}` : ""),
              vac.rows.map((r) => r.name).join(", "),
            ].join(" · ")}
          />
        </Link>
      ) : null}
      {act ? (
        <Link to="/atividades" className="press mod-atividades block border-t-2 first:border-t-0">
          <Line
            icon={<Footprints aria-hidden />}
            title={actOf(act.kind).t}
            text={whenLabel(act.starts_at, now)}
          />
        </Link>
      ) : null}
    </section>
  );
}

function Line({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return (
    <span className="flex min-h-18 items-center gap-3 px-3 py-2.5">
      <span className="mod-solid flex size-12 shrink-0 items-center justify-center rounded-2xl [&_svg]:size-7">
        {icon}
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block text-xl font-bold">{title}</span>
        {text ? <span className="mt-0.5 block text-lg text-muted-foreground">{text}</span> : null}
      </span>
      <ChevronRight className="size-6 shrink-0 text-muted-foreground" aria-hidden />
    </span>
  );
}

/** Próximo horário de remédio e quantos já foram respondidos hoje. */
function MedRowToday({ now }: { now: Date }) {
  const { medications, logs, meds, doses } = useMeds(1);
  if (meds.isLoading || doses.isLoading)
    return <p className="min-h-18 px-4 py-5 text-lg text-muted-foreground">Vendo o seu dia…</p>;
  if (meds.error || doses.error) return null;
  if (!medications.length)
    return (
      <Link to="/remedios" search={{ v: "novo" }} className="press mod-remedios block">
        <Line
          icon={<Plus aria-hidden />}
          title="Cadastrar remédio"
          text="Para o app avisar a hora de tomar"
        />
      </Link>
    );
  const items = groupsForDay(medications, now, logs).flatMap((g) => g.items);
  const answered = items.filter((i) => i.status === "taken" || i.status === "skipped").length;
  const g = nextGroup(medications, now, logs);
  const pending = g && !groupDone(g) ? g : undefined;
  const isToday = pending?.scheduledFor.startsWith(dayKey(now)) ?? false;
  const late = !!pending && minutesLate(pending, now) > 0;
  const names = pending?.items
    .filter((i) => i.status !== "taken" && i.status !== "skipped")
    .map((i) => i.med.name)
    .join(", ");
  const time = pending ? brTime(pending.time) : "";

  const title = !pending
    ? "Nenhum remédio marcado"
    : late
      ? "Hora do remédio!"
      : isToday
        ? `Próximo remédio: ${time}`
        : items.length
          ? "Remédios de hoje respondidos"
          : `Remédio amanhã: ${time}`;
  const text = !pending
    ? ""
    : late
      ? `${time}: ${names}`
      : isToday || !items.length
        ? (names ?? "")
        : `Amanhã às ${time}: ${names}`;

  return (
    // Sempre a Agenda e registro: lá estão todos os horários do dia (01/01/2027, a pedido).
    <Link
      to="/remedios"
      search={{ v: "agenda" }}
      className={`press mod-remedios block ${late ? "mod-tint" : ""}`}
    >
      <Line
        icon={
          pending && !isToday && items.length ? <CheckCheck aria-hidden /> : <Pill aria-hidden />
        }
        title={title}
        text={text}
      />
      {items.length ? (
        <span className="block px-3 pb-3">
          <span
            className="block h-2.5 overflow-hidden rounded-full border bg-muted"
            aria-hidden="true"
          >
            <span
              className="mod-solid block h-full rounded-full"
              style={{ width: `${(answered / items.length) * 100}%` }}
            />
          </span>
          <span className="mt-1 block text-base text-muted-foreground">
            Hoje: {answered} de {items.length} respondidos
          </span>
        </span>
      ) : null}
    </Link>
  );
}
