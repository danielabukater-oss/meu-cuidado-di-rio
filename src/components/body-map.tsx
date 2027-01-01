import type { ReactNode } from "react";
import { More } from "@/components/compact";

// ---------- Mapa do corpo (frente e costas), mais forte = mais anotado ----------

export function BodyMap({ counts }: { counts: { label: string; n: number }[] }) {
  const max = Math.max(1, ...counts.map((c) => c.n));
  const n = (r: string) => counts.find((c) => c.label === r)?.n ?? 0;
  const all = n("Corpo todo");
  const fill = (r: string) => {
    const v = n(r) + all;
    return v ? "var(--mod)" : "var(--muted)";
  };
  const op = (r: string) => {
    const v = n(r) + all;
    return v ? 0.3 + 0.7 * Math.min(1, v / (max + all)) : 1;
  };
  const part = (r: string) => ({
    fill: fill(r),
    fillOpacity: op(r),
    stroke: "currentColor",
    strokeWidth: 1.5,
  });
  const listed = counts.filter((c) => c.n > 0);
  const label = listed.length
    ? `Partes do corpo mais anotadas: ${listed.map((c) => `${c.label} ${c.n} vez(es)`).join(", ")}`
    : "Nenhuma parte do corpo anotada no período";
  const figure = (x: number, back: boolean): ReactNode => (
    <g transform={`translate(${x} 0)`}>
      <circle cx={50} cy={22} r={16} {...part("Cabeça")} />
      {back ? (
        <rect x={32} y={42} width={36} height={62} rx={8} {...part("Costas")} />
      ) : (
        <>
          <rect x={32} y={42} width={36} height={30} rx={8} {...part("Peito")} />
          <rect x={33} y={74} width={34} height={30} rx={8} {...part("Barriga")} />
        </>
      )}
      <rect x={15} y={44} width={14} height={60} rx={7} {...part("Braços")} />
      <rect x={71} y={44} width={14} height={60} rx={7} {...part("Braços")} />
      <rect x={34} y={107} width={14} height={66} rx={7} {...part("Pernas")} />
      <rect x={52} y={107} width={14} height={66} rx={7} {...part("Pernas")} />
      <ellipse cx={41} cy={181} rx={10} ry={6} {...part("Pés")} />
      <ellipse cx={59} cy={181} rx={10} ry={6} {...part("Pés")} />
      <text x={50} y={204} textAnchor="middle" fontSize={14} fontWeight="bold" fill="currentColor">
        {back ? "Costas" : "Frente"}
      </text>
    </g>
  );
  return (
    <More title="Mapa do corpo" sub={listed.map((c) => c.label).join(", ") || "Nada anotado"}>
      <svg viewBox="0 0 200 210" className="mx-auto h-64 w-auto" role="img" aria-label={label}>
        {figure(0, false)}
        {figure(100, true)}
      </svg>
      {listed.length ? (
        <ul className="grid grid-cols-2 gap-x-3 text-lg">
          {listed.map((c) => (
            <li key={c.label}>
              <b>{c.label}:</b> {c.n} vez(es)
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-lg text-muted-foreground">Nenhuma parte do corpo anotada no período.</p>
      )}
    </More>
  );
}
