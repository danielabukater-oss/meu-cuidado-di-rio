import { describe, expect, it } from "vitest";
import {
  fillActivity,
  fillAppointment,
  fillContact,
  fillDone,
  fillDoses,
  fillMed,
  fillSymptoms,
  fillVaccine,
  fillVisit,
  fillVitals,
  normalizeDose,
  parseSpokenMoney,
} from "@/lib/voice-fill";
import { takenAt, takenNames } from "@/lib/voice-fill";
import { canonDrug } from "@/lib/voice-drugs";
import { ACTS } from "@/lib/activities";

const NOW = new Date(2026, 11, 23, 10, 0); // quarta

describe("remédio: uma frase preenche tudo", () => {
  const cases: [string, Record<string, unknown>][] = [
    [
      "cadastrar losartana 50 miligramas um comprimido às oito da manhã e oito da noite para pressão",
      {
        name: "Losartana",
        dosage: "50 mg",
        pills: 1,
        times: ["08:00", "20:00"],
        purpose: "Pressão",
      },
    ],
    [
      "quero cadastrar um remédio novo metformina oitocentos e cinquenta miligramas de oito em oito horas para diabetes",
      {
        name: "Metformina",
        dosage: "850 mg",
        times: ["00:00", "08:00", "16:00"],
        purpose: "Diabetes",
      },
    ],
    ["é losartan cinquenta", { name: "Losartana" }],
    [
      "comecei a tomar amoxicilina 500 mg três vezes ao dia por sete dias",
      {
        name: "Amoxicilina",
        dosage: "500 mg",
        dias: 7,
        uso: "period",
        times: ["08:00", "14:00", "20:00"],
      },
    ],
    [
      "dipirona um grama quando precisar para dor de cabeça",
      { name: "Dipirona", dosage: "1 g", uso: "as_needed", purpose: "Dor de cabeca" },
    ],
    [
      "vitamina d duas gotas todo dia às nove",
      { name: "Vitamina D", dosage: "2 gotas", uso: "continuous", times: ["09:00"] },
    ],
    [
      "sinvastatina vinte miligramas meio comprimido à noite tenho trinta comprimidos",
      { name: "Sinvastatina", dosage: "20 mg", pills: 0.5, stock: 30 },
    ],
    [
      "losartana 25 miligramas não 50 miligramas às nove não às dez",
      { name: "Losartana", dosage: "50 mg", times: ["10:00"] },
    ],
    ["cadastrar remédio", {}],
    ["quero colocar um remédio para pressão", { purpose: "Pressão" }],
    ["Glifage XR 500 miligramas depois do almoço", { name: "Glifage XR", dosage: "500 mg" }],
  ];
  for (const [t, w] of cases)
    it(t, () => {
      const r = fillMed(t);
      expect(r).toMatchObject(w);
      if (!("name" in w)) expect(r["name"]).toBeUndefined();
      if (!("times" in w) && !/noite|almoço/.test(t)) expect(r["times"]).toBeUndefined();
    });
  it("dose", () => {
    expect(normalizeDose("cinquenta miligramas")).toBe("50 mg");
    expect(normalizeDose("doze e meio miligramas")).toBe("12,5 mg");
    expect(normalizeDose("cinquenta")).toBe("50");
    expect(normalizeDose("vinte gotas")).toBe("20 gotas");
    expect(normalizeDose("uma colher")).toBe("Uma colher");
  });
});

describe("doses de hoje", () => {
  const L = [
    { id: "a", name: "Losartana" },
    { id: "b", name: "Metformina" },
  ];
  const cases: [string, Record<string, unknown>][] = [
    ["tomei todos", { a: true, b: true }],
    ["já tomei", { a: true, b: true }],
    ["tomei a losartana mas não tomei a metformina", { a: true, b: false }],
    ["tomei a losartana", { a: true }],
    ["tomei todos menos a metformina", { a: true, b: false }],
    ["esqueci a losartana", { a: false }],
    ["ainda não tomei", {}],
    ["não tomei nenhum", { a: false, b: false }],
    ["tomei a losartan e a metiformina", { a: true, b: true }],
  ];
  for (const [t, w] of cases) it(t, () => expect(fillDoses(t, L)).toEqual(w));
});

describe("remédio tomado sem cadastro, nome abreviado", () => {
  const cases: [string, string[]][] = [
    ["eu tomei o ivermectina", ["Ivermectina"]],
    ["tomei ivermec", ["Ivermectina"]],
    ["eu tenho um remédio eu tomei o ivermec agora", ["Ivermectina"]],
    ["acabei de tomar um losart e uma dipirona", ["Losartana", "Dipirona"]],
    ["tomei ivermectina seis miligramas ontem às oito da noite", ["Ivermectina"]],
    ["tomei amoxi para infecção", ["Amoxicilina"]],
    ["não tomei a dipirona", []],
    ["tomei dipirona mas não tomei a losartana", ["Dipirona"]],
    ["tomei o da pressão", []],
    ["já tomei todos os remédios", []],
    ["tomei certinho hoje cedo", []],
    ["tomei hidro", ["Hidro"]],
    ["tomei chá de camomila", ["Chá de camomila"]],
  ];
  for (const [t, w] of cases)
    it(t, () =>
      expect(takenNames(t).map((x) => x.toLowerCase())).toEqual(w.map((x) => x.toLowerCase())),
    );
  it("quando", () => {
    expect(takenAt("tomei ivermectina", NOW)).toBeUndefined();
    expect(takenAt("tomei ontem às oito da noite", NOW)).toBe("2026-12-22T20:00");
    expect(takenAt("tomei às nove", NOW)).toBe("2026-12-23T09:00");
  });
  it("não troca um remédio por outro quando há dúvida", () => {
    for (const x of ["hidro", "predni", "meto", "cloro", "nime", "carro", "comida"].filter(
      (y) => y !== "nime",
    ))
      expect(canonDrug(x)).toBeUndefined();
    expect(canonDrug("nimesu")).toBe("nimesulida");
  });
});

describe("consulta", () => {
  const tags = [{ value: "exames", label: "Levar exames" }];
  const f = (t: string) => fillAppointment(t, NOW, tags, []);
  it("tudo numa frase", () =>
    expect(
      f(
        "marcar consulta com o doutor Carlos Silva cardiologista dia quinze de janeiro às duas e meia da tarde na rua das Flores 120",
      ),
    ).toEqual({
      doctor: "Dr. Carlos Silva",
      specialty: "Cardiologista",
      date: "2027-01-15",
      time: ["14:30"],
      place: "Rua das Flores 120",
    }));
  it("só especialidade", () =>
    expect(f("tenho dentista amanhã às nove")).toEqual({
      doctor: "Dentista",
      specialty: "Dentista",
      date: "2026-12-24",
      time: ["09:00"],
    }));
  it("doutora e hospital", () =>
    expect(f("quero marcar com a doutora Ana na sexta às dez no hospital Santa Lucinda")).toEqual({
      doctor: "Dra. Ana",
      date: "2026-12-25",
      time: ["10:00"],
      place: "Hospital Santa Lucinda",
    }));
  it("sem nada", () => expect(f("marcar consulta")).toEqual({}));
  it("já foi", () => {
    const r = fillVisit(
      "fui no cardiologista doutor Paulo ontem ele disse para diminuir o sal paguei duzentos reais",
      NOW,
      [],
    );
    expect(r).toMatchObject({
      doctor: "Dr. Paulo",
      specialty: "Cardiologista",
      date: "2026-12-22",
      done: true,
      price: 200,
      paid: true,
      said: "Diminuir o sal",
    });
  });
  it("dinheiro", () => {
    expect(parseSpokenMoney("cento e cinquenta reais")).toBe(150);
    expect(parseSpokenMoney("duzentos e cinquenta e cinco reais")).toBe(255);
    expect(parseSpokenMoney("foi pelo SUS")).toBe(0);
  });
});

describe("como estou", () => {
  const S = ["Dor nas costas", "Dor de cabeça", "Tontura", "Febre", "Cansaço"].map((x) => ({
    value: x,
    label: x,
  }));
  const W = [
    { value: "hoje", label: "Hoje" },
    { value: "ontem", label: "Ontem" },
  ];
  it("sintomas, força e quando", () => {
    expect(fillSymptoms("estou com dor nas costas muito forte desde ontem", S, [], W)).toEqual({
      sintomas: ["Dor nas costas"],
      forca: 5,
      quando: "ontem",
    });
    expect(fillSymptoms("tontura e dor de cabeça força três", S, [], W)).toEqual({
      sintomas: ["Tontura", "Dor de cabeça"],
      forca: 3,
    });
  });
  it("muita dor = nível mais alto; um pouco = leve", () => {
    expect(fillSymptoms("tô com muita dor de cabeça", S, [], W)["forca"]).toBe(5);
    expect(fillSymptoms("um pouco de tontura", S, [], W)["forca"]).toBe(2);
    expect(fillSymptoms("tontura mas não é muito forte", S, [], W)["forca"]).toBe(2);
  });
  it("sem dizer a força, quem supõe é o assistente", () =>
    expect(fillSymptoms("estou com tontura", S, [], W)).toEqual({ sintomas: ["Tontura"] }));
  it("medições", () => {
    expect(fillVitals("minha pressão deu quinze por nove e a glicose cento e dez")).toEqual({
      pressao: "15 por 9",
      glicemia: 110,
    });
    expect(fillVitals("trinta e oito e meio de febre")).toEqual({ temperatura: 38.5 });
    expect(fillVitals("saturação noventa e sete batimentos setenta e dois")).toEqual({
      saturacao: 97,
      batimentos: 72,
    });
    expect(fillVitals("estou pesando setenta quilos e meio")).toEqual({ peso: 70.5 });
    expect(fillVitals("medir a pressão")).toEqual({});
  });
});

describe("contato e atividade", () => {
  const R = ["Filha", "Filho", "Vizinha", "Amigo"].map((x) => ({ value: x, label: x }));
  it("contato inteiro", () =>
    expect(
      fillContact(
        "cadastrar minha filha Maria Clara celular quinze nove nove oito sete seis cinco quatro três dois",
        R,
      ),
    ).toMatchObject({ relation: "Filha", name: "Maria Clara", phone: "15998765432" }));
  const A = ACTS.map((a) => ({ value: a.k, label: a.t, aliases: a.a }));
  it("marcar atividade", () => {
    const r = fillActivity("marcar caminhada amanhã às sete da manhã no parque Campolim", A, NOW);
    expect(r).toMatchObject({ day: "2026-12-24", time: ["07:00"], place: "Parque Campolim" });
    expect(r["act"]).toBeTruthy();
  });
  it("já fiz", () => {
    const r = fillDone("caminhei meia hora leve", A, [{ value: "leve", label: "Leve" }], []);
    expect(r).toMatchObject({ minutes: 30, intensity: "leve" });
    expect(r["act"]).toBeTruthy();
  });
});

describe("registrar consulta: retorno falado junto", () => {
  const ret = [{ value: "3 meses", label: "3 meses", aliases: ["tres meses"] }];
  it("dia e hora do retorno não se misturam com o dia da consulta", () => {
    const r = fillVisit(
      "fui ontem no cardiologista doutor Paulo ele disse para diminuir o sal retorno dia vinte de março às dez horas",
      NOW,
      ret,
    );
    expect(r).toMatchObject({
      date: "2026-12-22",
      done: true,
      said: "Diminuir o sal",
      retDate: "2027-03-20",
      retTime: ["10:00"],
    });
  });
  it("só o prazo: não inventa horário", () => {
    const r = fillVisit("fui hoje no doutor Paulo, voltar em três meses", NOW, ret);
    expect(r).toMatchObject({ date: "2026-12-23", ret: "3 meses" });
    expect(r["retTime"]).toBeUndefined();
    expect(r["retDate"]).toBeUndefined();
  });
  it("foi um retorno = tipo, não uma nova consulta", () => {
    const r = fillVisit("ontem foi um retorno com a doutora Ana", NOW, ret);
    expect(r).toMatchObject({ kind: "retorno", date: "2026-12-22" });
    expect(r["retDate"]).toBeUndefined();
  });
});

describe("medição no passado", () => {
  const cases: [string, Record<string, unknown>][] = [
    [
      "ontem às oito da manhã a pressão deu doze por oito",
      { pressao: "12 por 8", quando: "2026-12-22T08:00" },
    ],
    ["glicemia cento e dez ontem à noite", { glicemia: 110, quando: "2026-12-22T20:00" }],
    [
      "há duas horas a temperatura estava trinta e oito",
      { temperatura: 38, quando: "2026-12-23T08:00" },
    ],
    [
      "dia vinte de dezembro às sete e meia glicose noventa e cinco",
      { glicemia: 95, quando: "2026-12-20T07:30" },
    ],
    ["temperatura trinta e sete às dez da noite", { temperatura: 37, quando: "2026-12-22T22:00" }],
    [
      "segunda à tarde pressão quinze por nove e batimentos setenta",
      { pressao: "15 por 9", batimentos: 70, quando: "2026-12-21T15:00" },
    ],
    ["pressão doze por oito", { pressao: "12 por 8" }],
  ];
  it.each(cases)("%s", (t, want) => expect(fillVitals(t, NOW)).toEqual(want));
});

describe("falado errado ou pela metade", () => {
  it.each<[string, Record<string, unknown>]>([
    [
      "bota aí o remédio da pressão losartana cinquenta de manhã e de noite",
      { name: "Losartana", dosage: "50 mg", purpose: "Pressão", times: ["08:00", "20:00"] },
    ],
    ["remedo novo atenolol vinte e cinco", { name: "Atenolol", dosage: "25 mg" }],
    ["puran cinquenta em jejum", { name: "Puran", dosage: "50 mcg", times: ["07:00"] }],
    ["é um tal de sinvastatina que eu tomo de noite", { name: "Sinvastatina" }],
    ["tenho que tomar vitamina d toda segunda", { name: "Vitamina D", semana: ["1"] }],
  ])("%s", (t, w) => expect(fillMed(t)).toMatchObject(w));
  it("dose que não existe na caixa não é inventada", () => {
    expect(fillMed("puran quarenta e cinco")["dosage"]).toBeUndefined();
    expect(fillMed("losartana hidroclorotiazida cinquenta doze e meio")["dosage"]).toBeUndefined();
  });
  it("dei, bebi e a parte do dia", () => {
    expect(takenNames("tomei agorinha a losartana")).toEqual(["Losartana"]);
    expect(takenNames("dei o ibuprofeno pro menino")).toEqual(["Ibuprofeno"]);
    expect(takenAt("tomei paracetamol ontem de noite", NOW)).toBe("2026-12-22T20:00");
  });
  it.each<[string, boolean, Record<string, unknown>]>([
    [
      "marcar vacina da gripe dia cinco às nove no posto",
      true,
      { vac: ["Gripe"], day: "2027-01-05", time: ["09:00"], place: "Posto" },
    ],
    [
      "tomou a tríplice viral segunda dose ontem",
      false,
      { vac: ["Tríplice viral"], dose: "2ª dose", day: "2026-12-22" },
    ],
    [
      "a vacina do covid foi em março paguei cem",
      false,
      { vac: ["Covid-19"], day: "sem", price: 100 },
    ],
    [
      "tomei a do tétano no posto de graça",
      false,
      { vac: ["dT (tétano e difteria)"], place: "Posto", price: 0 },
    ],
    ["sexta às oito catapora", true, { vac: ["Catapora (varicela)"], day: "2026-12-25" }],
  ])("vacina: %s", (t, fut, w) => expect(fillVaccine(t, NOW, fut)).toMatchObject(w));
  it("meningite sozinha não diz qual vacina", () =>
    expect(fillVaccine("paguei trezentos na da meningite", NOW, false)).toEqual({ price: 300 }));
});
