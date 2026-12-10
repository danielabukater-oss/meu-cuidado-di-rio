# Cuidar+ — regras para o Claude

Leia também o `AGENTS.md` (regras do Lovable). Este arquivo diz como Claude, GitHub e
Lovable trabalham juntos.

## O caminho obrigatório (sempre este, nesta ordem)
**Pessoa escreve no Claude → Claude coloca no GitHub → Lovable sincroniza → Lovable publica.**

1. **Claude** faz a mudança neste repositório, confere (ver abaixo) e dá push na `main`.
   Não pedir ao Lovable para escrever código.
2. **GitHub Actions** (`.github/workflows/ci.yml`) roda tipos, testes e build no push.
   Espere o check "verificar" do commit ficar `success`:
   `gh api repos/danielabukater-oss/meu-cuidado-di-rio/commits/<sha>/check-runs`.
   Se falhar, corrija e envie outro commit antes de seguir.
3. **Lovable sincroniza sozinho** a branch escolhida no Lovable (deveria ser a `main`).
   **Atenção:** em 10/12/2026 o Lovable estava ligado à branch `cuidar+`. Enquanto a pessoa
   não trocar para `main` no Lovable (Project settings → Git → GitHub → seletor de branch),
   depois de cada push na `main` adiante também a `cuidar+` (só avanço, nunca force):
   `git push origin main:refs/heads/cuidar+`. Confira com a ferramenta
   `get_project` do Lovable (project_id `e4033fa5-eeb6-4bac-8d40-e6f4c3efe4ae`):
   `latest_commit_sha` tem de ser igual ao commit enviado. Tente por alguns minutos.
4. **Publicar:** com o commit sincronizado e o CI verde, chame `deploy_project` do Lovable
   (mesmo project_id). Publicar não gasta crédito. Confirme com `get_project`.
5. Conte à pessoa: o que mudou, o commit, se o CI passou e se publicou.
   - Se o Lovable **não sincronizar** (ex.: `attentionReason: out_of_credits`), não publique a
     versão antiga: avise a pessoa para abrir o projeto no editor do Lovable. A tarefa agendada
     "Cuidar+: sincronizar Lovable" (todo dia às 10h13) publica quando ele alcançar a main.
   - Se a ferramenta do Lovable não estiver disponível na sessão, peça à pessoa para tocar em
     **Publish → Update** no Lovable.

## Antes de cada push na main
- `git pull --ff-only origin main` (o Lovable também escreve na main).
- `bun install`, `npx tsc --noEmit`, `npx vitest run` e `npx vite build`, todos sem erro.
- Push normal. **Nunca** force push, rebase ou amend de commit já enviado
  (apaga o histórico do Lovable).
- Commits pequenos, mensagem em português dizendo o que muda para o usuário.

## O que NÃO fazer aqui
- Não mexer no banco (`drizzle/`, `supabase/migrations/`) nem em arquivo gerado
  (`src/integrations/supabase/types.ts`). Mudança de banco: deixe o SQL em `docs/` e
  peça ao Lovable (gasta crédito; só com autorização da pessoa).
- Não usar créditos do Lovable (`send_message`) sem a pessoa pedir.
  `deploy_project` (publicar) pode.
- Não colocar segredos no repositório.

## Estilo do app
- Público: pessoas idosas. Botões grandes, texto simples em português do Brasil.
- Voz primeiro: telas novas usam `Screen` (já mostra "Pedir por voz") e, em formulários,
  o `VoiceWizard` (ver `src/components/voice-wizard.tsx` e o `MedForm` em remédios).
- Lógica nova em `src/lib/` como funções puras, com teste em `src/test/`.
