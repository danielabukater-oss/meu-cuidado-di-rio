-- Avisos no celular com o app fechado (consulta, vacina e remédio acabando).
-- Pode rodar mais de uma vez. Não apaga nem muda nenhuma anotação.
-- As três tabelas são só do servidor: o app não lê nem grava nelas; tudo passa pela função "avisos".
create extension if not exists pg_net;

-- Chaves dos avisos. Nascem aqui dentro (a dos navegadores, na primeira vez que a função roda).
create table if not exists public.push_config (
  id int primary key default 1 check (id = 1),
  cron_key text not null
    default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  public_key text,
  private_jwk jsonb
);
insert into public.push_config (id) values (1) on conflict (id) do nothing;

-- Celulares que aceitaram receber avisos.
create table if not exists public.push_subs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  -- Cadastro que estava aberto (Cuidar junto). O acesso é conferido de novo a cada envio.
  owner_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  kinds text[] not null default '{consultas,vacinas,estoque}',
  tz text not null default 'America/Sao_Paulo',
  created_at timestamptz not null default now()
);
create index if not exists push_subs_user on public.push_subs (user_id);

-- O que já foi avisado em cada celular, para não repetir.
create table if not exists public.push_sent (
  sub_id uuid not null references public.push_subs(id) on delete cascade,
  key text not null,
  sent_at timestamptz not null default now(),
  primary key (sub_id, key)
);

alter table public.push_config enable row level security;
alter table public.push_subs enable row level security;
alter table public.push_sent enable row level security;
revoke all on public.push_config, public.push_subs, public.push_sent from public, anon, authenticated;
grant all on public.push_config, public.push_subs, public.push_sent to service_role;

-- A cada 15 minutos, só quando há celular ligado, chama a função "avisos".
do $$
begin
  if exists (select 1 from cron.job where jobname = 'cuidar-avisos') then
    perform cron.unschedule('cuidar-avisos');
  end if;
  perform cron.schedule('cuidar-avisos', '*/15 * * * *', $job$
    select net.http_post(
      url := 'https://anynxwhodfdmvhiwsdgy.supabase.co/functions/v1/avisos',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-avisos-chave', c.cron_key),
      body := '{"action":"rodar"}'::jsonb,
      timeout_milliseconds := 60000)
    from public.push_config c
    where exists (select 1 from public.push_subs)
  $job$);
end $$;

notify pgrst, 'reload schema';
