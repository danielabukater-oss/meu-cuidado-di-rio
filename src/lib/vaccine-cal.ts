// Qual caderneta cada pessoa vê (SUS ou clínica). Fica só neste celular; sem escolha, é a do SUS.
import type { Cal } from "@/lib/vaccines";

const KEY = "cuidar:vac-cal";

function load(): Record<string, unknown> {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "{}") as unknown;
    return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
export const readCal = (person: string): Cal => (load()[person] === "privada" ? "privada" : "sus");
export function saveCal(person: string, cal: Cal) {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify({ ...load(), [person]: cal }));
  } catch {
    // Sem espaço ou bloqueado: vale só nesta tela.
  }
}
