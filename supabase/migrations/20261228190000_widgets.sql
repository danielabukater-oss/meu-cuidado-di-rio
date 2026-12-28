-- Widgets do app Android: leem o dia das pessoas com o app fechado. Só leitura.
-- Cada celular tem uma chave própria, trocada por um código no banco (sha256): a chave em si não
-- fica guardada aqui. Ela sai ao tocar em "Sair" e perde a validade com 90 dias sem uso.
-- Pode rodar mais de uma vez sem erro. Não apaga nada.

create table if not exists public.widget_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  key_hash text not null unique,
  created_at timestamptz not null default now(),
  used_at timestamptz not null default now()
);
-- RLS ligado e nenhuma regra: ninguém lê nem grava direto, só pelas funções abaixo.
alter table public.widget_keys enable row level security;
revoke all on public.widget_keys from public, anon, authenticated;
create index if not exists widget_keys_user on public.widget_keys (user_id, used_at);

-- Cria a chave deste celular para quem está logado. Guarda no máximo 10 por conta.
create or replace function public.widget_key()
returns text language plpgsql security definer set search_path = public as $$
declare
  _me uuid := auth.uid();
  _k text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if _me is null then raise exception 'sem sessao'; end if;
  delete from public.widget_keys where user_id = _me and (
    used_at < now() - interval '90 days'
    or id in (select id from public.widget_keys where user_id = _me order by used_at desc offset 9));
  insert into public.widget_keys (user_id, key_hash)
    values (_me, encode(sha256(convert_to(_k, 'UTF8')), 'hex'));
  return _k;
end $$;

-- "Sair da conta": o celular devolve a própria chave.
create or replace function public.widget_key_drop(_k text)
returns void language sql volatile security definer set search_path = public as $$
  delete from public.widget_keys where key_hash = encode(sha256(convert_to(_k, 'UTF8')), 'hex');
$$;

-- O que os widgets mostram, de um cadastro. Sem chave válida ou sem acesso: null.
-- O acesso é conferido a cada busca, então tirar alguém de "Cuidar junto" vale na hora.
create or replace function public.widget_feed(_k text, _owner uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  _me uuid;
  _from date := (now() at time zone 'America/Sao_Paulo')::date - 7;
begin
  update public.widget_keys k set used_at = now()
    from auth.users u
    where k.key_hash = encode(sha256(convert_to(_k, 'UTF8')), 'hex')
      and k.used_at > now() - interval '90 days'
      and u.id = k.user_id and (u.banned_until is null or u.banned_until < now())
    returning k.user_id into _me;
  if _me is null then return null; end if;
  if _me <> _owner and not exists (
    select 1 from public.care_links c
    where c.owner_id = _owner and c.member_id = _me and c.role = 'administrador') then
    return null;
  end if;
  return jsonb_build_object(
    'meds', coalesce((select jsonb_agg(jsonb_build_object(
        'id', id, 'p', person_id, 'name', name, 'dosage', dosage, 'times', times,
        'freq', frequency, 'from', start_date, 'to', end_date, 'on', active) order by name)
      from public.medications where owner_id = _owner), '[]'),
    'doses', coalesce((select jsonb_agg(jsonb_build_object(
        'm', medication_id, 'at', scheduled_for, 's', status))
      from public.dose_logs where owner_id = _owner and scheduled_for >= _from::text), '[]'),
    'next', coalesce((select jsonb_agg(x order by x->>'at') from (
        select jsonb_build_object('k', 'consulta', 'p', person_id, 'at', starts_at,
          'title', doctor, 'more', specialty) x
        from public.appointments
        where owner_id = _owner and starts_at between now() - interval '2 hours' and now() + interval '400 days'
        union all
        select jsonb_build_object('k', 'vacina', 'p', person_id, 'at', due_on::text, 'time', due_time,
          'title', name, 'more', dose)
        from public.vaccines
        where owner_id = _owner and status = 'marcada' and due_on >= _from + 7
        union all
        select jsonb_build_object('k', 'exercicio', 'p', person_id, 'at', starts_at,
          'title', kind, 'more', place)
        from public.activities
        where owner_id = _owner and starts_at between now() and now() + interval '60 days'
      ) t), '[]'),
    'vitals', coalesce((select jsonb_agg(jsonb_build_object(
        'p', person_id, 'k', tipo, 'v', valor, 'v2', valor2, 'at', medido_em)) from (
        select distinct on (person_id, tipo) person_id, tipo, valor, valor2, medido_em
        from public.vital_signs
        where owner_id = _owner and tipo in ('pressao', 'glicemia', 'temperatura', 'saturacao', 'peso')
          and medido_em > now() - interval '90 days'
        order by person_id, tipo, medido_em desc) t), '[]'),
    'feel', coalesce((select jsonb_agg(jsonb_build_object(
        'p', person_id, 'title', symptom, 'n', intensity, 'at', logged_at)) from (
        select distinct on (person_id) person_id, symptom, intensity, logged_at
        from public.symptom_logs
        where owner_id = _owner and logged_at > now() - interval '30 days'
        order by person_id, logged_at desc) t), '[]')
  );
end $$;

revoke execute on function public.widget_key(), public.widget_key_drop(text), public.widget_feed(text, uuid) from public, anon, authenticated;
grant execute on function public.widget_key() to authenticated;
-- O widget busca com o app fechado, sem a sessão da pessoa: quem libera é a chave.
grant execute on function public.widget_key_drop(text), public.widget_feed(text, uuid) to anon, authenticated;

notify pgrst, 'reload schema';
