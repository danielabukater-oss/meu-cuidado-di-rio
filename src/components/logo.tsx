/** Marca do Cuidar+: o "C" de cuidado abraçando um coração, com o "+". */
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
        src="/logo.svg"
        alt={withName ? "" : "Cuidar+"}
        width={size}
        height={size}
        className="shrink-0"
      />
      {withName ? (
        <span className="text-3xl font-bold tracking-tight" style={{ color: "#1E5B6E" }}>
          Cuidar<span style={{ color: "#D99A00" }}>+</span>
        </span>
      ) : null}
    </span>
  );
}
