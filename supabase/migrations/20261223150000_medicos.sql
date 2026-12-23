-- Cuidar+: cadastro de médicos (nome e especialidade), para escolher na hora de agendar.
-- Um cadastro por conta, usado por todas as pessoas dela. Pode rodar mais de uma vez.
create table if not exists public.doctors (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  specialty text,
  place text,
  phone text,
  created_at timestamptz not null default now()
);
alter table public.doctors enable row level security;
drop policy if exists "medicos" on public.doctors;
create policy "medicos" on public.doctors for all
  using (public.can_access(owner_id, 'appointments'))
  with check (public.can_access(owner_id, 'appointments'));
create index if not exists doctors_owner on public.doctors (owner_id);
grant select, insert, update, delete on public.doctors to authenticated;
grant all on public.doctors to service_role;
notify pgrst, 'reload schema';
