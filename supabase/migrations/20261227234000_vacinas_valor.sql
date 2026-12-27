-- Vacina: se pagou e quanto. Pode rodar mais de uma vez. Não apaga nada.
alter table public.vaccines
  add column if not exists paid boolean,
  add column if not exists price numeric(10,2);
alter table public.vaccines drop constraint if exists vaccines_price_check;
alter table public.vaccines add constraint vaccines_price_check check (price is null or price >= 0);
notify pgrst, 'reload schema';
