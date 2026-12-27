-- Vacina marcada (agendada) para um dia. Pode rodar mais de uma vez. Não apaga nada.
alter table public.vaccines
  add column if not exists due_on date,
  add column if not exists due_time text;
alter table public.vaccines drop constraint if exists vaccines_status_check;
alter table public.vaccines add constraint vaccines_status_check
  check (status in ('tomou', 'nao', 'marcada'));
create index if not exists vaccines_due on public.vaccines (owner_id, due_on);
notify pgrst, 'reload schema';
