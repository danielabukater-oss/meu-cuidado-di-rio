const pad = (n: number) => String(n).padStart(2, "0");

/** "hoje às 14h00", "amanhã às 08h30" ou "sex., 15 de jan. às 09h30". */
export function whenLabel(iso: string, now: Date): string {
  const d = new Date(iso);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(d) - start(now)) / 86400000);
  const hour = `${pad(d.getHours())}h${pad(d.getMinutes())}`;
  const day =
    days === 0
      ? "hoje"
      : days === 1
        ? "amanhã"
        : d.toLocaleDateString("pt-BR", { weekday: "short", day: "numeric", month: "short" });
  return `${day} às ${hour}`;
}
