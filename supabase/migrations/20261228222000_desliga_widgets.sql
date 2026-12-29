-- Os widgets saíram do app (28/12/2026): fecha a leitura do banco sem login.
-- Apaga só as chaves dos widgets; nenhum dado de pessoa. Pode rodar mais de uma vez.
drop function if exists public.widget_feed(text, uuid);
drop function if exists public.widget_key();
drop function if exists public.widget_key_drop(text);
drop table if exists public.widget_keys;
notify pgrst, 'reload schema';
