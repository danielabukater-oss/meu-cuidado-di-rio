// Gerência do Cuidar+ (somente o administrador).
// Quem confere se é admin é a função "cuidar" no Supabase (supabase/functions/cuidar).
import { callServer } from "@/lib/server-call";

/** Quem chamou é administrador? O papel fica na tabela user_roles. */
export const ensureOwnerAdmin = () => callServer<{ admin: boolean }>("ensureOwnerAdmin");

export type AdminUser = {
  id: string;
  email: string | null;
  name: string | null;
  createdAt: string;
  lastSignIn: string | null;
  blocked: boolean;
  isAdmin: boolean;
  emergencyContact: boolean;
  /** Celular do próprio usuário (ficha do perfil). */
  phone: string | null;
  emergencyName: string | null;
  emergencyPhone: string | null;
  /** Pessoas extras da conta (filhos etc.). */
  people: { name: string; relation: string | null }[];
  /** Quantos registros a conta tem em cada parte. */
  counts: Record<UsageTable, number>;
  lastAction: string | null;
};

/** Tabelas de registros contadas na gerência. */
export const USAGE_TABLES = [
  "medications",
  "dose_logs",
  "symptom_logs",
  "vital_signs",
  "appointments",
  "activities",
  "emergency_contacts",
  "people",
] as const;
export type UsageTable = (typeof USAGE_TABLES)[number];

export const listUsers = () => callServer<AdminUser[]>("listUsers");

export const setUserBlocked = (a: { data: { userId: string; blocked: boolean } }) =>
  callServer<{ ok: boolean }>("setUserBlocked", a.data);

/** Gera um link de nova senha, que o admin manda pelo WhatsApp. */
export const resetUserPassword = (a: { data: { userId: string; redirectTo: string } }) =>
  callServer<{ link: string | null; email: string }>("resetUserPassword", a.data);

export type AdminOverview = {
  users: number;
  activeWeek: number;
  blocked: number;
  newReports: number;
  newErrors: number;
  sosToday: number;
};

export const adminOverview = () => callServer<AdminOverview>("adminOverview");

/** Últimas ações de um usuário (para abrir na ficha dele). */
export const userHistory = (a: { data: { userId: string } }) =>
  callServer<{ created_at: string; level: string; message: string; route: string | null }[]>(
    "userHistory",
    a.data,
  );

export type AdminUsage = {
  tables: { table: string; rows: number; mb: number }[];
  totalMb: number;
  /** Referências do plano gratuito (Supabase Free): banco 500 MB, 50.000 usuários ativos/mês. */
  limitMb: number;
  users: number;
  activeMonth: number;
  limitActive: number;
  daily: { day: string; newUsers: number; actions: number; sos: number; errors: number }[];
  topActions: { message: string; n: number }[];
};

export const adminUsage = () => callServer<AdminUsage>("adminUsage");
