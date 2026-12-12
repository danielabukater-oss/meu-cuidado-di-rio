# Pendente no Lovable (precisa de crédito)

Faltam **três** mensagens no Lovable, só de banco de dados (uma por vez). Todo o resto já
está na `main`.

## 1. Remédios: "Não respondido" automático e histórico de correções

Sem ela, o app funciona: a Agenda, o Histórico e os Relatórios já mostram "Não respondido"
para a dose de um dia que passou sem resposta (o app calcula na hora). Com ela, o banco grava
isso sozinho às 00h05 (Brasília), mesmo com o app fechado, e guarda cada correção (aparece
em "Alterações" no Histórico).

O SQL (`docs/remedios-nao-respondido.sql`) foi testado num Postgres 16: roda duas vezes sem
erro; marca diário, dias da semana e "de X em X horas" iguais ao app; não mexe em dose
tomada/não tomada, nem em "quando precisar", remédio desativado ou que já acabou.

### Mensagem para colar no chat do Lovable

```
Tarefa curta, só banco de dados. NÃO altere telas nem componentes.

1. Crie e aplique uma migration com o conteúdo exato do arquivo
   docs/remedios-nao-respondido.sql (já está no repositório). Ele:
   - aceita o status 'missed' em dose_logs;
   - cria a tabela dose_log_changes (só leitura pelo app, RLS can_access 'meds') e o
     gatilho que grava cada mudança de status;
   - cria a função mark_missed_doses() e agenda no pg_cron todo dia 03:05 UTC.
2. Regenere os tipos do Supabase (src/integrations/supabase/types.ts).

Só isso. O código que usa isso já está pronto e funciona com ou sem esta migration.
```

## 2. Como estou: vários sintomas no mesmo registro

Sem ela, o app funciona, mas em "Como estou" vários sintomas anotados juntos não aparecem
no mesmo cartão e não há o botão "Ver no mapa".

O SQL (`docs/sintomas-multiplos-localizacao.sql`) foi testado num Postgres 16: roda sem erro,
pode rodar de novo e mantém a regra de acesso "sintomas". Nenhuma mudança de código é
necessária depois.

## Mensagem para colar no chat do Lovable

```
Tarefa curta, só banco de dados. NÃO altere telas nem componentes.

1. Crie e aplique esta migration (as políticas RLS continuam as mesmas):

alter table public.symptom_logs
  add column if not exists entry_id uuid,
  add column if not exists latitude double precision,
  add column if not exists longitude double precision,
  add column if not exists accuracy_m double precision;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'symptom_logs_lat_chk') then
    alter table public.symptom_logs
      add constraint symptom_logs_lat_chk check (latitude is null or latitude between -90 and 90);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'symptom_logs_lon_chk') then
    alter table public.symptom_logs
      add constraint symptom_logs_lon_chk check (longitude is null or longitude between -180 and 180);
  end if;
end $$;

create index if not exists symptom_entry on public.symptom_logs (owner_id, entry_id);

2. Regenere os tipos do Supabase (src/integrations/supabase/types.ts).

Só isso. O código que usa essas colunas já está pronto e trata a falta delas.
```

## Depois de aplicar
1. Publish → Update no Lovable.
2. Abrir "Como estou", anotar 2 sintomas juntos e permitir a localização.
3. No histórico, os dois sintomas devem aparecer no mesmo cartão, com o botão "Ver no mapa".


## 3. Perfil: altura na ficha de saúde (IMC)

Sem ela, o app funciona: a altura fica guardada só no celular (em outro celular ela é pedida
de novo). Com ela, a altura vai para o banco junto da ficha de saúde. O peso já é gravado
como medição (`vital_signs`, tipo `peso`) e não precisa de mudança.

### Mensagem para colar no chat do Lovable

```
Tarefa curta, só banco de dados. NÃO altere telas nem componentes.

1. Crie e aplique uma migration com o conteúdo exato do arquivo docs/perfil-altura.sql
   (adiciona a coluna height_cm numeric em public.health_profiles).
2. Regenere os tipos do Supabase (src/integrations/supabase/types.ts).

Só isso. O código que usa a coluna já está pronto e funciona com ou sem ela.
```


## ~~4. Várias pessoas na conta (até 4: a titular + 3)~~ — FEITO em 12/12/2026 (commit 41c6b19)

Sem ela, o app funciona como hoje (só a titular). Com ela, aparece **Perfil → Pessoas** e o
"Para quem?" na tela inicial; cada pessoa tem os seus remédios, sintomas, medições, consultas
e exercícios. Os registros de hoje continuam da titular.

O SQL (`docs/pessoas.sql`) foi testado num Postgres 16: roda duas vezes sem erro, barra a 5ª
pessoa e, ao apagar uma pessoa, apaga os registros dela.

### Mensagem para colar no chat do Lovable

```
Tarefa curta, só banco de dados. NÃO altere telas nem componentes.

1. Crie e aplique uma migration com o conteúdo exato do arquivo docs/pessoas.sql
   (tabela public.people com RLS can_access, limite de 3 pessoas além da titular e a
   coluna person_id em medications, symptom_logs, vital_signs, appointments e activities).
2. Regenere os tipos do Supabase (src/integrations/supabase/types.ts).

Só isso. O código que usa isso já está pronto e funciona com ou sem esta migration.
```
