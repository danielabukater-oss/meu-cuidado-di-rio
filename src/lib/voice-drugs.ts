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

/** A frase cita um remédio conhecido? */
export const hasDrug = (text: string): boolean =>
  text.split(" ").some((w) => w.length >= 6 && canonDrug(w) !== undefined);
