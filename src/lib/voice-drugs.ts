// Nomes de remédio que o app conhece, para entender nome abreviado ou falado errado
// ("ivermec" → ivermectina). O nome sempre aparece para a pessoa confirmar.
import { closest, distance, sound } from "@/lib/voice-fuzzy";

export const DRUGS =
  "losartana enalapril captopril anlodipino atenolol propranolol carvedilol metoprolol bisoprolol valsartana olmesartana candesartana hidroclorotiazida furosemida espironolactona clortalidona indapamida metformina glibenclamida gliclazida glimepirida dapagliflozina empagliflozina sitagliptina insulina sinvastatina atorvastatina rosuvastatina omeprazol pantoprazol esomeprazol ranitidina domperidona levotiroxina puran dipirona paracetamol ibuprofeno nimesulida diclofenaco cetoprofeno amoxicilina azitromicina cefalexina ciprofloxacino prednisona prednisolona dexametasona loratadina desloratadina cetirizina fluoxetina sertralina escitalopram citalopram amitriptilina clonazepam alprazolam diazepam zolpidem quetiapina donepezila memantina pregabalina gabapentina varfarina rivaroxabana apixabana clopidogrel aspirina salbutamol budesonida alopurinol colchicina alendronato vitamina tansulosina finasterida nifedipino hidralazina clonidina lorazepam bromazepam lamotrigina carbamazepina clobazam olanzapina risperidona cinarizina metoclopramida bromoprida amiodarona digoxina metildopa doxazosina glipizida fluvoxamina azatioprina levocetirizina topiramato lisinopril ramipril hidroxizina hidroxicloroquina ivermectina albendazol nitazoxanida annita tylenol novalgina dorflex buscopan neosaldina engov allegra rivotril glifage nebivolol telmisartana ciclobenzaprina tramadol codeina meloxicam celecoxibe piroxicam naproxeno fluconazol aciclovir metronidazol levofloxacino claritromicina sulfametoxazol nitrofurantoina betaistina flunarizina dimenidrinato ondansetrona simeticona lactulose loperamida montelucaste acebrofilina ambroxol duloxetina venlafaxina paroxetina mirtazapina trazodona melatonina rivastigmina galantamina levodopa ezetimiba ciprofibrato fenofibrato semaglutida liraglutida linagliptina vildagliptina dabigatrana enoxaparina isossorbida trimetazidina ivabradina baclofeno calcio omega".split(
    " ",
  );

/**
 * Palavra inteira do vocabulário a partir de um pedaço: "ivermec", "losart".
 * Só quando existe UMA possibilidade ("hidro" serve para vários: não adivinha).
 */
export function byPrefix(w: string, vocab: readonly string[]): string | undefined {
  if (w.length < 4) return undefined;
  const s = sound(w);
  const longer = [...new Set(vocab)].filter((v) => v.length >= w.length + 2);
  const exact = longer.filter((v) => v.startsWith(w) || sound(v).startsWith(s));
  if (exact.length) return exact.length === 1 ? exact[0] : undefined;
  if (s.length < 6) return undefined;
  const near = longer.filter((v) => {
    const sv = sound(v);
    return sv[0] === s[0] && distance(s, sv.slice(0, s.length)) <= 1;
  });
  return near.length === 1 ? near[0] : undefined;
}

export const matchWord = (w: string, vocab: readonly string[]): string | undefined =>
  vocab.includes(w) ? w : (closest(w, vocab) ?? byPrefix(w, vocab));

/** Nome certo do remédio, ou undefined quando não conhece. */
export const canonDrug = (w: string): string | undefined => matchWord(w, DRUGS);

/** Marcas: valem para entender a fala, sem mexer na leitura da caixa. */
const BRANDS =
  "aas euthyrox selozok xarelto jardiance forxiga ozempic mounjaro aradois benicar diovan torsilax neosoro predsim alivium advil doril".split(
    " ",
  );
export const isDrugWord = (w: string) => BRANDS.includes(w) || canonDrug(w) !== undefined;

/** A frase cita um remédio conhecido? */
export const hasDrug = (text: string): boolean =>
  text
    .split(" ")
    .some(
      (w) =>
        DRUGS.includes(w) || BRANDS.includes(w) || (w.length >= 6 && canonDrug(w) !== undefined),
    );

// Doses que existem na caixa. Só servem para entender "losartana cinquenta" (sem dizer mg):
// número fora da lista não vira dose, e a pessoa confere antes de salvar.
const STRENGTHS: Record<string, string> = {
  losartana: "25 50 100",
  enalapril: "5 10 20",
  captopril: "12.5 25 50",
  anlodipino: "2.5 5 10",
  atenolol: "25 50 100",
  propranolol: "10 40 80",
  carvedilol: "3.125 6.25 12.5 25",
  valsartana: "40 80 160 320",
  olmesartana: "20 40",
  hidroclorotiazida: "12.5 25 50",
  furosemida: "40",
  espironolactona: "25 50 100",
  clortalidona: "12.5 25 50",
  metformina: "500 750 850 1000",
  glifage: "500 750 850 1000",
  gliclazida: "30 60",
  sinvastatina: "10 20 40 80",
  atorvastatina: "10 20 40 80",
  rosuvastatina: "5 10 20 40",
  omeprazol: "10 20 40",
  pantoprazol: "20 40",
  esomeprazol: "20 40",
  dipirona: "500 1000",
  paracetamol: "500 750",
  ibuprofeno: "200 400 600",
  nimesulida: "100",
  amoxicilina: "250 500 875",
  azitromicina: "500",
  prednisona: "5 20",
  loratadina: "10",
  fluoxetina: "10 20",
  sertralina: "25 50 100",
  escitalopram: "10 15 20",
  amitriptilina: "10 25 75",
  clopidogrel: "75",
  aas: "100",
};
const MCG = "levotiroxina puran euthyrox".split(" ");
const MCG_DOSES = "25 38 50 62.5 75 88 100 112 125 137 150 175 200".split(" ");

/** "losartana 50" → "50 mg"; "puran 50" → "50 mcg". Dose que não existe: undefined. */
export function knownDose(drug: string, n: string): string | undefined {
  const mcg = MCG.includes(drug);
  const ok = mcg ? MCG_DOSES : (STRENGTHS[drug]?.split(" ") ?? []);
  return ok.includes(n) ? `${n.replace(".", ",")} ${mcg ? "mcg" : "mg"}` : undefined;
}
