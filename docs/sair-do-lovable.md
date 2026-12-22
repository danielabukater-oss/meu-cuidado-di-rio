# Sair do Lovable

| Parte | Hoje | Depois |
|---|---|---|
| Código | GitHub (`main`) | GitHub (`main`) |
| Publicação | botão Publish do Lovable | GitHub Actions (`publicar.yml`) |
| Hospedagem | `cuidarmais.lovable.app` | Cloudflare Workers, gratuito |
| Banco e login | Lovable Cloud | Supabase próprio, gratuito |

GitHub Pages não serve sozinho: o app tem funções de servidor (Gerência, apagar conta, alarme do iPhone).

## Pronto
- `vite.config.github.ts`: build sem o pacote do Lovable.
- `.github/workflows/publicar.yml`: confere, compila e publica. Só roda à mão até a virada.

## Falta, nesta ordem
1. Abrir o projeto no Lovable para acordar o banco. Exportar: More → Database → Manage → Settings → Export data.
   O arquivo tem dados de saúde e senhas cifradas: **nunca colocar neste repositório, que é público.**
2. Criar o projeto no Supabase (região São Paulo) e a conta no Cloudflare.
3. Em Settings → Secrets and variables → Actions:
   - Variables: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`
   - Secrets: `SUPABASE_SERVICE_ROLE_KEY`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`
4. Restaurar os dados no Supabase novo e aplicar os SQL pendentes: `sintomas-multiplos-localizacao.sql`,
   `perfil-altura.sql` e `remedios-nao-respondido.sql`.
5. No Supabase, Authentication → URL Configuration: colocar o endereço novo (senão "nova senha" não funciona).
6. Rodar "Publicar sem Lovable" e testar no endereço novo.
7. Virada: publicar a cada push; trocar `vite.config.ts`; tirar pacote, textos e arquivos do Lovable;
   atualizar `CLAUDE.md`, `AGENTS.md`, `.env` e `capacitor.config.ts`; gerar novo APK.
8. Avisar as pessoas: instalar pelo endereço novo e entrar uma vez. Só depois desligar o Lovable.
