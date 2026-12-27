-- Cuidar junto: a dona da conta convida outra pessoa (com o e-mail dela) para ver e anotar
-- no mesmo cadastro. Pode rodar mais de uma vez sem erro.
-- O código do convite vale 7 dias, serve uma vez só e some depois de aceito.

alter table public.care_links
  add column if not exists owner_name text,
  add column if not exists expires_at timestamptz;

-- Vínculo só nasce pelo convite aceito: o app lê e apaga, mas não cria nem muda direto.
revoke insert, update on public.care_links from authenticated;
grant select, delete on public.care_links to authenticated;
drop policy if exists "convidado sai do cadastro" on public.care_links;
create policy "convidado sai do cadastro" on public.care_links for delete to authenticated
  using (auth.uid() = member_id);

-- Cria o convite e devolve o código. Convite novo para o mesmo nome troca o antigo.
create or replace function public.share_create(_name text)
returns text language plpgsql security definer set search_path = public as $$
declare
  _me uuid := auth.uid();
  _n text := left(btrim(coalesce(_name, '')), 60);
  _code text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
begin
  if _me is null then raise exception 'sem sessao'; end if;
  if length(_n) < 2 then raise exception 'sem nome'; end if;
  delete from public.care_links
    where owner_id = _me and member_id is null
      and (expires_at is null or expires_at < now() or lower(name) = lower(_n));
  if (select count(*) from public.care_links where owner_id = _me) >= 5 then
    raise exception 'limite';
  end if;
  insert into public.care_links (owner_id, name, role, invite_code, expires_at, owner_name)
  values (_me, _n, 'administrador', _code, now() + interval '7 days',
          (select full_name from public.profiles where id = _me));
  return _code;
end $$;

-- Quem convidou (só o nome), para a pessoa decidir antes de aceitar.
create or replace function public.share_info(_code text)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif(btrim(owner_name), ''), 'Sua família') from public.care_links
  where auth.uid() is not null and invite_code = upper(btrim(_code)) and member_id is null
    and expires_at > now() and owner_id <> auth.uid();
$$;

-- Aceita: a conta que está entrando passa a ver e anotar no cadastro de quem convidou.
create or replace function public.share_accept(_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  _me uuid := auth.uid();
  _l public.care_links;
begin
  if _me is null then raise exception 'sem sessao'; end if;
  select * into _l from public.care_links
    where invite_code = upper(btrim(_code)) and member_id is null and expires_at > now()
    for update;
  if _l.id is null or _l.owner_id = _me then return null; end if;
  delete from public.care_links where owner_id = _l.owner_id and member_id = _me;
  update public.care_links set member_id = _me, invite_code = null, expires_at = null
    where id = _l.id;
  return _l.owner_id;
end $$;

revoke execute on function public.share_create(text), public.share_info(text), public.share_accept(text) from public, anon;
grant execute on function public.share_create(text), public.share_info(text), public.share_accept(text) to authenticated;

-- O que faltava para o cadastro ser o mesmo: exercícios e o nome da titular (só leitura).
drop policy if exists "atividades" on public.activities;
create policy "atividades" on public.activities for all
  using (public.can_access(owner_id)) with check (public.can_access(owner_id));
drop policy if exists "convidado le o nome da titular" on public.profiles;
create policy "convidado le o nome da titular" on public.profiles for select to authenticated
  using (public.can_access(id));

notify pgrst, 'reload schema';
