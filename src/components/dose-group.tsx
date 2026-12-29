import type { ReactNode } from "react";
import { Check, Clock, X, Pill, MessageCircle } from "lucide-react";
import { BigButton, bigBtn } from "@/components/big-ui";
import {
  familyMissedMessage,
  groupDone,
  shouldAlertFamily,
  type DoseGroup,
  type DoseStatus,
} from "@/lib/med-schedule";
import { whatsappLink } from "@/lib/phone-links";

// Componentes visuais dos remédios agrupados. Recebem os dados prontos (do banco)
// e avisam as ações por callbacks. Assim a tela Hoje só precisa ligar ao Supabase.

const statusText: Record<DoseStatus, string> = {
  pending: "Falta tomar",
  taken: "Tomei ✓",
  skipped: "Não tomei",
  snoozed: "Adiado 15 min",
  missed: "Não respondido",
};

/** Cartão resumido de um grupo (para a tela Hoje e a tela inicial). */
export function DoseGroupCard({ group, onOpen }: { group: DoseGroup; onOpen?: () => void }) {
  const done = groupDone(group);
  const n = group.items.length;
  return (
    <button
      onClick={onOpen}
      className={`flex w-full items-center gap-4 rounded-2xl border-2 p-4 text-left ${done ? "border-success bg-success-soft" : "border-primary bg-card"}`}
    >
      <span className="text-3xl font-bold tabular-nums">{group.time.replace(":", "h")}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-xl font-bold">{group.label}</span>
        <span className="block text-lg">
          {n} {n === 1 ? "remédio" : "remédios"} {done ? "— feito ✓" : ""}
        </span>
      </span>
      <Pill className="size-9 shrink-0 text-primary" aria-hidden />
    </button>
  );
}

/** Tela do grupo na hora do alarme: foto, nome e dose de cada remédio + TOMEI TODOS. */
export function DoseGroupScreen({
  group,
  now = new Date(),
  elderName,
  familyPhone,
  onTakeAll,
  onItem,
  extra,
}: {
  group: DoseGroup;
  now?: Date;
  elderName: string;
  familyPhone?: string | null;
  onTakeAll: () => void;
  onItem: (medicationId: string, status: "taken" | "skipped" | "snoozed") => void;
  /** Embaixo dos botões de cada remédio (editar a hora). */
  extra?: (medicationId: string) => ReactNode;
}) {
  const late = shouldAlertFamily(group, now);
  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-bold">
        {group.label} — {group.time.replace(":", "h")}
      </h1>
      {!groupDone(group) ? (
        <BigButton variant="secondary" className="min-h-20 text-2xl" onClick={onTakeAll}>
          <Check aria-hidden /> TOMEI TODOS
        </BigButton>
      ) : null}
      <ul className="space-y-4">
        {group.items.map(({ med, status }) => (
          <li key={med.id} className="space-y-3 rounded-2xl border-2 bg-card p-4">
            <div className="flex items-center gap-4">
              {med.photoUrl ? (
                <img
                  src={med.photoUrl}
                  alt={`Caixa do ${med.name}`}
                  className="size-20 shrink-0 rounded-xl object-cover"
                />
              ) : (
                <Pill className="size-16 shrink-0 text-primary" aria-hidden />
              )}
              <div className="min-w-0">
                <p className="text-2xl font-bold">{med.name}</p>
                <p className="text-xl">
                  {med.dosage} — {med.pills} {med.pills === 1 ? "comprimido" : "comprimidos"}
                </p>
                {med.purpose ? (
                  <p className="text-lg text-muted-foreground">Para: {med.purpose}</p>
                ) : null}
                <p className="text-lg font-bold">{statusText[status]}</p>
              </div>
            </div>
            {status === "pending" || status === "snoozed" || status === "missed" ? (
              <div className="grid grid-cols-3 gap-2">
                <BigButton variant="secondary" onClick={() => onItem(med.id, "taken")}>
                  <Check aria-hidden /> TOMEI
                </BigButton>
                <BigButton variant="outline" onClick={() => onItem(med.id, "snoozed")}>
                  <Clock aria-hidden /> ADIAR
                </BigButton>
                <BigButton variant="outline" onClick={() => onItem(med.id, "skipped")}>
                  <X aria-hidden /> NÃO TOMEI
                </BigButton>
              </div>
            ) : (
              // Já respondido: o outro botão corrige; tocar de novo no marcado desmarca.
              <div className="grid grid-cols-2 gap-2">
                <BigButton
                  variant={status === "taken" ? "secondary" : "outline"}
                  aria-pressed={status === "taken"}
                  onClick={() => onItem(med.id, "taken")}
                >
                  <Check aria-hidden /> TOMEI
                </BigButton>
                <BigButton
                  variant={status === "skipped" ? "danger" : "outline"}
                  aria-pressed={status === "skipped"}
                  onClick={() => onItem(med.id, "skipped")}
                >
                  <X aria-hidden /> NÃO TOMEI
                </BigButton>
              </div>
            )}
            {extra?.(med.id)}
          </li>
        ))}
      </ul>
      {late && familyPhone ? (
        <a
          href={whatsappLink(familyPhone, familyMissedMessage(elderName, group))}
          target="_blank"
          rel="noreferrer"
          className={bigBtn("outline")}
        >
          <MessageCircle aria-hidden /> Avisar a família no WhatsApp
        </a>
      ) : null}
    </div>
  );
}
