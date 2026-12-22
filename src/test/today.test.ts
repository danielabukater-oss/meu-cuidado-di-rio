import { describe, expect, it } from "vitest";
import { whenLabel } from "@/lib/today";

describe("quando (tela Início)", () => {
  // 22h30: depois das 21h o dia em UTC já é outro; o app tem de usar o dia do celular.
  const now = new Date(2026, 11, 22, 22, 30);
  const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).toISOString();
  it("hoje e amanhã pelo dia do celular", () => {
    expect(whenLabel(at(22, 23), now)).toBe("hoje às 23h00");
    expect(whenLabel(at(23, 8, 30), now)).toBe("amanhã às 08h30");
  });
  it("outros dias mostram a data", () => {
    expect(whenLabel(at(25, 9), now)).toMatch(/25.*dez.*09h00/);
  });
});
