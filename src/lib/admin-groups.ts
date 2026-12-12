// Gerência: agrupar usuários (situação ou mês de cadastro) para abrir e fechar por grupo.
export type UserGroupBy = "situacao" | "mes" | "nenhum";

type U = { blocked: boolean; lastSignIn: string | null; createdAt: string };

const MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

/** Situação de um usuário pelo último acesso. */
export function situation(u: U, now = Date.now()): string {
  if (u.blocked) return "Bloqueados";
  if (!u.lastSignIn) return "Nunca entraram";
  const d = (now - new Date(u.lastSignIn).getTime()) / 86400000;
  if (d <= 7) return "Ativos (últimos 7 dias)";
  if (d <= 30) return "Pouco uso (8 a 30 dias)";
  return "Parados (mais de 30 dias)";
}
const SIT_ORDER = [
  "Ativos (últimos 7 dias)",
  "Pouco uso (8 a 30 dias)",
  "Parados (mais de 30 dias)",
  "Nunca entraram",
  "Bloqueados",
];

export function groupUsers<T extends U>(list: T[], by: UserGroupBy, now = Date.now()) {
  if (by === "nenhum") return [{ key: "todos", title: "Todos", items: list }];
  const map = new Map<string, T[]>();
  for (const u of list) {
    let k: string;
    if (by === "situacao") k = situation(u, now);
    else {
      const d = new Date(u.createdAt);
      k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    }
    map.set(k, [...(map.get(k) ?? []), u]);
  }
  const keys = [...map.keys()].sort((a, b) =>
    by === "situacao" ? SIT_ORDER.indexOf(a) - SIT_ORDER.indexOf(b) : b.localeCompare(a),
  );
  return keys.map((k) => {
    const [y, m] = k.split("-");
    const title = by === "mes" ? `Cadastrados em ${MONTHS[Number(m) - 1] ?? ""} de ${y}` : k;
    return { key: k, title, items: map.get(k) ?? [] };
  });
}
