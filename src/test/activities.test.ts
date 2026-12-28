import { describe, expect, it } from "vitest";
import {
  ACTS,
  actOf,
  doneDays,
  monthWeeks,
  actLine,
  actStatus,
  actSummary,
  googleEventLink,
  nextDays,
  parseActPlace,
  pastActs,
  pendingActs,
  serializeActPlace,
  upcomingActs,
  type Activity,
} from "@/lib/activities";
import { phoneFromContact } from "@/lib/contacts";

const NOW = new Date(2026, 11, 12, 10);
const at = (d: number, h: number) => new Date(2026, 11, d, h).toISOString();
const done = (min: number, feel: string[] = []) =>
  serializeActPlace({ place: "", after: { done: true, minutes: min, feel, at: "x" } });
const list: Activity[] = [
  { id: "1", kind: "caminhada", starts_at: at(10, 8), friend_name: "Ana", place: done(30) },
  { id: "2", kind: "academia", starts_at: at(11, 8), place: done(45, ["Falta de ar"]) },
  { id: "3", kind: "cafe", starts_at: at(11, 15), friend_phone: "15999998888" },
  { id: "4", kind: "danca", starts_at: at(14, 19), place: "Clube" },
  {
    id: "5",
    kind: "jogo",
    starts_at: at(1, 14),
    place: serializeActPlace({ place: "", after: { done: false, at: "x" } }),
  },
];

const WEEK = { from: "2026-12-06", to: "2026-12-12" };

describe("exercício (como consultas)", () => {
  it("situação: marcado, falta dizer como foi, feito e não feito", () => {
    expect(list.map((a) => actStatus(a, NOW))).toEqual([
      "feito",
      "feito",
      "pendente",
      "proximo",
      "nao_feito",
    ]);
    expect(upcomingActs(list, NOW).map((a) => a.id)).toEqual(["4"]);
    // Encontro antigo não cobra mais "como foi".
    expect(pendingActs(list, NOW)).toEqual([]);
    const gym = { ...list[2]!, kind: "academia" };
    expect(pendingActs([gym], NOW)).toEqual([gym]);
    expect(pastActs(list, NOW, WEEK).map((a) => a.id)).toEqual(["3", "2", "1"]);
    expect(pastActs(list, NOW, { ...WEEK, kind: "academia" }).map((a) => a.id)).toEqual(["2"]);
    expect(pastActs(list, NOW, { ...WEEK, intensity: "forte" })).toEqual([]);
    expect([...doneDays(list, NOW)]).toEqual([
      ["2026-12-10", 30],
      ["2026-12-11", 45],
    ]);
  });
  it("só exercícios para escolher; os antigos continuam com nome", () => {
    const ks = ACTS.map((a) => a.k);
    expect(new Set(ks).size).toBe(ks.length);
    for (const k of [
      "cafe",
      "missa",
      "jogo",
      "passeio",
      "ergometrica",
      "trilha",
      "escada",
      "equilibrio",
    ])
      expect(ks).not.toContain(k);
    for (const k of ["academia", "yoga", "natacao", "taichi"]) expect(ks).toContain(k);
    expect(actOf("missa").t).toBe("Missa / Culto");
    expect(actOf("trilha")).toMatchObject({ t: "Trilha", g: "exercicio" });
    expect(actOf("remo")).toMatchObject({ t: "Remo", g: "exercicio" });
  });
  it("calendário do mês", () => {
    const w = monthWeeks("2026-12");
    expect(w[0]).toEqual([
      null,
      null,
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
    ]);
    expect(w.flat().filter(Boolean)).toHaveLength(31);
  });
  it("lugar antigo continua sendo lido", () => {
    expect(parseActPlace("Clube")).toEqual({ place: "Clube" });
    expect(parseActPlace(list[0]!.place).after?.minutes).toBe(30);
  });
  it("resumo e linha", () => {
    const s = actSummary(pastActs(list, NOW, WEEK), 7, NOW);
    expect(s[0]).toBe("3 exercícios em 7 dias: 2 feitos, 1 sem dizer como foi.");
    expect(s[1]).toBe(
      "Fez em 2 dias, 75 minutos no total (média de 75 min por semana; a OMS sugere 150).",
    );
    expect(s).toContain("Atenção: Falta de ar (1x). Conte ao médico.");
    expect(actLine(list[0]!, NOW)).toMatchObject({
      day: "10/12",
      time: "08h00",
      title: "🚶 Caminhada",
      sub: "Feito · 30 min · com Ana",
    });
  });
  it("dias fáceis e link do Google Agenda", () => {
    const d = nextDays(NOW, 3);
    expect(d.map((x) => x.label)).toEqual(["Hoje", "Amanhã", "Seg"]);
    const u = new URL(googleEventLink("Cuidar+: Caminhada", new Date(2026, 11, 14, 7, 30), 60));
    expect(u.searchParams.get("dates")).toBe("20261214T073000/20261214T083000");
  });
  it("celular da agenda do celular", () => {
    expect(phoneFromContact("+55 (15) 99876-5432")).toBe("15998765432");
    expect(phoneFromContact("99876-5432")).toBeNull();
  });
});
