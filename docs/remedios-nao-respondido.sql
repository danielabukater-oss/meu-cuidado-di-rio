-- Cuidar+ — Remédios: "Não respondido" automático pelo banco + histórico de correções.
-- Aplicar como migration (Lovable). Pode rodar mais de uma vez sem erro.
-- O app já funciona antes disso: ele mesmo mostra "Não respondido" para dose de dia que
-- passou sem resposta. Com esta migration, o banco grava isso sozinho logo depois da
-- meia-noite (horário de Brasília), mesmo com o app fechado, e guarda cada correção.
-- As regras de acesso (can_access 'meds') continuam as mesmas.

-- 1) Nova situação "missed" (= Não respondido).
alter table public.dose_logs drop constraint if exists dose_logs_status_check;
alter table public.dose_logs
  add constraint dose_logs_status_check
  check (status in ('taken', 'skipped', 'snoozed', 'missed'));

-- 2) Histórico de alterações de cada dose (resposta tardia e correções).
create table if not exists public.dose_log_changes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  dose_log_id uuid not null,
  medication_id uuid not null references public.medications(id) on delete cascade,
  scheduled_for text not null,
  old_status text,
  new_status text not null,
  old_recorded_at timestamptz,
  changed_at timestamptz not null default now(),
  changed_by uuid default auth.uid()
);
alter table public.dose_log_changes enable row level security;
drop policy if exists "doses alteracoes" on public.dose_log_changes;
create policy "doses alteracoes" on public.dose_log_changes for select
  using (public.can_access(owner_id, 'meds'));
create index if not exists dose_changes_owner on public.dose_log_changes (owner_id, scheduled_for);
grant select on public.dose_log_changes to authenticated;
grant all on public.dose_log_changes to service_role;

create or replace function public.dose_logs_track_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    insert into public.dose_log_changes
      (owner_id, dose_log_id, medication_id, scheduled_for, old_status, new_status, old_recorded_at)
    values
      (new.owner_id, new.id, new.medication_id, new.scheduled_for, old.status, new.status, old.recorded_at);
  end if;
  return new;
end $$;

drop trigger if exists dose_logs_track_change on public.dose_logs;
create trigger dose_logs_track_change
  after update on public.dose_logs
  for each row execute function public.dose_logs_track_change();

-- 3) Marca como "missed" as doses previstas que terminaram o dia sem resposta.
--    Mesma regra do app (src/lib/med-schedule.ts timesForDay): diário, dias da semana
--    (0 = domingo) ou de X em X horas; respeita início, fim e remédio ativo.
--    Por padrão revê os 3 dias anteriores (se uma execução falhar, a seguinte corrige).
create or replace function public.mark_missed_doses(_days int default 3)
returns int language plpgsql security definer set search_path = public as $$
declare
  _today date := (now() at time zone 'America/Sao_Paulo')::date;
  _day date;
  _n int := 0;
  _c int;
begin
  for _day in select generate_series(_today - _days, _today - 1, interval '1 day')::date loop
    with due as (
      select m.id as medication_id, m.owner_id, t.hhmm
      from public.medications m
      cross join lateral (
        select x as hhmm from unnest(m.times) x
        where coalesce(m.frequency->>'type', 'daily') = 'daily'
           or (m.frequency->>'type' = 'weekdays'
               and extract(dow from _day)::int in (
                 select jsonb_array_elements_text(m.frequency->'days')::int))
        union
        select to_char(
                 make_time(h, coalesce(split_part(m.frequency->>'firstTime', ':', 2), '0')::int, 0),
                 'HH24:MI')
        from generate_series(
               coalesce(split_part(m.frequency->>'firstTime', ':', 1), '0')::int,
               23,
               greatest(1, round(coalesce((m.frequency->>'everyHours')::numeric, 24))::int)
             ) h
        where m.frequency->>'type' = 'interval'
      ) t
      where m.active
        and coalesce(m.frequency->>'type', 'daily') <> 'as_needed'
        and m.start_date <= _day
        and (m.end_date is null or m.end_date >= _day)
        and t.hhmm ~ '^\d{2}:\d{2}$'
    )
    insert into public.dose_logs (owner_id, medication_id, scheduled_for, status, recorded_by, recorded_at)
    select owner_id, medication_id, to_char(_day, 'YYYY-MM-DD') || 'T' || hhmm, 'missed', null, now()
    from due
    on conflict (medication_id, scheduled_for) do update
      set status = 'missed', recorded_at = now(), recorded_by = null
      where public.dose_logs.status = 'snoozed';
    get diagnostics _c = row_count;
    _n := _n + _c;
  end loop;
  return _n;
end $$;

revoke all on function public.mark_missed_doses(int) from public, anon, authenticated;

-- 4) Roda todo dia às 00h05 de Brasília (03h05 UTC), com o app aberto ou fechado.
create extension if not exists pg_cron;
do $$
begin
  if exists (select 1 from cron.job where jobname = 'cuidar-doses-nao-respondidas') then
    perform cron.unschedule('cuidar-doses-nao-respondidas');
  end if;
  perform cron.schedule('cuidar-doses-nao-respondidas', '5 3 * * *',
    'select public.mark_missed_doses(3)');
end $$;

-- Primeira passada (marca os 3 últimos dias já).
select public.mark_missed_doses(3);
