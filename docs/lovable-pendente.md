# Pendente no Lovable (precisa de crédito)

Só falta **uma** mensagem no Lovable, para o banco de dados. Todo o resto já está na `main`.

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
