-- Cuidar+ — "Como estou" com vários sintomas no mesmo registro + data/hora + local.
-- Aplicar como migration (Lovable). O código já funciona antes disso (salva sem local),
-- e passa a guardar o local e o agrupamento assim que estas colunas existirem.
-- Pode rodar mais de uma vez sem erro.
-- Uma linha por sintoma; as linhas do mesmo registro têm o mesmo entry_id.
-- As regras de acesso (RLS "sintomas", can_access 'symptoms') continuam as mesmas.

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

alter table public.symptom_logs drop constraint if exists symptom_logs_intensity_check;
alter table public.symptom_logs add constraint symptom_logs_intensity_check check (intensity is null or (intensity between 0 and 10));