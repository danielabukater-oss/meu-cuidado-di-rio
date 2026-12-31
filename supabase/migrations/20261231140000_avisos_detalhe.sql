-- Avisos no celular: quanto cada tipo mostra e de quem avisar. Pode rodar mais de uma vez.
-- Sem escolha (celular ligado antes desta mudança), o aviso continua sem nome nenhum.
alter table public.push_subs
  add column if not exists levels jsonb not null default '{}'::jsonb,
  -- Pessoas que não avisam neste celular: id da pessoa, ou "eu" para a titular.
  add column if not exists skip text[] not null default '{}';
notify pgrst, 'reload schema';
