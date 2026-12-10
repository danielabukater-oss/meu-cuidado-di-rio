# Mudanças escritas fora do Lovable (sem gastar créditos)

Pedido do Daniel: voz primeiro em todas as telas, assistente guiado por voz, remédios com tipo de uso e "Como estou" com vários sintomas, data/hora e local.

## O que mudou

| Arquivo | O que faz |
|---|---|
| `src/components/voice-first.tsx` (novo) | Botão "Pedir por voz": entende o pedido e abre a função certa (`routeVoice`). |
| `src/components/big-ui.tsx` | `Screen` mostra o "Pedir por voz" como PRIMEIRO item em todas as partes (menos SOS e boas-vindas). Prop `voice={false}` desliga. |
| `src/components/voice-wizard.tsx` (novo) | Assistente guiado reutilizável: pergunta em voz alta → ouve → preenche → "Está certo?" → próximo. Comandos: voltar, repetir, pular, cancelar, pronto. Funciona também só por toque. |
| `src/lib/voice-tools.ts` (novo) | Funções puras: números, vários horários, várias opções, sim/não, comandos e o roteador de pedidos. |
| `src/lib/use-speech.ts` | `speak(texto, aoTerminar?)` para ouvir só depois da pergunta; `stopSpeaking()`. Compatível com o uso antigo. |
| `src/lib/voice-parser.ts` | Exporta `wordToNum`; mais sintomas (estômago, lombar, peito, pernas, falta de ar). |
| `src/lib/med-schedule.ts` | Frequência nova `{ type: "as_needed" }` (só quando precisar), `usageOf`, `USAGE_LABEL`, `isAsNeededOn`, `nowKey`, `addDays`. |
| `src/routes/_authenticated/remedios.tsx` | Cadastro com **Tipo de uso**: contínuo (sem data de fim) / por um período (fim obrigatório, atalhos 5-7-10-14 dias) / só quando precisar (sem horário; botão TOMEI AGORA na tela Hoje). "Cadastrar falando" e "Responder falando: tomei ou não tomei". `?voz=1` abre o assistente. |
| `src/routes/_authenticated/como-estou.tsx` | Vários sintomas no mesmo registro, intensidade por sintoma, "Quando?" (agora / há 1 h / há 3 h / ontem / data e hora), latitude e longitude do celular (não trava se negar), aviso de SOS para dor no peito/falta de ar, histórico agrupado com "Ver no mapa". "Contar falando". |
| `src/routes/_authenticated/app.tsx` | "Falar com o Cuidar+" virou o primeiro item da tela inicial (antes do SOS). |
| `docs/sintomas-multiplos-localizacao.sql` (novo) | Colunas `entry_id`, `latitude`, `longitude`, `accuracy_m` em `symptom_logs`. **Falta aplicar como migration.** Até lá o app salva os sintomas sem o local. |
| `src/test/*.test.ts(x)` (novos) | 13 testes: entendimento da fala, tipo de uso, assistente por toque. |

## Feito depois (Claude Code, sem créditos do Lovable)

| Arquivo | O que faz |
|---|---|
| `src/lib/voice-tools.ts` | `parsePhone` (celular falado, com ou sem DDI) e `parseDate` (hoje, amanhã, dia da semana, "dia 15", "15 de março", "15/03"). O roteador agora abre o assistente direto em "marcar consulta", "cadastrar contato da família" e "marcar caminhada". |
| `src/routes/_authenticated/atividades.tsx` | Saiu o `VoiceButton` antigo. Entrou "Marcar falando" com `VoiceWizard` (o quê → dia → hora → celular do amigo). `?voz=1` abre o assistente. |
| `src/routes/_authenticated/consultas.tsx` | Formulário "Marcar consulta" controlado + "Marcar falando" (médico → especialidade → dia → hora → endereço → perguntas). `?voz=1`. |
| `src/routes/_authenticated/familia.tsx` | "Cadastrar falando" (nome → parentesco → celular). `?voz=1` já abre o cadastro. |
| `src/test/voice-forms.test.ts` | 9 testes novos (celular, data e roteamento). |

## Falta
1. Aplicar `docs/sintomas-multiplos-localizacao.sql` como migration **pelo Lovable** (o projeto não aceita migration escrita à mão) e regenerar os tipos. Até lá, "Como estou" salva os sintomas sem local e sem agrupamento.
