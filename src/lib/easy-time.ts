// Horário fácil: as horas de cada parte do dia (usado pelo componente EasyTime).
export type DayPeriod = "manha" | "tarde" | "noite";

export const PERIOD_HOURS: Record<DayPeriod, number[]> = {
  manha: [5, 6, 7, 8, 9, 10, 11],
  tarde: [12, 13, 14, 15, 16, 17],
  // Noite inclui a madrugada, para remédios de horário fixo (ex.: 2h).
  noite: [18, 19, 20, 21, 22, 23, 0, 1, 2, 3, 4],
};

export function periodOf(hour: number): DayPeriod {
  if (hour >= 5 && hour < 12) return "manha";
  if (hour >= 12 && hour < 18) return "tarde";
  return "noite";
}
