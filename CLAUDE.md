# Cuidar+ — regras para o Claude

O Cuidar+ não usa mais o Lovable (saiu em 22/12/2026).

| Parte               | Onde fica                                                                  |
| ------------------- | -------------------------------------------------------------------------- |
| Código              | este repositório, branch `main`                                            |
| Site e app          | GitHub Pages: https://danielabukater-oss.github.io/meu-cuidado-di-rio/     |
| Banco e login       | Supabase, projeto `cuidar-mais` (`anynxwhodfdmvhiwsdgy`, São Paulo)        |
| Funções de servidor | Supabase Edge Functions `cuidar`, `avisos` e `zap` (`supabase/functions/`) |

## Caminho obrigatório

**Pessoa escreve no Claude → Claude coloca na `main` → GitHub confere e publica sozinho.**

- Só a branch `main`: sem outras branches nem pull requests.
- Antes do push: `git pull --ff-only origin main`, `bun install`, `npx tsc --noEmit`,
  `npx vitest run` e `npx vite build`, todos sem erro.
- Depois do push, esperar "Verificar e publicar" ficar verde. **Push na `main` vai direto para quem usa o app.**
- Commits pequenos, mensagem em português dizendo o que muda para o usuário. Nunca force push.

## Cuidados

- O repositório é público: nunca colocar aqui senha, chave secreta, exportação do banco ou dado de usuário.
  O `.env` só tem valores públicos.
- O app mora em `/meu-cuidado-di-rio/`. Endereço completo ou arquivo público: usar `siteUrl()` e `asset()`
  de `src/lib/site.ts`, nunca `window.location.origin` nem `"/arquivo.png"`.
- Não há servidor no site (`createServerFn` e rotas `/api` não funcionam): usar a função `cuidar`.
- Tela nova: acrescentar o nome em `TELAS`, no `vite.config.ts`.
- Banco: cada mudança é um arquivo novo em `supabase/migrations/`, aplicado no SQL Editor do Supabase.
  Tabela nova precisa de RLS e de `grant` explícito (também para `service_role`, se uma função de servidor for ler). Depois, atualizar `src/integrations/supabase/types.ts`.
- Função `cuidar`: gerar com o comando no topo do arquivo e colar no painel do Supabase. "Verify JWT" desligado.
- Confirmação de e-mail está desligada, então ter um e-mail não prova quem é a pessoa: o papel de
  administrador só é dado por SQL em `user_roles`, nunca automaticamente pelo e-mail.

## Estilo do app

- Botões grandes, texto simples em português do Brasil. Não usar a palavra "idoso" no app.
- UM botão de voz por tela: o "Pedir por voz" do `Screen`. O formulário chama `useVoiceHere`
  para receber a frase; não crie outro botão de microfone.
- Voz primeiro: telas novas usam `Screen` (já mostra "Pedir por voz") e, em formulários,
  o `VoiceWizard` (ver `src/components/voice-wizard.tsx` e o `MedForm` em remédios).
- Lógica nova em `src/lib/` como funções puras, com teste em `src/test/`.

## Como a voz funciona

1. `src/lib/speech-session.ts` ouve com paciência: junta os pedaços e só entrega quando a pessoa termina.
2. `src/lib/voice-tools.ts` (`routeVoice`) decide a tela; a frase segue por `voice-pending.ts`.
3. `src/lib/voice-fill.ts` tira todos os campos da frase. Não inventa: o que não foi dito fica vazio.
4. `VoiceWizard` pergunta só o obrigatório que faltou e mostra UM resumo: sim salva, falar corrige, cancelar sai.
5. O que falta e tem um valor provável usa `assume` no passo (aparece como "sugestão"), em vez de perguntar.
   Dose, telefone, dia e hora de consulta nunca são supostos.
6. `onFinish` devolve o texto do erro quando não salvou.

7. Dose sem unidade ("losartana cinquenta") só vale se existir na lista de `voice-drugs.ts`. Vacina sem dia certo fica "Sem data".
8. Toda aba tem "Pedir por voz" (Perfil também). Na dúvida (`soft`), vale a tela que está aberta.

Frase nova que o app não entendeu: acrescente em `src/test/voice-frases.test.ts` ou `voice-fill.test.ts` antes de corrigir.

## Foto da caixa do remédio

`photo-reader.ts` lê a imagem no celular (tesseract.js) e `med-box.ts` separa nome, princípio ativo e dose.
A foto nunca é enviada nem guardada. Dose pouco nítida só entra com aviso para conferir.

## Telas curtas

Quem usa não gosta de digitar nem de rolar. Tela nova deve caber em até 2 telas de celular (390×844):

- À vista só o obrigatório; o resto em `More` ("Mais detalhes") de `src/components/compact.tsx`.
- Lista comprida usa `useFirst` (poucos itens e "Ver mais").
- Botão ou opção no lugar de campo de texto sempre que der.

## Tocar marca, tocar de novo desmarca (29/12/2026, regra para todas as partes)

- Toda opção que a pessoa marca (Tomei, Não tomei, Sim, Não, dia, hora, tipo…) desmarca no segundo toque. Botão novo: já nascer assim.
- Fica vazio quando pode; se o app sempre precisa de um valor (tamanho da letra, tipo de uso), volta ao padrão.
- Fora da regra: a força do sintoma de 0 a 5 (sempre tem um número; desmarcar trocaria o que a pessoa disse), abas, filtro de período e escolha da pessoa, que sempre têm um ativo.
- Remédio: `flow.toggle` (apaga a resposta e devolve o estoque); ignora toque duplo em menos de 0,8 s. Voz e "Tomei todos" usam `flow.run`, que nunca desmarca.
- "Só quando precisar": por 1 hora o botão fica TOMOU; tocar de novo desmarca, em vez de anotar outra dose.

## Remédio novo vale daqui para a frente

- Cadastrar ou acrescentar horário nunca cria dose para trás: cada horário novo guarda o começo em `frequency.desde` (`src/lib/med-since.ts`), com 30 minutos de folga. Contar doses do dia: `timesForDay`; estoque e alarme: `allTimes`.
- O banco (`mark_missed_doses`) não conhece `desde`; o que ele marca antes do começo é tirado em `dropBeforeSince`, ao ler.

## Cadastro em seções

- A lista de Cadastro remédio vem em seções fechadas, montadas sozinhas pelas datas (`src/lib/med-sections.ts`): Só quando precisar, Uso contínuo, uma por período (mesmo começo e fim) e Antigos. Passou o último dia, o remédio vai para Antigos sem ninguém mexer. A pessoa não cria nem dá nome a seção.

## O que fica no Registro

- Só o que falta responder e o que ainda vai chegar (`stillToday`, em `src/lib/med-doses.ts`). Dose respondida que já passou da hora some na mesma hora e fica no Histórico. O aviso embaixo tem "Desfazer".

## Históricos (31/12/2026, a pedido, vale para todos)

- Sempre do mais recente ao mais antigo, também dentro do dia. Remédio: `newestFirst` e `takenAt` (`src/lib/med-doses.ts`).
- Como estou, Remédios e Consultas têm o mesmo padrão (01/01/2027, a pedido): o dia é título ("Segunda, 28/12") e cada anotação é uma linha com a hora em destaque e a situação escrita, com bolinha de cor (`HistDay` e `HistRow`, em `src/components/hist-row.tsx`). O fundo alterna de um dia para o outro: cor da parte, branco (01/01/2027, a pedido). A data fica em branco numa caixa preta (`DateTag`), também em "Hoje, sexta-feira, 01/01" da Agenda. Vacinas fica como está.
- Remédio: em destaque a hora em que tomou (`DoseTime`); a prevista fica pequena ("Previsto: 8h"). Não tomou ou sem resposta: a prevista.
- "Quais remédios?" mostra só os tomados no período escolhido (01/01/2027, a pedido). O mesmo remédio cadastrado mais de uma vez com a mesma dose aparece como um só no Histórico e no PDF, mesmo com uma letra errada (`src/lib/med-same.ts`); dose diferente nunca junta, e na dúvida fica separado. O cadastro não muda.
- Não repetir na linha aberta o que a fechada já diz (dia, hora, valor).
- Cada linha abre e fecha sozinha, no toque: abrir uma nunca fecha outra (`useOpenRows`, em `src/components/compact.tsx`). Sem botão "Abrir tudo": o Daniel pediu para tirar.

## Excluir dose

- Toda dose prevista tem "Excluir" (`ExcludeDose`), respondida ou não: Registro, "Ficaram sem resposta", alarme e Histórico. Sem resposta tem também "Tomei em outra hora" (`EditPending`). Desmarcar é tocar de novo na resposta: a dose volta a ficar sem resposta.
- Excluir guarda a dose em `frequency.fora` do remédio: some da lista, do Histórico e das contas, e só ela. Não é o mesmo que "Não lembro" (sai da lista, mas conta como não respondida).

## Editar a hora em que tomou

- Toda dose marcada como tomada tem "Editar a hora" (`EditTaken`, em `src/components/taken-time.tsx`): Registro, tela do alarme e Histórico.
- Dose com horário: muda só `recorded_at` (quando tomou); `scheduled_for` é a dose prevista e nunca muda. "Só quando precisar": muda `scheduled_for`.

## Remédio "só quando precisar"

- Fica no topo da aba Agenda e registro (`v=agenda` no código), em roxo; só "Ficaram sem resposta" (dias anteriores, em amarelo) vem antes, quando existe (amarelo, verde e vermelho já dizem se tomou). TOMEI anota agora.
- Tomou antes: um toque (há 30 min, 1 h, 2 h) ou "Outra hora", com dia, hora e minutos em três listas numa linha
  (`src/lib/taken-when.ts`). Sem digitar e sem o relógio do celular.

## Nomes das abas (29/12/2026, a pedido)

- Remédios: Agenda e registro ("Registro" neste arquivo), Cadastro remédio, Histórico. Como estou: Registrar medições, Registrar sintomas, Evolução.
- Consultas: Agenda consulta (próximas, marcar e registrar), Cadastro médico (`v=medico`, lista de médicos), Histórico.
- Cadastro médico: só os médicos cadastrados (os de consultas antigas aparecem apenas ao marcar). Botões Filtrar (várias especialidades, cidades e estados) e Organizar (`doctor-filter.tsx`). Cidade e UF ficam no fim de `place`, "Rua, número, Cidade - UF" (`src/lib/doctor-place.ts`), sem coluna nova no banco.

## Perfil em duas abas (31/12/2026, a pedido)

- Pessoas e cuidado (abre primeiro): pessoas, Cuidar junto, Saúde do celular, Rede de Apoio. Celular e conta (`aba=aparelho`): Avisos no celular, Letras, Aplicativo e conta. Linha nova: decidir a aba em `DO_CELULAR` (`configuracoes.tsx`).

## Cuidar junto (duas contas no mesmo cadastro)

- Quem aceita o convite usa o próprio e-mail e lê/grava no cadastro de quem convidou. Todo acesso ao banco passa por `ownerFor` (`src/lib/shared-account.ts`, usado em `src/lib/db.ts`); nunca usar o id da conta logada direto em dado de saúde.
- Nome da titular nas telas e relatórios: `titularQuery()`. `profileQuery` é só de quem está logado (letra, saudação, SOS).
- SOS e contatos de emergência são sempre da pessoa logada. Quem libera o acesso é o banco: `care_links` + `can_access`, só pelas funções `share_create`, `share_info` e `share_accept`.

## Telas que abrem na hora

- `src/lib/query-cache.ts` guarda no celular a última lista vista e mostra enquanto busca a nova. Nunca incluir remédios, doses nem ficha de saúde (risco de dose repetida ou alergia desatualizada).
- Formulário de edição espera `isFetchedAfterMount`: parte do banco, não do guardado. Sair da conta ou trocar de cadastro chama `clearSaved()`.

## Vacinas

- Calendário do SUS em `src/lib/vaccines.ts` (idades em meses, com fonte e data no topo). Só mudar conferindo a Instrução Normativa mais nova do Ministério da Saúde, e atualizar `CALENDAR_DATE` e o teste das idades.
- O app não manda vacinar nem calcula dose de resgate: o que a rotina não aplica mais aparece em "De quando era menor", com a orientação de perguntar no posto.
- Abas (29/12/2026, a pedido): Agenda vacina (`v=agendar`, primeira), Caderneta e registro (matriz, `v=caderneta`) e Histórico. Não recriar Registrar nem Registro 1 a 1.
- Agenda: só as marcadas. Passou do dia sem resposta = "Não respondidas" (amarelo). Respondeu (Já tomou ou Não tomou) = sai da Agenda e vai para o Histórico; "Não tomou" guarda em `due_on` o dia que estava marcado.
- Caderneta: Sugestão (amarelo), Outra vacina, Filtrar por idade (várias; esconde as que se repetem), as que se repetem, a tabela.
- Pública ou privada (29/12/2026, a pedido): `CalPicker` no topo da Caderneta troca entre SUS e SBIm (`Cal`, `PRIVATE_CHILD`, `PRIVATE_ADULT` e `PRIVATE_REPEATS` em `vaccines.ts`). Escolha por pessoa, só no celular (`vaccine-cal.ts`). Mesma proteção = mesmo código, então o que foi anotado vale nas duas. Relatório compara sempre com o SUS. Só mudar idades conferindo o calendário novo da SBIm.
- Matriz (`src/lib/vaccine-matrix.ts`, `src/components/vaccine-matrix.tsx`): linha = vacina, coluna = dose. Tocar escolhe uma ou várias; "Já tomou" ou "Vai tomar" registra juntas, com dia e local iguais para todas e, uma a uma, o que for diferente (valor é sempre por vacina). Tocar numa já tomada desmarca (apaga a anotação) e o aviso embaixo tem "Desfazer" (29/12/2026, a pedido). Só segurar 2 segundos (`useHold`) abre o detalhe daquela dose. Quem não consegue segurar chega ao mesmo detalhe pelo nome da vacina.
- Sugestão = da idade mais perto de hoje sem anotação, "não tomou" que ainda dá, e gripe/covid-19/dT vencidas. Idade anterior sem anotação é "?", nunca sugestão.
- "Outra vacina" (`VacinaForm`): o dia decide. Futuro = `marcada` (`due_on`/`due_time`); passado ou "Já tomou" = `tomou`. As opções vêm de `optionGroups`.
- `v=agendar` é a Agenda e `v=registrar` a Caderneta: a voz sabe se "sexta" é a próxima ou a que passou.
- Vacina marcada aparece no Início; quando a parte está ligada, fica no rodapé depois de Consultas.
- Dia, valor e lugar de cada dose tomada: detalhe na matriz ou Histórico. Tudo opcional. Gripe, covid-19 e dT mais antigas que a última: só no Histórico.
- Valor pago (`paid`, `price`): "Pagou?" em todo jeito de registrar dose tomada (`paid-field.tsx`, `src/lib/paid.ts`).
- Rede de Apoio não é parte ligável: fica só no Perfil. `/familia` continua existindo para links antigos e voz.
- Limite de 5 pessoas (titular + 4): `MAX_EXTRA_PEOPLE` e a função `people_limit` do banco andam juntos.

## Datas e gastos

- Campo de data: usar sempre `EasyDate` (`src/components/easy-date.tsx`), não `type="date"`. Digita só números, completa o ano, tem atalhos e o calendário ao lado. Regras em `src/lib/easy-date.ts`.
- "Quanto gastou" (Histórico de Consultas e de Vacinas) é o `SpendCard`; a soma vem de `src/lib/spend.ts` e é a mesma dos Relatórios. Consulta "não paga" e vacina sem valor não somam.

## Apagar anotações

- Perfil → App e conta → Apagar anotações (`src/lib/my-records.ts`) precisa listar toda tabela com dados da pessoa. Tabela nova: acrescentar em `REC_KINDS` (há teste que confere). Tomadas de remédio não têm pessoa: valem as dos remédios da pessoa escolhida.
- Texto comprido não pode alargar a tela (o celular "dá zoom"): conferir `scrollWidth` em 320, 360 e 390 depois de escolher várias opções.

## Compartilhar (01/01/2027, a pedido)

- Relatórios não é mais aba: é o botão Enviar no canto direito do topo (`share-button.tsx`, dentro do `Screen`), que abre o relatório da parte aberta. Ali só PDF e WhatsApp (sem Excel, sem gráficos), mais uma linha de texto dizendo o que vai (`share-report.tsx`).
- Não há escolha de período nem de filtro em Enviar: vale exatamente o que está selecionado na Evolução ou no Histórico (`useShareScope`, em `src/lib/share-scope.ts`). Nas outras abas, o período com que o Histórico abre (`HIST_DAYS`). Histórico novo precisa chamar `useShareScope`. Vacinas: a caderneta vai sempre inteira.
- `/relatorios` continua só para a voz e links antigos, com a escolha da parte.
- Gráfico na tela fica só na Evolução e nos Históricos: `ReportCharts` (fechado, em `report-charts.tsx`) e `BodyMap`. Pedir "gráfico" por voz abre o Histórico.

## Relatório de vacinas

- É para o médico: caderneta inteira até hoje, com "Tomou", "Não tomou" e "Sem anotação". Sem anotação nunca vira "não tomou". O período vale só para as doses do período e os valores.

## Exercício

- Só exercício (sem encontros). Lista em `ACT_GROUPS` (`src/lib/activities.ts`); café, missa, jogo e passeio ficam em `OLD_ACTS` só para mostrar registros antigos. "Outro" grava o nome escrito em `kind`. Sem variações do mesmo exercício (ex.: bicicleta parada): entram como apelido para a voz.
- A escolha é sempre em grupos fechados, um aberto por vez, e se recolhe ao escolher.
- Próximos só tem voz e "Marcar exercício"; Registrar só tem voz e "Já fiz" (mais o que já passou e falta dizer como foi). Rotas: `v=marcar` abre em Próximos, `v=fiz` em Registrar.

## Aviso no calendário do celular

- Consultas, vacinas e exercício marcados (29/12/2026); no cadastro de remédio não, a pedido. Ao marcar consulta (ou mudar dia/hora), a tela seguinte oferece `CalendarButton` (`src/components/calendar-button.tsx`, regras em `src/lib/appt-alert.ts`).
- Decisão do Daniel: nunca baixar arquivo. iPhone abre o Calendário pelo link da função `cuidar` (avisos 1 dia e 2 horas antes). Android e computador abrem o Google Agenda preenchido; o link não leva o horário do aviso (o Samsung mostra a consulta se o calendário dele estiver ligado à conta Google). O navegador não consegue pôr alarme no app Relógio.
- O app não apaga nem muda o que já está no calendário: sempre avisar a pessoa.

## Avisos no celular com o app fechado (31/12/2026, a pedido)

- Perfil → Celular e conta → Avisos no celular (`push-alerts.tsx`, `src/lib/push-client.ts`): cada celular liga o seu. Consulta (véspera e 2 h antes), vacina (véspera, dia, sem resposta) e remédio acabando. A hora do remédio ainda não avisa por aqui: vale o alarme do calendário.
- Regras e textos em `src/lib/push-due.ts`. Quanto o aviso mostra é escolha por tipo (`PushLevel`: discreto, pessoa, completo) e por pessoa (`skip`), em cada celular; ligar agora começa no completo (pedido do Daniel, 31/12/2026). Sem escolha guardada = discreto. A prévia e o aviso de teste usam a mesma regra (`sampleDue`). O texto é um só: o app não sabe se a tela está bloqueada.
- Função `avisos` (`supabase/functions/avisos`), separada da `cuidar`, "Verify JWT" desligado; o banco chama a cada 15 minutos (`cuidar-avisos`). `push_config`, `push_subs` e `push_sent` são só do servidor: sem acesso do app, por isso fora de `types.ts`. As chaves nascem no banco e nunca vão para o repositório; trocá-las desliga todos os celulares.
- Mexeu na função: ver os registros dela no Supabase. "celular pulado" é erro, mesmo com resposta 200. Quem mostra é `public/aviso-sw.js`. iPhone: só pelo ícone da tela inicial. Sair da conta chama `turnOff()`.

## Aviso de remédio atrasado por WhatsApp (01/01/2027, a pedido)

- Perfil → Cuidar junto → Remédio atrasado: avisar pelo WhatsApp (`zap-alerts.tsx`, `src/lib/zap-client.ts`): até 5 números, cada um com as pessoas de quem recebe aviso. Espera de 15 min a 2 h. A mensagem é um padrão só, sem opção (01/01/2027, a pedido): pessoa, hora, remédio e dose, organizados por pessoa (`zapText`). `zap_config.show_med` ficou sem uso. "Editar nome ou celular" em cada número: trocou o celular, a chave antiga sai e precisa autorizar de novo. Quem cuida junto também cadastra e edita, na mesma lista.
- CallMeBot: a chave só manda para o número que a pediu. Cada pessoa autoriza no próprio WhatsApp; não existe uma chave só para todos. É grátis e só para uso pessoal.
- Números do robô: lista viva do Alerta de Viagem (`src/lib/zap-bots.ts`), que confere as páginas do CallMeBot a cada 5 minutos. Nunca fixar um só nem inventar. A chave é do celular: a do Alerta de Viagem serve aqui.
- Enviado só com "queued" na resposta. 403 e 5xx são falha passageira (tenta de novo), nunca "chave recusada".
- Função `zap` ("Verify JWT" desligado), chamada pelo banco a cada 5 minutos (`cuidar-zap`), com a mesma chave dos avisos. Regras e texto em `src/lib/zap-late.ts`. `zap_config`, `zap_contacts` e `zap_sent` são só do servidor: a chave nunca volta ao app, por isso fora de `types.ts`.
- A mensagem diz "ninguém marcou", nunca "não tomou". Uma por vez, com tudo que atrasou; até 3 tentativas; chave recusada para até trocar.

## Exames

- A parte "Exames" foi tirada a pedido (27/12/2026). Não recriar botão, voz nem opção no Perfil; `/exames` leva ao Início. "Exames pedidos" dentro de Consultas continua.

## Só no navegador

- Decisão do Daniel (28/12/2026), por segurança: o Cuidar+ é usado pelo navegador, sem baixar nada. Não gerar nem publicar APK, e não recriar os widgets, sem ele pedir.
- `/instalar` (sem login) é o link para mandar aos amigos: abre no navegador e ensina a pôr o ícone na tela.

## Samsung Health (pelo navegador)

- Navegador não fala com o Samsung Health (só app instalado). Em Perfil → Saúde do celular a pessoa escolhe de quem são os dados e abre a cópia "Baixar dados pessoais" (.zip ou os .csv): `samsung-import.tsx`, `samsung-file.ts` (regras) e `zip-read.ts`. Só entra; mandar para o Samsung não existe.
- Hora do arquivo é UTC; `day_time` é data pura; passos só da linha `source_type` -2; glicemia vem em mmol/L. Valor fora do normal é descartado, nunca corrigido.
- Não repete: `id_externo` `samsung:<datauuid>` ou `dia:<tipo>:<dia>`, com a mesma origem da troca antiga. Total do dia da cópia (incompleto) não substitui um maior.
- "Desfazer" apaga só o que aquela importação criou, da pessoa escolhida.
