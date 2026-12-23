import { describe, expect, it } from "vitest";
import { medExtra, parseBox, withExtra, type BoxLine } from "@/lib/med-box";

const L = (...x: [string, number][]): BoxLine[] => x.map(([text, height]) => ({ text, height }));

describe("texto da caixa do remédio", () => {
  it("marca com princípio ativo", () =>
    expect(
      parseBox(
        L(
          ["ARADOIS", 90],
          ["losartana potássica", 40],
          ["50 mg", 60],
          ["30 comprimidos revestidos", 25],
          ["USO ORAL USO ADULTO", 20],
          ["VENDA SOB PRESCRIÇÃO MÉDICA", 18],
        ),
      ),
    ).toEqual({ name: "Aradois", ingredient: "Losartana potássica", dosage: "50 mg", stock: 30 }));
  it("genérico: o nome é o princípio ativo", () =>
    expect(
      parseBox(
        L(
          ["cloridrato de metformina", 70],
          ["850mg", 60],
          ["Medicamento Genérico Lei nº 9.787, de 1999", 20],
          ["EMS", 80],
          ["contém 60 comprimidos", 25],
        ),
      ),
    ).toEqual({
      name: "Cloridrato de metformina",
      ingredient: "Cloridrato de metformina",
      dosage: "850 mg",
      stock: 60,
    }));
  it("dose combinada e letra trocada por número", () => {
    expect(
      parseBox(L(["losartana potássica + hidroclorotiazida", 50], ["50 mg + 12,5 mg", 50])),
    ).toMatchObject({
      ingredient: "Losartana potássica + Hidroclorotiazida",
      dosage: "50 mg + 12,5 mg",
    });
    expect(parseBox(L(["Atenolol", 50], ["5O mg", 50])).dosage).toBe("50 mg");
    expect(parseBox(L(["Dipirona", 50], ["500 mg/ml", 50])).dosage).toBe("500 mg/ml");
  });
  it("letra errada na leitura", () =>
    expect(parseBox(L(["lvermectina", 60], ["6 mg", 40])).ingredient ?? "").toMatch(
      /^$|Ivermectina/,
    ));
  it("nada legível: não inventa", () => expect(parseBox(L(["xk ;; 22", 20]))).toEqual({}));
  it("observação e princípio ativo ficam com a frequência", () => {
    const f = withExtra({ type: "daily" }, { ativo: " Losartana ", obs: "depois de comer" });
    expect(f).toEqual({ type: "daily", ativo: "Losartana", obs: "depois de comer" });
    expect(medExtra(f)).toEqual({ ativo: "Losartana", obs: "depois de comer" });
    expect(withExtra(f, {})).toEqual({ type: "daily" });
  });
});
