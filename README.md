# Meu Cuidado Diário

Projeto CUIDAR+ — app de saúde para idosos (60+, pouca familiaridade com tecnologia), em português do Brasil. Custo zero: só plano gratuito Lovable + Lovable Cloud, sem APIs pagas, código enxuto. A especificação completa estará no Knowledge do projeto; nesta mensagem execute SOMENTE a ETAPA 1:

1) Ativar Lovable Cloud (auth + banco com RLS em todas as tabelas; papéis em tabela user_roles separada).

2) SITE DE ENTRADA em "/": página simples e acolhedora apresentando o Cuidar+ (para idosos e familiares), botão gigante "INSTALAR NO MEU CELULAR" e botão "ENTRAR".
- Android/Chrome: usar beforeinstallprompt para abrir a instalação nativa.
- iPhone/Safari: detectar e mostrar 3 passos ilustrados (Compartilhar → Adicionar à Tela de Início → Adicionar).
- Se já estiver instalado (display-mode standalone), ir direto para /app.

3) PWA: manifest (nome Cuidar+, start_url /app, display standalone, ícones 192/512 e apple-touch-icon), service worker com cache da tela inicial e atualização remota: ao detectar nova versão publicada mostrar faixa grande "Nova versão disponível — Atualizar" e atualizar sozinho ao reabrir. Mostrar a versão do app em Configurações.

4) APLICATIVO em "/app": cadastro, login, recuperação de senha, tela de consentimento LGPD (finalidade, dados coletados, direito de excluir), cadastro do perfil do idoso (nome, data de nascimento, contato de emergência). Tela inicial com "Bom dia/Boa tarde/Boa noite, [nome]!", data por extenso e 5 cartões grandes: MEUS REMÉDIOS, COMO ESTOU ME SENTINDO?, MINHAS CONSULTAS, ENTENDER MEUS EXAMES, MINHA FAMÍLIA E CUIDADORES. Barra inferior fixa com 5 itens (Início, Remédios, Como estou, Consultas, Família). Cartões ainda não construídos abrem tela "Em breve" com botão Voltar ao início. Tela Configurações: tamanho de letra A / A+ / A++ e alto contraste (salvos no perfil), versão, sair.

5) DESIGN PARA IDOSOS: fonte base 20px, botões com altura mínima 56px, ícone + texto sempre, contraste WCAG AA, cores suaves azul/verde que transmitem confiança, uma tarefa por tela, sem menus escondidos nem gestos complexos, mensagem grande de sucesso após cada ação, confirmação antes de excluir, linguagem simples, aria-labels, testado em 360/390/430px.

6) LOGS DE BUGS: tabela app_logs (id, created_at, user_id nullable, app_version, level error/warn/info/user_report, message, stack, route, user_agent, screen_size, extra jsonb, status novo/em análise/resolvido). Captura automática de window.onerror, unhandledrejection, falhas de backend e React Error Boundary com tela amigável "Ops, algo não funcionou. Já avisamos a equipe. Toque para voltar ao início". Botão "Algo deu errado? Avise aqui" na tela inicial: 4 opções grandes (Não consigo entrar / Botão não funciona / Remédio não apareceu / Outro) + texto opcional. NUNCA registrar dados de saúde nos logs. Painel /admin só para papel admin, com filtros por nível, versão e data e mudança de status. Função de limpeza de logs com mais de 30 dias.

Nada decorativo: todo botão funciona; estados de carregamento, sucesso e erro; validação com mensagens simples.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/e4033fa5-eeb6-4bac-8d40-e6f4c3efe4ae).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
