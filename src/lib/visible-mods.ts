// Partes do app que aparecem para cada pessoa da conta (Perfil → App e conta).
// Ex.: a mãe escolhe que o filho João só usa "Como estou": para ele a tela inicial mostra só
// "Como estou", a barra de baixo só "Como estou" e "Relatórios", e os relatórios só o de
// "Como estou". Funções puras aqui; o hook e o salvamento ficam em visible-mods-data.ts.

import { MODS, type Mod } from "./modules";

export type ModId = Mod["key"];

/** Chave da titular no mapa (as outras pessoas usam o id delas). */
export const TITULAR = "titular";

/** Todas as partes que podem ser escondidas, na ordem do app. */
export const ALL_MODS: ModId[] = MODS.map((m) => m.key);

/** Partes que têm relatório (área Relatórios). */
export const REPORT_MODS = ["remedios", "como", "consultas", "vacinas", "atividades"] as const;
export type ReportMod = (typeof REPORT_MODS)[number];

/** Partes que ficam na barra de baixo (além de Relatórios). */
export const NAV_MODS = ["remedios", "como", "consultas", "vacinas", "atividades"] as const;

/** Mapa salvo na conta: pessoa → partes que aparecem. Pessoa sem entrada = todas. */
export type VisibleMap = Record<string, ModId[]>;

const isMod = (v: unknown): v is ModId => typeof v === "string" && ALL_MODS.includes(v as ModId);

/** Limpa uma lista (só partes válidas, sem repetir, na ordem do app). Vazia = todas. */
export function normalizeMods(list: unknown): ModId[] {
  if (!Array.isArray(list)) return [...ALL_MODS];
  const ok = ALL_MODS.filter((m) => list.some((x) => x === m));
  return ok.length ? ok : [...ALL_MODS];
}

/** Lê o mapa guardado (aceita lixo e devolve um mapa limpo). */
export function parseVisibleMap(raw: unknown): VisibleMap {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: VisibleMap = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(v) || !v.some(isMod)) continue;
    const list = normalizeMods(v);
    if (list.length < ALL_MODS.length) out[k] = list;
  }
  return out;
}

/** Versão guardada com o mapa: 2 = já conhece Vacinas. */
export const MAP_VERSION = 2;

/** Lê o que está salvo. Escolhas feitas antes de existir Vacinas ganham a parte nova ligada. */
export function readSavedMap(raw: unknown): VisibleMap {
  const v = (raw as { _v?: unknown } | null)?._v;
  if (!raw || typeof raw !== "object" || (typeof v === "number" && v >= MAP_VERSION))
    return parseVisibleMap(raw);
  return parseVisibleMap(
    Object.fromEntries(
      Object.entries(raw as Record<string, unknown>).map(([k, l]) => [
        k,
        Array.isArray(l) && l.some(isMod) ? [...l, "vacinas"] : l,
      ]),
    ),
  );
}
export const toSaved = (map: VisibleMap) => ({ ...map, _v: MAP_VERSION });

const keyOf = (personId: string | null | undefined) => personId || TITULAR;

/** Partes que aparecem para a pessoa (null = titular). */
export function visibleFor(map: VisibleMap, personId: string | null | undefined): ModId[] {
  const v = map[keyOf(personId)];
  return v ? normalizeMods(v) : [...ALL_MODS];
}

/** Novo mapa com a escolha da pessoa. Escolher todas apaga a entrada (volta ao padrão). */
export function setVisibleFor(
  map: VisibleMap,
  personId: string | null | undefined,
  list: ModId[],
): VisibleMap {
  const next = { ...map };
  const clean = normalizeMods(list);
  if (clean.length >= ALL_MODS.length) delete next[keyOf(personId)];
  else next[keyOf(personId)] = clean;
  return next;
}

/** Tira do mapa as pessoas que não existem mais. */
export function pruneVisibleMap(map: VisibleMap, personIds: string[]): VisibleMap {
  const out: VisibleMap = {};
  for (const [k, v] of Object.entries(map)) if (k === TITULAR || personIds.includes(k)) out[k] = v;
  return out;
}

/** Relatórios que aparecem (na ordem da área Relatórios). */
export function reportModsFor(visible: ModId[]): ReportMod[] {
  return REPORT_MODS.filter((m) => visible.includes(m));
}

/** Itens da barra de baixo; "relatorios" entra no fim se houver algum relatório. */
export function navModsFor(visible: ModId[]): (ModId | "relatorios")[] {
  const items: (ModId | "relatorios")[] = NAV_MODS.filter((m) => visible.includes(m));
  if (reportModsFor(visible).length) items.push("relatorios");
  return items;
}

const ROUTE_MOD: Record<string, ModId> = {
  "/remedios": "remedios",
  "/como-estou": "como",
  "/consultas": "consultas",
  "/exames": "exames",
  "/vacinas": "vacinas",
  "/atividades": "atividades",
};

/** Parte do app de uma rota (undefined = rota comum: início, perfil, SOS...). */
export function modOfPath(pathname: string): ModId | "relatorios" | undefined {
  const p = pathname.replace(/\/+$/, "") || "/";
  if (p === "/relatorios") return "relatorios";
  return ROUTE_MOD[p];
}

/** A pessoa pode abrir esta rota? (rotas comuns sempre podem). */
export function pathAllowed(pathname: string, visible: ModId[]): boolean {
  const m = modOfPath(pathname);
  if (!m) return true;
  if (m === "relatorios") return reportModsFor(visible).length > 0;
  return visible.includes(m);
}
