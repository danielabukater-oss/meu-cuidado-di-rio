-- Vacinas (caderneta de cada pessoa) e até 5 pessoas por conta (a titular + 4).
-- Pode rodar mais de uma vez sem erro. Não apaga nada.

create table if not exists public.vaccines (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  person_id uuid references public.people(id) on delete cascade,
  -- Dose do calendário (ex.: "penta-1"), dose que se repete ("dt@2026-12-27") ou vazio (outra vacina).
  code text,
  name text not null check (length(btrim(name)) between 1 and 80),
  dose text,
  status text not null default 'tomou' check (status in ('tomou', 'nao')),
  taken_on date,
  place text,
  recorded_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.vaccines enable row level security;
drop policy if exists "vacinas" on public.vaccines;
create policy "vacinas" on public.vaccines for all to authenticated
  using (public.can_access(owner_id)) with check (public.can_access(owner_id));
create index if not exists vaccines_person on public.vaccines (owner_id, person_id);
-- Duas pessoas anotando juntas não criam a mesma dose duas vezes.
create unique index if not exists vaccines_dose
  on public.vaccines (owner_id, coalesce(person_id, owner_id), code) where code is not null;
grant select, insert, update, delete on public.vaccines to authenticated;

create or replace function public.people_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.people where owner_id = new.owner_id) >= 4 then
    raise exception 'Limite de 5 pessoas por conta (a titular + 4).';
  end if;
  return new;
end $$;

notify pgrst, 'reload schema';
