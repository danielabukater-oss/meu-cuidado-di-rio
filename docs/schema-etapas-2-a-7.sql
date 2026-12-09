-- Cuidar+ — tabelas das etapas 2 a 7, prontas para o Lovable aplicar como migration.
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
