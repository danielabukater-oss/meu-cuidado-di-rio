import { describe, expect, it } from "vitest";
import { actLine, actSummary, pastActs, upcomingActs, type Activity } from "@/lib/activities";
import { phoneFromContact } from "@/lib/contacts";

const NOW = new Date(2026, 11, 12, 10);
const at = (d: number, h: number) => new Date(2026, 11, d, h).toISOString();
const list: Activity[] = [
  { id: "1", kind: "caminhada", starts_at: at(10, 8), friend_name: "Ana" },
  { id: "2", kind: "caminhada", starts_at: at(11, 8) },
  { id: "3", kind: "cafe", starts_at: at(11, 15), friend_phone: "15999998888" },
  { id: "4", kind: "danca", starts_at: at(14, 19) },
  { id: "5", kind: "jogo", starts_at: at(1, 14) },
];

describe("exercício e amigos", () => {
  it("próximos e histórico por período e grupo", () => {
    expect(upcomingActs(list, NOW).map((a) => a.id)).toEqual(["4"]);
    expect(pastActs(list, NOW, 7, "tudo").map((a) => a.id)).toEqual(["3", "2", "1"]);
    expect(pastActs(list, NOW, 15, "encontro").map((a) => a.id)).toEqual(["3", "5"]);
    expect(pastActs(list, NOW, 7, "exercicio").map((a) => a.id)).toEqual(["2", "1"]);
  });
  it("resumo e linha", () => {
    const s = actSummary(pastActs(list, NOW, 7, "tudo"), 7);
    expect(s[0]).toBe("3 atividades nos últimos 7 dias: 2 exercícios e 1 encontro.");
    expect(s[1]).toBe("Exercício em 2 dias (média de 2 por semana).");
    expect(s).toContain("2 vezes com amigo ou familiar.");
    expect(actLine(list[0]!)).toEqual({
      day: "10/12",
      time: "08h00",
      title: "🚶 Caminhada",
      sub: "Exercício · com Ana",
    });
  });
  it("celular da agenda do celular", () => {
    expect(phoneFromContact("+55 (15) 99876-5432")).toBe("15998765432");
    expect(phoneFromContact("015 3222-1111")).toBe("1532221111");
    expect(phoneFromContact("99876-5432")).toBeNull();
  });
});
