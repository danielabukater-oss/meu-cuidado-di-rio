-- Cuidar+: até 4 pessoas por conta (a titular + 3), cada uma com os seus registros.
-- Ex.: a mãe e os 3 filhos na mesma conta. Pode rodar mais de uma vez.
-- Registros sem person_id continuam sendo da titular (nada muda para quem já usa).

create table if not exists public.people (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  relation text,
  birth_date date,
  blood_type text check (blood_type in ('A','B','AB','O')),
  rh text check (rh in ('+','-')),
  allergies text[] not null default '{}',
  conditions text[] not null default '{}',
  height_cm numeric check (height_cm is null or (height_cm between 40 and 230)),
  position int not null default 1,
  created_at timestamptz not null default now()
);
alter table public.people enable row level security;
drop policy if exists "pessoas da conta" on public.people;
create policy "pessoas da conta" on public.people for all
  using (public.can_access(owner_id)) with check (public.can_access(owner_id));
create index if not exists people_owner on public.people (owner_id, position);

-- No máximo 3 pessoas além da titular.
create or replace function public.people_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.people where owner_id = new.owner_id) >= 3 then
    raise exception 'Limite de 4 pessoas por conta (a titular + 3).';
  end if;
  return new;
end $$;
drop trigger if exists people_limit on public.people;
create trigger people_limit before insert on public.people
  for each row execute function public.people_limit();

-- De quem é cada registro (vazio = titular). Apagar a pessoa apaga os registros dela.
alter table public.medications   add column if not exists person_id uuid references public.people(id) on delete cascade;
alter table public.symptom_logs  add column if not exists person_id uuid references public.people(id) on delete cascade;
alter table public.vital_signs   add column if not exists person_id uuid references public.people(id) on delete cascade;
alter table public.appointments  add column if not exists person_id uuid references public.people(id) on delete cascade;
alter table public.activities    add column if not exists person_id uuid references public.people(id) on delete cascade;

create index if not exists medications_person  on public.medications  (owner_id, person_id);
create index if not exists symptom_logs_person on public.symptom_logs (owner_id, person_id);
create index if not exists vital_signs_person  on public.vital_signs  (owner_id, person_id);
create index if not exists appointments_person on public.appointments (owner_id, person_id);
create index if not exists activities_person   on public.activities   (owner_id, person_id);

grant select, insert, update, delete on public.people to authenticated;
