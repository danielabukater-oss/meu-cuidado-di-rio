// O que o botão Enviar compartilha: exatamente o período e os filtros que estão na tela da
// Evolução ou do Histórico. Nas outras abas, o mesmo que o Histórico mostra ao abrir.
import { useEffect } from "react";
import type { HistFilter } from "./health-history";
import type { DoseState } from "./med-doses";
import { addDays } from "./med-schedule";
import type { ReportType } from "./nav";
import { periodLabel } from "./report-period";

export type ShareScope = {
  type: ReportType;
  /** "" = desde a anotação mais antiga. */
  from: string;
  to: string;
  /** Filtros ligados, em palavras (ex.: "Losartana", "Não tomei"). */
  filters?: string[];
  medIds?: string[];
  states?: DoseState[];
  health?: HistFilter;
  /** Chaves dos médicos (vazio = todos). */
  doctors?: string[];
  kind?: string;
  intensity?: string;
};

/** Período com que cada Evolução/Histórico abre; 0 = tudo. */
export const HIST_DAYS: Record<ReportType, number> = {
  remedios: 7,
  como: 30,
  consultas: 0,
  vacinas: 0,
  atividades: 30,
};

let current: ShareScope | null = null;

/** A Evolução ou o Histórico aberto diz o que está selecionado. */
export function useShareScope(scope: ShareScope) {
  useEffect(() => {
    current = scope;
  });
  useEffect(
    () => () => {
      current = null;
    },
    [],
  );
}

/** O selecionado na tela; `days` = pedido pela voz ou por link. */
export function shareScope(type: ReportType, today: string, days?: number): ShareScope {
  if (!days && current?.type === type) return current;
  const n = days ?? HIST_DAYS[type];
  return { type, from: n ? addDays(today, 1 - n) : "", to: today };
}

/** "Últimos 7 dias (26/12 a 01/01) · Losartana" */
export const scopeText = (s: ShareScope, today: string): string =>
  [
    !s.from && s.to >= today ? "Tudo até hoje" : periodLabel(s.from, s.to, today),
    ...(s.filters ?? []),
  ].join(" · ");
