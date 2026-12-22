-- Cuidar+: banco completo (o que existia no Lovable + os SQL que estavam pendentes).

-- ===== 0000_cuidar_base.sql =====
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text,
  birth_date date,
  emergency_name text,
  emergency_phone text,
  font_scale text NOT NULL DEFAULT 'A',
  high_contrast boolean NOT NULL DEFAULT false,
  consent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own profile select" ON public.profiles FOR SELECT TO authenticated USING (auth.uid() = id);
CREATE POLICY "own profile insert" ON public.profiles FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);
CREATE POLICY "own profile update" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
CREATE POLICY "own profile delete" ON public.profiles FOR DELETE TO authenticated USING (auth.uid() = id);

CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id) VALUES (NEW.id) ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE TYPE public.app_role AS ENUM ('admin', 'user');
CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  role public.app_role NOT NULL,
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own roles" ON public.user_roles FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

CREATE TABLE public.app_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  user_id uuid,
  app_version text,
  level text NOT NULL CHECK (level IN ('error','warn','info','user_report')),
  message text NOT NULL,
  stack text,
  route text,
  user_agent text,
  screen_size text,
  extra jsonb,
  status text NOT NULL DEFAULT 'novo' CHECK (status IN ('novo','em análise','resolvido'))
);
CREATE INDEX app_logs_created_idx ON public.app_logs (created_at DESC);
GRANT INSERT ON public.app_logs TO anon;
GRANT SELECT, INSERT, UPDATE ON public.app_logs TO authenticated;
GRANT ALL ON public.app_logs TO service_role;
ALTER TABLE public.app_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "anon insert logs" ON public.app_logs FOR INSERT TO anon WITH CHECK (user_id IS NULL AND status = 'novo' AND length(message) <= 2000);
CREATE POLICY "user insert logs" ON public.app_logs FOR INSERT TO authenticated WITH CHECK ((user_id IS NULL OR user_id = auth.uid()) AND status = 'novo' AND length(message) <= 2000);
CREATE POLICY "admin read logs" ON public.app_logs FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "admin update logs" ON public.app_logs FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.purge_old_logs() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not allowed';
  END IF;
  DELETE FROM public.app_logs WHERE created_at < now() - interval '30 days';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.purge_old_logs() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.purge_old_logs() TO authenticated, service_role;

-- ===== 0001_etapas_2_a_7.sql =====
-- Cuidar+ — tabelas das etapas 2 a 7.
-- As telas já estão no código e usam exatamente estes nomes e colunas.
-- Regra geral: cada registro pertence ao idoso (owner_id). O idoso e as pessoas
-- autorizadas por ele (care_links) acessam; ninguém mais. Nada de dado de saúde em app_logs.

-- ---------- Vínculos de cuidado (família / cuidadores) ----------
create table if not exists public.care_links (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,      -- idoso
  member_id uuid references auth.users(id) on delete cascade,              -- familiar (quando aceitar)
  invite_code text unique default upper(substr(md5(random()::text), 1, 6)),
  name text not null,
  relation text,
  role text not null default 'acompanhante' check (role in ('administrador','acompanhante','cuidador')),
  can_meds boolean not null default true,
  can_symptoms boolean not null default false,
  can_vitals boolean not null default true,
  can_appointments boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.care_links enable row level security;

-- Quem pode ver/editar os dados de um idoso
create or replace function public.can_access(_owner uuid, _area text default null)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() = _owner or exists (
    select 1 from public.care_links c
    where c.owner_id = _owner and c.member_id = auth.uid()
      and (c.role = 'administrador' or _area is null
        or (_area = 'meds' and c.can_meds) or (_area = 'symptoms' and c.can_symptoms)
        or (_area = 'vitals' and c.can_vitals) or (_area = 'appointments' and c.can_appointments))
  );
$$;

create policy "dono e familia veem vinculos" on public.care_links for select
  using (auth.uid() = owner_id or auth.uid() = member_id);
create policy "dono gerencia vinculos" on public.care_links for all
  using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

-- ---------- Contatos de emergência (SOS) ----------
create table if not exists public.emergency_contacts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  relation text,
  phone text not null,
  priority int not null default 1,
  created_at timestamptz not null default now()
);
alter table public.emergency_contacts enable row level security;
create policy "contatos" on public.emergency_contacts for all
  using (public.can_access(owner_id)) with check (public.can_access(owner_id));

-- ---------- Remédios ----------
create table if not exists public.medications (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  dosage text not null,
  pills numeric not null default 1,
  purpose text,
  photo_url text,
  times text[] not null default '{}',                 -- {"08:00","20:00"}
  frequency jsonb not null default '{"type":"daily"}', -- ver src/lib/med-schedule.ts (Frequency)
  start_date date not null default current_date,
  end_date date,
  stock numeric,
  doctor text,
  active boolean not null default true,
  is_example boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.medications enable row level security;
create policy "remedios" on public.medications for all
  using (public.can_access(owner_id, 'meds')) with check (public.can_access(owner_id, 'meds'));

create table if not exists public.dose_logs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  medication_id uuid not null references public.medications(id) on delete cascade,
  scheduled_for text not null,                          -- "2026-12-10T08:00" (horário local)
  status text not null check (status in ('taken','skipped','snoozed')),
  recorded_by uuid default auth.uid(),
  recorded_at timestamptz not null default now(),
  unique (medication_id, scheduled_for)
);
alter table public.dose_logs enable row level security;
create policy "doses" on public.dose_logs for all
  using (public.can_access(owner_id, 'meds')) with check (public.can_access(owner_id, 'meds'));

-- ---------- Como estou ----------
create table if not exists public.symptom_logs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  symptom text not null,
  intensity int check (intensity between 1 and 10),
  body_region text,
  factors text[] not null default '{}',
  note text,
  logged_at timestamptz not null default now(),
  recorded_by uuid default auth.uid()
);
alter table public.symptom_logs enable row level security;
create policy "sintomas" on public.symptom_logs for all
  using (public.can_access(owner_id, 'symptoms')) with check (public.can_access(owner_id, 'symptoms'));

-- ---------- Sinais vitais (formato VitalReading de src/lib/native-health.ts) ----------
create table if not exists public.vital_signs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  tipo text not null check (tipo in ('pressao','glicemia','batimentos','saturacao','temperatura','peso','passos','sono')),
  valor numeric not null,
  valor2 numeric,
  unidade text not null,
  medido_em timestamptz not null default now(),
  origem text not null default 'manual' check (origem in ('manual','apple_health','health_connect')),
  id_externo text,
  recorded_by uuid default auth.uid(),
  unique (owner_id, origem, id_externo)
);
alter table public.vital_signs enable row level security;
create policy "sinais" on public.vital_signs for all
  using (public.can_access(owner_id, 'vitals')) with check (public.can_access(owner_id, 'vitals'));

-- ---------- Consultas ----------
create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  doctor text not null,
  specialty text,
  place text,
  starts_at timestamptz not null,
  questions text[] not null default '{}',
  notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.appointments enable row level security;
create policy "consultas" on public.appointments for all
  using (public.can_access(owner_id, 'appointments')) with check (public.can_access(owner_id, 'appointments'));

-- ---------- Atividades e amigos ----------
create table if not exists public.activities (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  starts_at timestamptz not null,
  place text,
  friend_name text,
  friend_phone text,
  created_at timestamptz not null default now()
);
alter table public.activities enable row level security;
create policy "atividades" on public.activities for all
  using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

create index if not exists dose_logs_owner_day on public.dose_logs (owner_id, scheduled_for);
create index if not exists vital_owner_time on public.vital_signs (owner_id, medido_em desc);
create index if not exists symptom_owner_time on public.symptom_logs (owner_id, logged_at desc);

-- ---------- Ficha de saúde do perfil (tipo sanguíneo etc.) ----------
create table if not exists public.health_profiles (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  phone text,
  address text,
  blood_type text check (blood_type in ('A','B','AB','O')),
  rh text check (rh in ('+','-')),
  allergies text[] not null default '{}',
  conditions text[] not null default '{}',
  health_plan text,
  health_plan_number text,
  emergency_notes text,
  updated_at timestamptz not null default now()
);
alter table public.health_profiles enable row level security;
create policy "ficha" on public.health_profiles for all
  using (public.can_access(owner_id)) with check (public.can_access(owner_id));


-- ===== 0002_grants_etapas_2_a_7.sql =====
grant select, insert, update, delete on public.care_links, public.emergency_contacts, public.medications, public.dose_logs, public.symptom_logs, public.vital_signs, public.appointments, public.activities, public.health_profiles to authenticated;
grant all on public.care_links, public.emergency_contacts, public.medications, public.dose_logs, public.symptom_logs, public.vital_signs, public.appointments, public.activities, public.health_profiles to service_role;

-- ===== 0003_sintomas_multiplos_intensidade_0.sql =====
-- Cuidar+ — "Como estou" com vários sintomas no mesmo registro + data/hora + local.
-- Aplicar como migration. O código já funciona antes disso (salva sem local),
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

-- ===== 0004_pessoas_por_conta.sql =====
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


-- ===== sintomas-multiplos-localizacao.sql =====
-- Cuidar+ — "Como estou" com vários sintomas no mesmo registro + data/hora + local.
-- Aplicar como migration. O código já funciona antes disso (salva sem local),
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


-- ===== perfil-altura.sql =====
-- Cuidar+: altura na ficha de saúde (para o IMC do peso).
-- Sem esta coluna o app funciona: a altura fica guardada só no celular.
-- Pode rodar mais de uma vez.
alter table public.health_profiles
  add column if not exists height_cm numeric
  check (height_cm is null or (height_cm between 100 and 230));


-- ===== remedios-nao-respondido.sql =====
-- Cuidar+ — Remédios: "Não respondido" automático pelo banco + histórico de correções.
-- Aplicar como migration. Pode rodar mais de uma vez sem erro.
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

