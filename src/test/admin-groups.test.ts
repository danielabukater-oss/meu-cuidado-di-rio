import { describe, expect, it } from "vitest";
import { groupUsers, situation } from "@/lib/admin-groups";

const NOW = new Date("2026-12-12T12:00:00Z").getTime();
const u = (id: string, last: string | null, created: string, blocked = false) => ({
  id,
  lastSignIn: last,
  createdAt: created,
  blocked,
});
const list = [
  u("a", "2026-12-11T10:00:00Z", "2026-12-01T10:00:00Z"),
  u("b", "2026-11-25T10:00:00Z", "2026-11-10T10:00:00Z"),
  u("c", null, "2026-11-05T10:00:00Z"),
  u("d", "2026-12-10T10:00:00Z", "2026-10-01T10:00:00Z", true),
];

describe("gerência: grupos de usuários", () => {
  it("situação pelo último acesso", () => {
    expect(list.map((x) => situation(x, NOW))).toEqual([
      "Ativos (últimos 7 dias)",
      "Pouco uso (8 a 30 dias)",
      "Nunca entraram",
      "Bloqueados",
    ]);
  });
  it("agrupa por situação e por mês de cadastro", () => {
    expect(groupUsers(list, "situacao", NOW).map((g) => `${g.title}:${g.items.length}`)).toEqual([
      "Ativos (últimos 7 dias):1",
      "Pouco uso (8 a 30 dias):1",
      "Nunca entraram:1",
      "Bloqueados:1",
    ]);
    expect(groupUsers(list, "mes", NOW).map((g) => g.title)).toEqual([
      "Cadastrados em dezembro de 2026",
      "Cadastrados em novembro de 2026",
      "Cadastrados em outubro de 2026",
    ]);
    expect(groupUsers(list, "nenhum", NOW)[0]!.items).toHaveLength(4);
  });
});
