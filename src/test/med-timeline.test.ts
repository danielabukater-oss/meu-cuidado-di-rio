import { describe, expect, it } from "vitest";
import type { DoseEntry } from "@/lib/med-doses";
import { timeline } from "@/lib/med-timeline";

const d = (medId: string, date: string, state: string, extra = {}) =>
  ({ medId, name: medId, dosage: "1 mg", date, state, ...extra }) as unknown as DoseEntry;

describe("gráfico do histórico de remédios", () => {
  it("um quadradinho por dia, com tudo, parte, nada e sem dose", () => {
    const t = timeline(
      [
        d("a", "2026-12-01", "taken"),
        d("a", "2026-12-02", "taken"),
        d("a", "2026-12-02", "skipped"),
        d("a", "2026-12-03", "missed"),
        d("a", "2026-12-05", "pending"),
      ],
      "2026-12-01",
      "2026-12-05",
    );
    expect(t.step).toBe(1);
    expect(t.rows[0]!.cells.map((c) => c.kind)).toEqual(["all", "part", "none", "empty", "open"]);
    // Dose de hoje ainda aberta não conta como falta.
    expect([t.rows[0]!.taken, t.rows[0]!.total]).toEqual([2, 4]);
  });
  it("só quando precisar: mostra quantas vezes tomou", () => {
    const x = { asNeeded: true };
    const t = timeline(
      [d("i", "2026-12-02", "taken", x), d("i", "2026-12-02", "taken", x)],
      "2026-12-01",
      "2026-12-03",
    );
    expect(t.rows[0]).toMatchObject({ asNeeded: true, taken: 2 });
    expect(t.rows[0]!.cells.map((c) => c.taken)).toEqual([0, 2, 0]);
  });
  it("período longo vira semana e depois mês, terminando no último dia", () => {
    const one = [d("a", "2026-12-23", "taken")];
    const w = timeline(one, "2026-09-25", "2026-12-23");
    expect([w.step, w.rows[0]!.cells.length, w.rows[0]!.cells.at(-1)!.from]).toEqual([
      7,
      13,
      "2026-12-17",
    ]);
    expect(timeline(one, "2026-01-01", "2026-12-23").step).toBe(30);
  });
});
