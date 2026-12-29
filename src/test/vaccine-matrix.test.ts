import { describe, expect, it } from "vitest";
import {
  NO_LINE,
  lineError,
  lineOf,
  linesTotal,
  matrix,
  repeatOption,
  rowToSave,
  suggested,
} from "@/lib/vaccine-matrix";
import { schedule, type VaccineRow } from "@/lib/vaccines";

const hoje = "2026-12-29";
const birth = "2022-10-01"; // 4 anos
const row = (code: string, status: VaccineRow["status"], x: Partial<VaccineRow> = {}) =>
  ({
    id: code,
    code,
    name: code,
    dose: null,
    status,
    taken_on: null,
    place: null,
    ...x,
  }) as VaccineRow;

const montar = (rows: VaccineRow[], b = birth) => {
  const s = schedule(b, rows, hoje);
  return { ...s, ...matrix(s.groups, s.age) };
};
const linha = (m: ReturnType<typeof montar>, short: string) =>
  m.rows.find((r) => r.short === short)!.cells.map((c) => c?.text ?? "");

describe("caderneta em matriz", () => {
  it("cada dose do calendário cai numa coluna só, sem perder nenhuma", () => {
    for (const b of [birth, "2026-10-01", "2015-01-01", "1980-01-01"]) {
      const m = montar([], b);
      const n = m.rows.reduce((t, r) => t + r.cells.filter(Boolean).length, 0);
      expect(n).toBe(m.groups.reduce((t, g) => t + g.items.length, 0));
    }
  });
  it("tomou, marcada, da idade, sem anotação e próxima", () => {
    const m = montar([
      row("dtp-r1", "tomou"),
      row("var-2", "marcada", { due_on: "2027-01-04" }),
      row("scr-2", "nao"),
    ]);
    expect(linha(m, "DTP")).toEqual(["", "", "", "✓", "Agora"]);
    expect(linha(m, "Catapora")).toEqual(["?", "04/01", "", "", ""]);
    expect(linha(m, "Tríplice viral")).toEqual(["?", "Falta", "", "", ""]);
    expect(linha(m, "HPV")[0]).toBe("9 a");
    expect(linha(m, "Meningo ACWY")).toEqual(["", "", "", "?", "11 a"]);
    const s = suggested(m.groups, m.repeats, m.age).map((o) => o.key);
    expect(s).toEqual(expect.arrayContaining(["rep-gripe", "dtp-r2", "vip-r2", "fa-2", "scr-2"]));
    expect(s).not.toContain("var-2");
    expect(s).not.toContain("var-1");
  });
  it("adulto: tabela curta, sem as colunas de reforço", () =>
    expect(montar([], "1980-01-01").cols).toEqual([0, 1, 2]));
});

describe("registrar uma a uma", () => {
  const m = montar([]);
  const [gripe] = m.repeats.map(repeatOption);
  const dtp = suggested(m.groups, [], m.age).find((o) => o.key === "dtp-r2")!;
  const todas = { day: "2026-12-28", time: "09:00", place: "Posto" };

  it("a linha vale mais que o igual para todas", () => {
    expect(lineOf(undefined, todas)).toEqual({ day: "2026-12-28", place: "Posto", price: "" });
    const l = lineOf({ day: "2026-12-15", place: "Clínica Sol", price: "180,00" }, todas);
    expect(rowToSave(dtp, l, "tomou", "09:00")).toMatchObject({
      code: "dtp-r2",
      status: "tomou",
      taken_on: "2026-12-15",
      place: "Clínica Sol",
      paid: true,
      price: 180,
      due_on: null,
      due_time: null,
    });
    expect(linesTotal([l, { ...NO_LINE, price: "20" }, NO_LINE])).toBe(200);
  });
  it("vazio não vira de graça; marcada não leva valor; gripe guarda o dia no código", () => {
    expect(rowToSave(dtp, NO_LINE, "tomou", "")).toMatchObject({
      paid: null,
      price: null,
      taken_on: null,
    });
    expect(rowToSave(dtp, { ...NO_LINE, price: "0" }, "tomou", "")).toMatchObject({
      paid: false,
      price: null,
    });
    expect(
      rowToSave(dtp, { ...NO_LINE, day: "2027-01-04", price: "50" }, "vai", "09:00"),
    ).toMatchObject({
      status: "marcada",
      due_on: "2027-01-04",
      due_time: "09:00",
      price: null,
      paid: null,
    });
    expect(rowToSave(gripe!, { ...NO_LINE, day: hoje }, "tomou", "").code).toBe(`gripe@${hoje}`);
    expect(rowToSave(gripe!, { ...NO_LINE, day: "2027-01-04" }, "vai", "").code).toBe(
      "gripe@marcada",
    );
  });
  it("diz qual vacina tem problema", () => {
    const e = (o: typeof dtp, x: Partial<typeof NO_LINE>, mode: "tomou" | "vai" = "tomou") =>
      lineError(o, { ...NO_LINE, ...x }, mode, hoje, birth);
    expect(e(dtp, {})).toBeNull();
    expect(e(gripe!, {})).toMatch(/^Gripe: diga o dia/);
    expect(e(dtp, { day: "2027-01-01" })).toMatch(/ainda não chegou/);
    expect(e(dtp, { day: "2020-01-01" })).toMatch(/antes do nascimento/);
    expect(e(dtp, { price: "abc" })).toMatch(/confira o valor/);
    expect(e(dtp, {}, "vai")).toMatch(/escolha o dia/);
    expect(e(dtp, { day: "2026-12-01" }, "vai")).toMatch(/já passou/);
  });
});
