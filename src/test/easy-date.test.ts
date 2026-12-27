import { describe, expect, it } from "vitest";
import { ageText, finishDate, fullDate, maskDate, toBr } from "@/lib/easy-date";

const T = "2026-12-27";
describe("Data escrita com números", () => {
  it("põe as barras sozinho", () => {
    expect(["0", "05", "050", "0503", "05032024", "5/3/2024", "2024-03-05"].map(maskDate)).toEqual([
      "0",
      "05",
      "05/0",
      "05/03",
      "05/03/2024",
      "05/03/2024",
      "05/03/2024",
    ]);
  });
  it("só aceita dia que existe", () => {
    expect(fullDate("29/02/2024")).toBe("2024-02-29");
    expect(fullDate("29/02/2025")).toBeNull();
    expect(fullDate("31/04/2024")).toBeNull();
    expect(fullDate("05/03/20")).toBeNull();
    expect(toBr("2024-03-05")).toBe("05/03/2024");
  });
  it("completa o ano", () => {
    expect(finishDate("05/01", "future", T)).toBe("2027-01-05");
    expect(finishDate("28/12", "past", T)).toBe("2025-12-28");
    expect(finishDate("05/01", "any", T)).toBe("2027-01-05");
    expect(finishDate("20/12", "any", T)).toBe("2026-12-20");
    expect(finishDate("10/03/85", "past", T)).toBe("1985-03-10");
    expect(finishDate("05/03/24", "past", T)).toBe("2024-03-05");
    expect(finishDate("05", "any", T)).toBeNull();
    expect(finishDate("45/03", "any", T)).toBeNull();
  });
  it("diz a idade no dia", () => {
    expect(ageText("2023-06-01", "2023-06-01")).toBe("ao nascer");
    expect(ageText("2023-06-01", "2024-03-05")).toBe("9 meses");
    expect(ageText("2023-06-01", "2026-06-01")).toBe("3 anos");
    expect(ageText("2023-06-01", "2020-01-01")).toBe("");
  });
});
