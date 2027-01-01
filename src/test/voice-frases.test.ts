// Como as pessoas falam de verdade: por extenso, errado, corrigindo no meio, com "é..." e "né".
// Cada linha é uma fala que o Cuidar+ TEM de entender. Achou uma que falhou? Acrescente aqui.
import { describe, expect, it } from "vitest";
import {
  parseChoice,
  parseCommand,
  parseDate,
  parseMulti,
  parseNumber,
  parsePastDate,
  parsePhone,
  parseTimes,
  parseYesNo,
  routeVoice,
} from "@/lib/voice-tools";
import { parseTime } from "@/lib/voice-parser";
import { SYMPTOMS } from "@/lib/symptom-options";
import { ACTS } from "@/lib/activities";

// Quarta-feira, 23 de dezembro de 2026.
const NOW = new Date(2026, 11, 23, 9, 0);
const SINT = SYMPTOMS.map((s) => ({ value: s.k, label: s.k, aliases: s.aliases ?? [] }));
const ATIV = ACTS.map((a) => ({ value: a.k, label: a.t, aliases: a.a }));
const USO = [
  { value: "continuous", label: "Uso contínuo", aliases: ["continuo", "todo dia", "sempre"] },
  { value: "period", label: "Por um período", aliases: ["periodo", "tem fim"] },
  { value: "as_needed", label: "Só quando precisar", aliases: ["quando precisar", "se precisar"] },
];

const tabela = <T>(nome: string, f: (t: string) => T, linhas: [string, T][]) =>
  describe(nome, () => {
    it.each(linhas)("“%s”", (fala, espera) => expect(f(fala)).toEqual(espera));
  });

tabela("sim e não", parseYesNo, [
  ["sim", true],
  ["é", true],
  ["aham", true],
  ["claro", true],
  ["com certeza", true],
  ["tá certinho", true],
  ["perfeito", true],
  ["já tomei", true],
  ["tomei sim", true],
  ["não esqueci não", true],
  ["não", false],
  ["não tomei", false],
  ["esqueci", false],
  ["tá errado", false],
  ["não está certo", false],
  ["incorreto", false],
]);

tabela("comandos", parseCommand, [
  ["quero voltar", "voltar"],
  ["volta uma pergunta", "voltar"],
  ["pode repetir por favor", "repetir"],
  ["como é que é", "repetir"],
  ["não ouvi", "repetir"],
  ["pode pular essa", "pular"],
  ["não lembro", "pular"],
  ["quero cancelar", "cancelar"],
  ["para", "cancelar"],
  ["é só isso", "pronto"],
  // Respostas que começam com palavra de comando NÃO são comando.
  ["para pressão alta", undefined],
  ["para dor nas costas", undefined],
  ["próxima semana", undefined],
  ["de novo com o doutor Carlos", undefined],
  ["salvar vidas clínica", undefined],
]);

tabela("números", parseNumber, [
  ["cento e vinte", 120],
  ["noventa e oito", 98],
  ["setenta", 70],
  ["trinta e seis e meio", 36.5],
  ["trinta e sete vírgula cinco", 37.5],
  ["é... acho que uns trinta", 30],
  ["duzentos e cinquenta", 250],
  ["dois, não, três", 3],
  ["vinte quer dizer trinta", 30],
  ["meio comprimido", 0.5],
]);

tabela("horários dos remédios", parseTimes, [
  ["oito horas da manhã e oito horas da noite", ["08:00", "20:00"]],
  ["às sete e quinze da manhã", ["07:15"]],
  ["de oito em oito horas", ["00:00", "08:00", "16:00"]],
  ["a cada doze horas", ["08:00", "20:00"]],
  ["três vezes ao dia", ["08:00", "14:00", "20:00"]],
  ["de manhã e à noite", ["08:00", "20:00"]],
  ["no almoço", ["12:00"]],
  ["antes de dormir", ["22:00"]],
  ["às duas da tarde e às dez da noite", ["14:00", "22:00"]],
  ["nove, não, dez da manhã", ["10:00"]],
  ["quinze para as oito da manhã", ["07:45"]],
  ["vinte e uma horas", ["21:00"]],
  ["oito e vinte", ["08:00", "20:00"]],
  ["meio-dia e meia", ["12:30"]],
]);

const hora = (t: string) => {
  const r = parseTime(t);
  return r ? `${r.hour}:${r.minute}` : undefined;
};
tabela("hora dentro da frase", hora, [
  ["marcar consulta amanhã às duas e meia da tarde", "14:30"],
  ["caminhada às sete horas da manhã", "7:0"],
  ["às vinte horas", "20:0"],
  ["às nove da noite", "21:0"],
  ["quero marcar uma consulta", undefined],
]);

tabela("dia (consulta marcada)", (t) => parseDate(t, NOW), [
  ["dia vinte e oito", "2026-12-28"],
  ["dia vinte e cinco do doze", "2026-12-25"],
  ["primeiro de janeiro", "2027-01-01"],
  ["semana que vem", "2026-12-30"],
  ["daqui a três dias", "2026-12-26"],
  ["daqui a duas semanas", "2027-01-06"],
  ["sexta que vem", "2026-12-25"],
  ["sexta-feira dia oito de janeiro", "2027-01-08"],
  ["segunda, não, terça", "2026-12-29"],
  ["hoje não, amanhã", "2026-12-24"],
]);
tabela("dia (já passou)", (t) => parsePastDate(t, NOW), [
  ["semana passada", "2026-12-16"],
  ["três dias atrás", "2026-12-20"],
  ["foi anteontem", "2026-12-21"],
  ["dia dez", "2026-12-10"],
]);

tabela("celular", parsePhone, [
  ["quinze nove nove um dois três quatro cinco seis sete", "15991234567"],
  ["quinze noventa e nove doze trinta e quatro", undefined],
  ["é o quinze nove noventa e nove oitenta e oito setenta e sete sessenta e seis", "15999887766"],
  ["zero quinze nove nove nove oito oito sete sete meia meia", "15999887766"],
]);

tabela("sintomas", (t) => parseMulti(t, SINT), [
  ["tô com uma dor de cabessa", ["Dor de cabeça"]],
  ["estou com tontora", ["Tontura"]],
  ["minha cabeça tá doendo e tô com enjôo", ["Dor de cabeça", "Enjoo"]],
  ["não tenho febre, só tosse", ["Tosse"]],
  ["não estou bem", []],
  ["estou bem graças a Deus", [SYMPTOMS.at(-1)!.k]],
  ["dor nas costas, não, dor de barriga", ["Dor de barriga"]],
  ["não consigo respirar direito", ["Falta de ar"]],
  ["dor nos joelho", ["Dor no joelho"]],
  ["estou com dor de garganta e coriza", ["Dor de garganta", "Coriza"]],
  ["minha garganta tá doendo", ["Dor de garganta"]],
  ["ela está com febre e o nariz escorrendo", ["Febre", "Coriza"]],
  ["não tenho coriza, só dor na garganta", ["Dor de garganta"]],
]);

tabela("escolhas", (t) => parseChoice(t, USO), [
  ["contínuo, todo dia mesmo", "continuous"],
  ["é de uso continua", "continuous"],
  ["só quando precizar", "as_needed"],
  ["por um periudo", "period"],
]);
tabela("atividades", (t) => parseChoice(t, ATIV), [
  ["vou fazer uma caminhda", "caminhada"],
  ["quero andar um pouco", "caminhada"],
  ["hidroginastica", "hidroginastica"],
  ["vou nadar na piscina do clube", "natacao"],
]);

const destino = (t: string) => {
  const r = routeVoice(t);
  return r
    ? `${r.to}${r.search?.["v"] ? `:${r.search["v"]}` : ""}${r.search?.["voz"] ? "+voz" : ""}`
    : undefined;
};
tabela("pedidos em qualquer tela", destino, [
  ["cadastra um remédio pra mim", "/remedios:novo+voz"],
  ["quero cadastrar um remedo novo", "/remedios:novo+voz"],
  ["me ajuda a cadastrar um remédio", "/remedios:novo+voz"],
  ["já tomei", "/remedios:hoje+voz"],
  ["cadastrar o médico doutor Paulo cardiologista", "/consultas:medico+voz"],
  ["eu tomei o ivermectina", "/remedios:hoje+voz"],
  ["ivermec", "/remedios:hoje+voz"],
  ["eu tomo ivermectina", "/remedios:novo+voz"],
  ["quero fazer yoga com a minha amiga amanhã", "/atividades:marcar+voz"],
  ["marca uma consuta com o cardiologista", "/consultas:nova+voz"],
  ["preciso marcar médico", "/consultas:nova+voz"],
  ["quando é minha consulta", "/consultas"],
  ["fui ao médico ontem", "/consultas:registrar+voz"],
  ["minha pressão deu quinze por nove", "/como-estou:medir+voz"],
  ["medir a glicose", "/como-estou:medir+voz"],
  ["estou me sentindo mal", "/como-estou:sentir+voz"],
  ["tô com dor de cabeça", "/como-estou:sentir+voz"],
  ["dor no peito muito forte", "/sos"],
  ["não consigo respirar", "/sos"],
  ["eu caí", "/sos"],
  ["socorro", "/sos"],
  ["marcar academia na sexta", "/atividades:marcar+voz"],
  ["quero cadastrar o telefone da minha filha", "/familia+voz"],
  ["me mostra o relatório", "/relatorios"],
  ["me mostra o gráfico da pressão", "/como-estou:historico"],
  ["quero ver os gráficos das consultas", "/consultas"],
  ["quero ver o pdf dos remédios", "/relatorios"],
  ["ver as vacinas da minha filha", "/vacinas:registrar"],
  ["quero marcar a vacina da gripe", "/vacinas:agendar+voz"],
  ["ele tomou a vacina da gripe", "/vacinas:registrar+voz"],
  ["aumentar a letra", "/configuracoes"],
  ["voltar para o início", "/app"],
  // Falado errado ou pela metade (27/12/2026).
  ["tomar puran cinquenta em jejum", "/remedios:novo+voz"],
  ["o médico passou amoxicilina quinhentos de oito em oito por dez dias", "/remedios:novo+voz"],
  ["meio comprimido de clonazepam pra dormir", "/remedios:novo+voz"],
  ["já bebi o remédio", "/remedios:hoje+voz"],
  ["dei o ibuprofeno pro menino oito horas", "/remedios:hoje+voz"],
  ["tô ruim da barriga", "/como-estou:sentir+voz"],
  ["tô com a cabeça estourando", "/como-estou:sentir+voz"],
  ["minha pressão tá alta e eu tô tonta", "/como-estou:sentir+voz"],
  ["doze por oito", "/como-estou:medir+voz"],
  ["sessenta e oito quilos", "/como-estou:medir+voz"],
  ["tô com trinta e oito e meio de febre", "/como-estou:medir+voz"],
  ["consulta com a doutora Ana amanhã dez horas", "/consultas:nova+voz"],
  ["pediatra do meu filho terça às oito", "/consultas:nova+voz"],
  ["o médico disse pra andar mais e voltar em três meses", "/consultas:registrar+voz"],
  ["a doutora Ana mandou parar a losartana", "/consultas:registrar+voz"],
  ["academia hoje às seis da tarde", "/atividades:marcar+voz"],
  ["andei meia hora", "/atividades:fiz+voz"],
  ["joguei bola uma hora e meia", "/atividades:fiz+voz"],
  ["ele tomou a penta mês passado", "/vacinas:registrar+voz"],
  ["vai tomar a dengue sexta", "/vacinas:agendar+voz"],
  ["tomei a do tétano", "/vacinas:registrar+voz"],
  ["adicionar minha esposa", "/familia+voz"],
  ["histórico de vacina", "/vacinas:historico"],
  ["evolução da pressão", "/como-estou:historico"],
  ["trocar de pessoa", "/app"],
  ["sair da conta", "/configuracoes"],
  ["abacaxi", undefined],
]);
