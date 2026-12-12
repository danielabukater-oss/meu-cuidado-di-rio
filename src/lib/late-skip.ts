// Doses de dias anteriores sem resposta ficam na Agenda até a pessoa responder ou tocar em
// "Pular". "Pular" só tira da Agenda (no Histórico continua "Não respondido").
// Fica guardado no próprio celular.

const KEY = "cuidar-doses-puladas";
/** Quantos dias uma dose sem resposta fica na Agenda. */
export const LATE_DAYS = 7;

/** Chaves das doses puladas (a chave começa pela data AAAA-MM-DD ou contém a data). */
export function readSkipped(): string[] {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Acrescenta e já limpa as antigas (só guarda as dos últimos dias). */
export function addSkipped(list: string[], key: string, keep: (k: string) => boolean): string[] {
  return [...new Set([...list.filter(keep), key])];
}

export function writeSkipped(list: string[]) {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(list));
  } catch {
    /* sem armazenamento: a dose volta a aparecer, sem problema */
  }
}
