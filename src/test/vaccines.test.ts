import { describe, expect, it } from "vitest";
import {
  ADULT,
  CHILD,
  PRIVATE_ADULT,
  PRIVATE_CHILD,
  voiceOptions,
  addMonths,
  ageMonths,
  bulkOf,
  codeFor,
  inDays,
  optionGroups,
  visits,
  schedule,
  split,
  type VaccineRow,
} from "@/lib/vaccines";
import { colOf, suggested } from "@/lib/vaccine-matrix";

const T = "2026-12-27";
const row = (code: string, status: "tomou" | "nao" = "tomou", taken_on: string | null = null) =>
  ({ id: code, code, name: code, dose: null, status, taken_on, place: null }) satisfies VaccineRow;
const all = (birth: string, rows: VaccineRow[] = []) =>
  schedule(birth, rows, T).groups.flatMap((g) => g.items);
const st = (birth: string, code: string, rows: VaccineRow[] = []) =>
  all(birth, rows).find((i) => i.code === code)?.state;
const rep = (birth: string, base: string, rows: VaccineRow[] = []) =>
  schedule(birth, rows, T).repeats.find((r) => r.base === base);

describe("calendário de vacinação", () => {
  it("idades do calendário oficial de 2026 (doses em meses)", () => {
    const at = (p: string) => CHILD.filter((d) => d.code.startsWith(p)).map((d) => d.at);
    expect(at("penta")).toEqual([2, 4, 6]);
    expect(at("vip")).toEqual([2, 4, 6, 15, 48]);
    expect(at("rota")).toEqual([2, 4]);
    expect(at("pneumo")).toEqual([2, 4, 12]);
    expect(at("menc")).toEqual([3, 5]);
    expect(at("acwy")).toEqual([12, 132]);
    expect(at("fa")).toEqual([9, 48]);
    expect(at("scr")).toEqual([12, 15]);
    expect(at("dtp")).toEqual([15, 48]);
    expect(at("var")).toEqual([15, 48]);
    expect(at("hepa")).toEqual([15]);
    expect(at("hpv")).toEqual([108]);
    expect(at("dengue")).toEqual([120, 123]);
    expect(new Set(CHILD.map((d) => d.code)).size).toBe(CHILD.length);
    expect(new Set(ADULT.map((d) => d.code)).size).toBe(ADULT.length);
  });

  it("idade em meses e soma de meses no fim do mês", () => {
    expect(ageMonths("2026-10-27", T)).toBe(2);
    expect(ageMonths("2026-10-28", T)).toBe(1);
    expect(ageMonths("2026-01-31", "2026-02-28")).toBe(1);
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2023-11-15", 48)).toBe("2027-11-15");
  });

  it("bebê de 2 meses: as de 2 meses faltam e as de 3 vêm depois", () => {
    const b = "2026-10-27";
    expect(st(b, "penta-1")).toBe("falta");
    expect(st(b, "menc-1")).toBe("proxima");
    expect(st(b, "hepb-0")).toBe("antes");
    expect(st(b, "penta-1", [row("penta-1")])).toBe("tomou");
    expect(st(b, "penta-1", [row("penta-1", "nao")])).toBe("nao");
  });

  it("criança de 3 anos: reforços dos 4 anos ainda vêm; rotavírus já é de antes", () => {
    const b = "2023-06-01";
    for (const c of ["vip-r2", "dtp-r2", "fa-2", "var-2"]) expect(st(b, c)).toBe("proxima");
    expect(st(b, "rota-1")).toBe("antes");
    expect(st(b, "hepa")).toBe("falta");
  });

  it("8 anos: o que a rotina não aplica mais é 'de antes', não 'falta'", () => {
    const b = "2018-05-01";
    expect(st(b, "penta-1")).toBe("antes");
    expect(st(b, "scr-1")).toBe("falta");
    expect(st(b, "hpv")).toBe("proxima");
    const s = split(schedule(b, [], T).groups);
    const bulk = bulkOf([...s.todo, ...s.before]).map((i) => i.code);
    expect(bulk).toContain("penta-1");
    expect(bulk).not.toContain("covid-1");
    expect(bulk).not.toContain("hpv");
    expect(rep(b, "gripe")).toBeUndefined();
  });

  it("cada dose fica em um lugar só", () => {
    const g = schedule("2018-05-01", [row("bcg"), row("hepb-0")], T).groups;
    const s = split(g);
    expect(s.todo.length + s.next.length + s.before.length + s.done.length).toBe(g.length);
    expect(s.done.map((x) => x.title)).toEqual(["Ao nascer"]);
  });

  it("dT: a cada 10 anos, contando da última", () => {
    expect(rep("1985-03-10", "dt")?.state).toBe("falta");
    const r = rep("1985-03-10", "dt", [row("dt@2020-05-10", "tomou", "2020-05-10")]);
    expect([r?.state, r?.due]).toEqual(["proxima", "2030-05-10"]);
    expect(rep("2018-05-01", "dt")).toBeUndefined();
    expect(rep("2013-03-01", "dt")?.state).toBe("proxima");
  });

  it("gripe todo ano: de 6 meses a 5 anos e de 60 em diante", () => {
    expect(rep("2023-06-01", "gripe")?.state).toBe("falta");
    expect(rep("2023-06-01", "gripe", [row("gripe@2026-04-10", "tomou", "2026-04-10")])?.due).toBe(
      "2027-04-10",
    );
    expect(rep("1985-03-10", "gripe")).toBeUndefined();
    expect(rep("1960-03-10", "gripe")?.state).toBe("falta");
    expect(rep("1960-03-10", "covid")?.state).toBe("falta");
  });

  it("adulto: tríplice viral com 1 dose depois dos 30 e nada de vacina de bebê", () => {
    const c = all("1985-03-10").map((i) => i.code);
    expect(c).toContain("scr-1");
    expect(c).not.toContain("scr-2");
    expect(c).not.toContain("bcg");
    expect(all("2000-01-01").map((i) => i.code)).toContain("scr-2");
    expect(all("1950-01-01").map((i) => i.code)).not.toContain("fa-1");
  });

  it("agendar: a idade manda na ordem; o que já tomou não aparece", () => {
    const g = optionGroups("2023-06-01", [row("hepa")], T);
    expect(g.map((x) => x.key)).toEqual(["agora", "proximas", "antes", "outras"]);
    const keys = (k: string) => g.find((x) => x.key === k)?.options.map((o) => o.key) ?? [];
    expect(keys("agora")).toContain("scr-1");
    expect(keys("agora")).toContain("rep-gripe");
    expect(keys("agora")).not.toContain("hepa");
    expect(keys("proximas")).toContain("vip-r2");
    expect(keys("outras")).toContain("outra-Meningocócica B");
    // Está na lista da idade: não repete em "outras".
    expect(keys("outras")).not.toContain("outra-Tríplice viral");
    expect(optionGroups(null, [], T).map((x) => x.key)).toEqual(["outras"]);
  });

  it("vacinas do mesmo dia, hora e lugar viram uma ida só", () => {
    const m = (code: string, due_on: string, place: string | null = null) => ({
      ...row(code),
      status: "marcada" as const,
      due_on,
      place,
    });
    const v = visits([
      m("vip-r2", "2027-06-02"),
      m("scr-1", "2027-01-05"),
      m("fa-2", "2027-06-02"),
    ]);
    expect(v.map((x) => [x.day, x.rows.length])).toEqual([
      ["2027-01-05", 1],
      ["2027-06-02", 2],
    ]);
    expect([inDays("2026-12-28", T), inDays("2027-01-05", T), inDays("2026-12-01", T)]).toEqual([
      "Amanhã",
      "Em 9 dias",
      "Já passou",
    ]);
  });

  it("marcada: não conta como pendente nem entra no 'Já tomou todas'", () => {
    const rows = [{ ...row("scr-1"), status: "marcada" as const, due_on: "2027-01-05" }];
    expect(st("2023-06-01", "scr-1", rows)).toBe("marcada");
    const s = split(schedule("2023-06-01", rows, T).groups);
    expect(bulkOf([...s.todo, ...s.before]).map((i) => i.code)).not.toContain("scr-1");
    expect(codeFor({ code: null, base: "gripe" }, null)).toBe("gripe@marcada");
    expect(codeFor({ code: null, base: "gripe" }, "2026-04-10")).toBe("gripe@2026-04-10");
  });
});

describe("caderneta privada (SBIm 2026/2027)", () => {
  const at = (p: string) => PRIVATE_CHILD.filter((d) => d.code.startsWith(p)).map((d) => d.at);
  it("idades das doses que mudam em relação ao SUS", () => {
    expect(at("pneumo-")).toEqual([2, 4, 6, 12]);
    expect(at("menb-")).toEqual([3, 5, 12]);
    expect([...at("menc-"), ...at("acwy-")]).toEqual([3, 5, 12, 60, 132]);
    expect(at("hepa")).toEqual([12, 18]);
    expect(at("var-")).toEqual([12, 15]);
    expect(at("dengue-")).toEqual([48, 51]);
    expect(at("hpv")).toEqual([108, 114]);
  });
  it("um código por dose, e duas doses da mesma vacina nunca caem na mesma coluna", () => {
    for (const list of [PRIVATE_CHILD, PRIVATE_ADULT]) {
      expect(new Set(list.map((d) => d.code)).size).toBe(list.length);
      const cells = list.map((d) => `${d.name}|${colOf(d.dose)}`);
      expect(new Set(cells).size).toBe(cells.length);
    }
  });
  it("anotou numa, vale na outra", () => {
    const rows = [row("menc-1"), row("hepa")];
    const got = schedule("2023-06-01", rows, T, "privada")
      .groups.flatMap((g) => g.items)
      .filter((i) => i.state === "tomou");
    expect(got.map((i) => [i.name, i.dose])).toEqual([
      ["Meningocócica ACWY ou C", "1ª dose"],
      ["Hepatite A", "1ª dose"],
    ]);
  });
  it("60 anos ou mais: zóster e pneumo são sugeridas; dengue e HPV não", () => {
    const s = schedule("1954-01-01", [], T, "privada");
    const names = suggested(s.groups, s.repeats, s.age).map((o) => o.name);
    expect(names).toEqual(expect.arrayContaining(["Gripe", "Herpes-zóster", "Pneumocócica 20"]));
    expect(names).not.toContain("Dengue");
    expect(names).not.toContain("HPV");
  });
  it("voz: só a caderneta privada dá código à meningocócica B", () => {
    const b = (cal: "sus" | "privada") =>
      voiceOptions("2023-06-01", [], T, cal)
        .filter((o) => o.name === "Meningocócica B")
        .map((o) => o.code);
    expect(b("sus")).toEqual([null]);
    expect(b("privada").sort()).toEqual(["menb-1", "menb-2", "menb-r"]);
  });
});
