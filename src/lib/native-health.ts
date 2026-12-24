// Ponte com a saúde do celular: Apple Saúde (HealthKit) no iPhone e Health Connect no Android.
// Só funciona dentro do app baixado (Capacitor). No navegador/PWA tudo responde "indisponível".
// Aqui ficam os tipos e o acesso ao celular; as regras de troca estão em health-sync.ts.

import { Capacitor } from "@capacitor/core";
import type { HealthDataType, HealthPlugin } from "@capgo/capacitor-health";

export type VitalKind =
  | "pressao"
  | "glicemia"
  | "batimentos"
  | "saturacao"
  | "temperatura"
  | "peso"
  | "altura"
  | "gordura"
  | "passos"
  | "distancia"
  | "calorias"
  | "sono"
  | "atividade";

/** Formato único das medições no Cuidar+ (tabela vital_signs). */
export type VitalReading = {
  tipo: VitalKind;
  valor: number; // pressão: máxima; sono e atividade: minutos
  valor2?: number; // pressão: mínima
  unidade: string;
  medido_em: string; // ISO, a data e hora do registro original
  origem: "manual" | "apple_health" | "health_connect";
  id_externo?: string; // id no app de saúde, evita duplicar
  /** App ou aparelho de onde veio: "Samsung Health", "Apple Watch de Ana". */
  fonte?: string | null;
  /** Tipo de aparelho, quando o celular informa: watch, phone, scale... */
  aparelho?: string | null;
  detalhe?: string | null;
  fim?: string | null;
};

/**
 * Como cada indicador é lido: "sample" = medição por medição; "day" = um resumo por dia (o relógio
 * mede batimentos e passos o dia inteiro); "sleep" = uma noite; "workout" = um exercício.
 * `write`: o Cuidar+ registra isso e o componente grava nos dois celulares.
 */
export const HEALTH_KINDS: Record<
  VitalKind,
  {
    type: HealthDataType;
    unit: string;
    write: boolean;
    label: string;
    mode: "sample" | "day" | "sleep" | "workout";
  }
> = {
  pressao: { type: "bloodPressure", unit: "mmHg", write: true, label: "Pressão", mode: "sample" },
  glicemia: { type: "bloodGlucose", unit: "mg/dL", write: true, label: "Glicemia", mode: "sample" },
  batimentos: { type: "heartRate", unit: "bpm", write: true, label: "Batimentos", mode: "day" },
  saturacao: {
    type: "oxygenSaturation",
    unit: "%",
    write: true,
    label: "Saturação",
    mode: "sample",
  },
  temperatura: {
    type: "bodyTemperature",
    unit: "°C",
    write: true,
    label: "Temperatura",
    mode: "sample",
  },
  peso: { type: "weight", unit: "kg", write: true, label: "Peso", mode: "sample" },
  altura: { type: "height", unit: "cm", write: false, label: "Altura", mode: "sample" },
  gordura: { type: "bodyFat", unit: "%", write: false, label: "Gordura corporal", mode: "sample" },
  passos: { type: "steps", unit: "passos", write: false, label: "Passos", mode: "day" },
  distancia: { type: "distance", unit: "km", write: false, label: "Distância", mode: "day" },
  calorias: { type: "calories", unit: "kcal", write: false, label: "Calorias gastas", mode: "day" },
  sono: { type: "sleep", unit: "min", write: false, label: "Sono", mode: "sleep" },
  atividade: {
    type: "workouts",
    unit: "min",
    write: false,
    label: "Atividade física",
    mode: "workout",
  },
};
export const KINDS = Object.keys(HEALTH_KINDS) as VitalKind[];
/** O que é trocado hoje: só as medições que o Cuidar+ já tem nas telas (decisão do Daniel, 24/12/2026). */
export const ACTIVE_KINDS: VitalKind[] = [
  "pressao",
  "glicemia",
  "batimentos",
  "saturacao",
  "temperatura",
  "peso",
  "passos",
  "sono",
];
export const VITAL_LABEL = Object.fromEntries(
  KINDS.map((k) => [k, HEALTH_KINDS[k].label]),
) as Record<VitalKind, string>;

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}
export type Platform = "ios" | "android" | "web";
export function nativePlatform(): Platform {
  return isNativeApp() ? (Capacitor.getPlatform() as "ios" | "android") : "web";
}
export const originOf = (p: Platform): VitalReading["origem"] =>
  p === "ios" ? "apple_health" : "health_connect";
export const healthAppName = (p: Platform) => (p === "ios" ? "Apple Saúde" : "Health Connect");

export async function healthPlugin(): Promise<HealthPlugin> {
  const m = await import("@capgo/capacitor-health");
  // O plugin não pode ser devolvido direto por uma função async (parece uma promessa).
  const H = m.Health;
  return {
    isAvailable: () => H.isAvailable(),
    requestAuthorization: (o) => H.requestAuthorization(o),
    checkAuthorization: (o) => H.checkAuthorization(o),
    readSamples: (o) => H.readSamples(o),
    saveSample: (o) => H.saveSample(o),
    getPluginVersion: () => H.getPluginVersion(),
    openHealthConnectSettings: () => H.openHealthConnectSettings(),
    showPrivacyPolicy: () => H.showPrivacyPolicy(),
    queryWorkouts: (o) => H.queryWorkouts(o),
    queryAggregated: (o) => H.queryAggregated(o),
  };
}

export type HealthStatus = { available: boolean; reason?: string; platform: Platform };

export async function healthStatus(): Promise<HealthStatus> {
  if (!isNativeApp()) return { available: false, platform: "web", reason: "web" };
  // Apple Saúde congelada: exige conta paga da Apple. Para retomar, tirar esta linha.
  if (nativePlatform() === "ios") return { available: false, platform: "ios", reason: "congelada" };
  try {
    const r = await (await healthPlugin()).isAvailable();
    return {
      available: r.available,
      platform: nativePlatform(),
      ...(r.reason ? { reason: r.reason } : {}),
    };
  } catch (e) {
    return { available: false, platform: nativePlatform(), reason: String(e) };
  }
}

export async function openHealthSettings() {
  if (nativePlatform() !== "android") return;
  await (await healthPlugin()).openHealthConnectSettings();
}

/** Resumo de um dia inteiro (passos, batimentos do relógio, sono): não tem uma hora certa. */
export const isDaySummary = (r: Pick<VitalReading, "id_externo">) =>
  !!r.id_externo?.startsWith("dia:");
