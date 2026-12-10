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
    <span className={`inline-flex items-center gap-3 ${className}`}>
      <img
        src="/icon-192.png"
        alt={withName ? "" : "Cuidar+"}
        width={size}
        height={size}
        className="shrink-0 rounded-2xl"
      />
      {withName ? <span className="text-3xl font-bold text-primary">Cuidar+</span> : null}
    </span>
  );
}
