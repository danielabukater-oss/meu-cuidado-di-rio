import { describe, expect, it } from "vitest";
import { evaluate, examSummary, parseExamText, parseNumber } from "@/lib/exams";

const LAUDO = `LABORATÓRIO EXEMPLO
GLICOSE ............................: 112 mg/dL     Valor de referência: 70 a 99 mg/dL
HEMOGLOBINA GLICADA (HbA1c): 6,1 %
COLESTEROL TOTAL: 215 mg/dL
HDL-COLESTEROL: 38 mg/dL
LDL-COLESTEROL: 140 mg/dL
TRIGLICÉRIDES: 160 mg/dL
HEMOGLOBINA: 11,2 g/dL
LEUCÓCITOS: 6.800 /mm3
PLAQUETAS: 250 mil/mm3
CREATININA: 1,0 mg/dL
TSH ULTRASSENSÍVEL: 5,2 µUI/mL
VITAMINA D (25-OH): 24 ng/mL
POTÁSSIO: 4,2 mEq/L`;

describe("entender meus exames", () => {
  it("números no formato brasileiro", () => {
    expect(parseNumber("13,5")).toBe(13.5);
    expect(parseNumber("4.500")).toBe(4500);
    expect(parseNumber("250.000")).toBe(250000);
  });
  it("acha os valores no laudo", () => {
    const f = Object.fromEntries(parseExamText(LAUDO).map((x) => [x.key, x.value]));
    expect(f).toMatchObject({
      glicose: 112,
      hba1c: 6.1,
      colesterol: 215,
      hdl: 38,
      ldl: 140,
      triglicerides: 160,
      hemoglobina: 11.2,
      leucocitos: 6800,
      plaquetas: 250000,
      creatinina: 1,
      tsh: 5.2,
      vitd: 24,
      potassio: 4.2,
    });
  });
  it("compara com a referência por idade e sexo e resume", () => {
    const rows = evaluate(parseExamText(LAUDO), "F", 72);
    const st = Object.fromEntries(rows.map((r) => [r.key, r.status]));
    expect(st).toMatchObject({
      glicose: "atencao",
      hba1c: "atencao",
      hdl: "baixo",
      hemoglobina: "baixo",
      creatinina: "normal",
      tsh: "normal", // acima de 70 anos vai até 6,0
      vitd: "baixo", // 60+ : 30 a 60
      potassio: "normal",
    });
    expect(evaluate([{ key: "tsh", value: 5.2 }], "F", 50)[0]!.status).toBe("alto");
    expect(evaluate([{ key: "hemoglobina", value: 12.5 }], "M", 60)[0]!.status).toBe("baixo");
    const s = examSummary(rows);
    expect(s[0]).toMatch(/13 exame\(s\) lido\(s\)/);
    expect(s.at(-1)).toMatch(/próxima consulta/);
  });
});
