import { asset } from "@/lib/site";

/** Marca do Cuidar+ (logo original: coração com cruz em quadrado azul). */
export function Logo({
  size = 56,
  withName = true,
  className = "",
}: {
  size?: number;
  withName?: boolean;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <img
        src={asset("icon-192-v2.png")}
        alt={withName ? "" : "Cuidar+"}
        width={size}
        height={size}
        className="shrink-0 rounded-2xl"
      />
      {withName ? (
        <span className="text-[1.75rem] font-extrabold tracking-tight text-primary">Cuidar+</span>
      ) : null}
    </span>
  );
}
