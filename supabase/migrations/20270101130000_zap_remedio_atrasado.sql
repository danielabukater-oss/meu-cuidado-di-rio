-- Cuidar junto: aviso de remédio atrasado por WhatsApp (CallMeBot). Pode rodar mais de uma vez.
-- Não apaga nem muda nenhuma anotação. As três tabelas são só do servidor (têm a chave de cada
-- número): o app não lê nem grava nelas; tudo passa pela função "zap".
create table if not exists public.zap_config (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  wait_min int not null default 30 check (wait_min between 15 and 240),
  show_med boolean not null default false,
  tz text not null default 'America/Sao_Paulo'
);

-- Quem recebe. A chave vale só para aquele número: cada pessoa pede a dela ao CallMeBot.
create table if not exists public.zap_contacts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  phone text not null,
  apikey text,
  -- De quem avisar: id da pessoa, ou "eu" para a titular.
  people text[] not null default '{}',
  -- O CallMeBot recusou a chave: para de tentar até trocar.
  bad_key boolean not null default false,
  tested_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists zap_contacts_owner on public.zap_contacts (owner_id);

-- O que já foi avisado para cada número, para não repetir.
create table if not exists public.zap_sent (
  contact_id uuid not null references public.zap_contacts(id) on delete cascade,
  key text not null,
  tries int not null default 1,
  ok boolean not null default false,
  sent_at timestamptz not null default now(),
  primary key (contact_id, key)
);

alter table public.zap_config enable row level security;
alter table public.zap_contacts enable row level security;
alter table public.zap_sent enable row level security;
revoke all on public.zap_config, public.zap_contacts, public.zap_sent from public, anon, authenticated;
grant all on public.zap_config, public.zap_contacts, public.zap_sent to service_role;

-- A cada 5 minutos, só quando alguém recebe, chama a função "zap" (mesma chave dos avisos).
do $$
begin
  if exists (select 1 from cron.job where jobname = 'cuidar-zap') then
    perform cron.unschedule('cuidar-zap');
  end if;
  perform cron.schedule('cuidar-zap', '*/5 * * * *', $job$
    select net.http_post(
      url := 'https://anynxwhodfdmvhiwsdgy.supabase.co/functions/v1/zap',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-avisos-chave', c.cron_key),
      body := '{"action":"rodar"}'::jsonb,
      timeout_milliseconds := 60000)
    from public.push_config c
    where exists (select 1 from public.zap_contacts where apikey is not null and not bad_key)
  $job$);
end $$;

notify pgrst, 'reload schema';
