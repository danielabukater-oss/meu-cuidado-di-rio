import { siteUrl } from "@/lib/site";
import {
  WIDGETS,
  banco,
  nomesDeExercicio,
  type WidgetPessoa,
  type WidgetTipo,
} from "@/lib/widgets";
import regras from "@/widgets/regras.js?raw";
import iphone from "@/widgets/iphone.js?raw";

/** Texto do widget do iPhone, pronto para colar no Scriptable. */
export function textoIphone(o: {
  tipo: WidgetTipo;
  owner: string;
  pessoa: string;
  pessoas: WidgetPessoa[];
  chave: string;
}): string {
  const cfg = JSON.stringify({ ...o, ...banco(), acts: nomesDeExercicio(), site: siteUrl("app") });
  const corpo = iphone.replace("const c = CONFIG;", () => `const c = ${cfg};`);
  if (corpo === iphone) throw new Error("iphone.js sem CONFIG");
  return `// icon-color: blue; icon-glyph: heartbeat;\n// Cuidar+: ${WIDGETS.find((w) => w.tipo === o.tipo)?.nome}\n${regras}\n${corpo}`;
}
