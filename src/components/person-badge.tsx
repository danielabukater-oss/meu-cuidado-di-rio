import { Users } from "lucide-react";
import { useActivePerson } from "@/lib/person-data";

/** Aviso no topo das telas quando está cuidando de outra pessoa da conta. */
export function PersonBadge() {
  const p = useActivePerson();
  if (!p) return null;
  return (
    <p className="mt-2 inline-flex max-w-full items-center gap-2 rounded-full border-2 border-primary bg-card px-3 py-1 text-base font-bold text-primary">
      <Users className="size-5" aria-hidden /> Cuidando de: {p.name}
    </p>
  );
}
