// Ponte com a saúde do celular: Apple Saúde (HealthKit) no iPhone e Health Connect no Android.
// Só funciona dentro do app nativo (Capacitor). No navegador/PWA tudo responde "indisponível".
// Sincroniza nos DOIS sentidos: lê medições do celular e grava as medições feitas no Cuidar+.

import { Capacitor } from "@capacitor/core";
import type { HealthDataType, HealthSample } from "@capgo/capacitor-health";

export type VitalKind =
  "pressao" | "glicemia" | "batimentos" | "saturacao" | "temperatura" | "peso" | "passos" | "sono";

/** Formato único das medições no Cuidar+ (o mesmo da futura tabela de sinais vitais). */
export type VitalReading = {
  tipo: VitalKind;
  valor: number; // pressão: sistólica
  valor2?: number; // pressão: diastólica
  unidade: string;
  medido_em: string; // ISO
  origem: "manual" | "apple_health" | "health_connect";
  id_externo?: string; // id no app de saúde, evita duplicar
};

const MAP: Record<
  VitalKind,
  { type: HealthDataType; unit: string; write: boolean; label: string }
> = {
  pressao: { type: "bloodPressure", unit: "mmHg", write: true, label: "Pressão" },
  glicemia: { type: "bloodGlucose", unit: "mg/dL", write: true, label: "Glicemia" },
  batimentos: { type: "heartRate", unit: "bpm", write: true, label: "Batimentos" },
  saturacao: { type: "oxygenSaturation", unit: "%", write: true, label: "Saturação" },
  temperatura: { type: "bodyTemperature", unit: "°C", write: true, label: "Temperatura" },
  peso: { type: "weight", unit: "kg", write: true, label: "Peso" },
  passos: { type: "steps", unit: "passos", write: false, label: "Passos" },
  sono: { type: "sleep", unit: "min", write: false, label: "Sono" },
};
export const VITAL_LABEL = Object.fromEntries(
  Object.entries(MAP).map(([k, v]) => [k, v.label]),
) as Record<VitalKind, string>;
const KINDS = Object.keys(MAP) as VitalKind[];

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}
export function nativePlatform(): "ios" | "android" | "web" {
  return isNativeApp() ? (Capacitor.getPlatform() as "ios" | "android") : "web";
}
function origemAtual(): VitalReading["origem"] {
  return nativePlatform() === "ios" ? "apple_health" : "health_connect";
}

async function plugin() {
  const m = await import("@capgo/capacitor-health");
  return m.Health;
}

export type HealthStatus = {
  available: boolean;
  reason?: string;
  platform: "ios" | "android" | "web";
};

export async function healthStatus(): Promise<HealthStatus> {
  if (!isNativeApp()) return { available: false, platform: "web", reason: "web" };
  try {
    const r = await (await plugin()).isAvailable();
    return {
      available: r.available,
      platform: nativePlatform(),
      ...(r.reason ? { reason: r.reason } : {}),
    };
  } catch (e) {
    return { available: false, platform: nativePlatform(), reason: String(e) };
  }
}

/** Pede permissão de leitura de tudo e de gravação dos sinais vitais. */
export async function connectHealth(): Promise<{ ok: boolean; negados: VitalKind[] }> {
  const H = await plugin();
  const read = KINDS.map((k) => MAP[k].type);
  const write = KINDS.filter((k) => MAP[k].write).map((k) => MAP[k].type);
  const r = await H.requestAuthorization({ read, write });
  const negados = KINDS.filter((k) => r.readDenied?.includes(MAP[k].type));
  return { ok: (r.readAuthorized?.length ?? 0) > 0, negados };
}

/** Converte uma amostra do celular para o formato do Cuidar+. Pura, testável. */
export function fromSample(
  kind: VitalKind,
  s: HealthSample,
  origem: VitalReading["origem"],
): VitalReading {
  const base = {
    tipo: kind,
    unidade: MAP[kind].unit,
    medido_em: s.startDate,
    origem,
    ...(s.platformId ? { id_externo: s.platformId } : {}),
  };
  if (kind === "pressao")
    return {
      ...base,
      valor: s.systolic ?? s.value,
      ...(s.diastolic != null ? { valor2: s.diastolic } : {}),
    };
  return { ...base, valor: Math.round(s.value * 10) / 10 };
}

/** Lê as medições do celular dos últimos N dias (mais recentes primeiro). */
export async function readFromPhone(
  days = 30,
  kinds: VitalKind[] = KINDS,
): Promise<VitalReading[]> {
  const H = await plugin();
  const startDate = new Date(Date.now() - days * 86400000).toISOString();
  const origem = origemAtual();
  const out: VitalReading[] = [];
  for (const kind of kinds) {
    try {
      const { samples } = await H.readSamples({ dataType: MAP[kind].type, startDate, limit: 200 });
      out.push(...samples.map((s) => fromSample(kind, s, origem)));
    } catch {
      /* sem permissão para esse tipo: segue com os outros */
    }
  }
  return out.sort((a, b) => b.medido_em.localeCompare(a.medido_em));
}

/** Grava no app de saúde do celular uma medição feita no Cuidar+. */
export async function writeToPhone(r: VitalReading): Promise<void> {
  const m = MAP[r.tipo];
  if (!m.write || r.origem !== "manual") return; // não devolve ao celular o que veio dele
  const H = await plugin();
  if (r.tipo === "pressao") {
    await H.saveSample({
      dataType: m.type,
      value: r.valor,
      systolic: r.valor,
      diastolic: r.valor2 ?? 0,
      startDate: r.medido_em,
    });
    return;
  }
  await H.saveSample({ dataType: m.type, value: r.valor, startDate: r.medido_em });
}

/** Junta medições sem duplicar (mesmo id externo, ou mesmo tipo + horário + valor). */
export function mergeReadings(existing: VitalReading[], incoming: VitalReading[]): VitalReading[] {
  const key = (r: VitalReading) =>
    r.id_externo ?? `${r.tipo}|${r.medido_em}|${r.valor}|${r.valor2 ?? ""}`;
  const seen = new Set(existing.map(key));
  return [...existing, ...incoming.filter((r) => !seen.has(key(r)))];
}

export async function openHealthSettings() {
  if (nativePlatform() !== "android") return;
  await (await plugin()).openHealthConnectSettings();
}
