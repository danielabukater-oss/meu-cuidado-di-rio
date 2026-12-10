# Como o Cuidar+ vai ao ar

**Você escreve no Claude → Claude coloca na `main` do GitHub → Lovable sincroniza → Lovable publica.**

1. Claude faz a mudança, roda tipos, testes e build, e dá push na `main` (nunca force push).
2. O GitHub confere de novo (aba *Actions*, "Verificar").
3. O Lovable puxa a `main` sozinho (Project settings → Git → GitHub → branch `main`).
4. O Claude publica pelo Lovable (não gasta crédito). Se não der, toque em **Publish → Update**.

Mudança de banco de dados é a única coisa que precisa do Lovable (e de crédito):
o SQL fica em `docs/` e é pedido ao Lovable só com autorização.
