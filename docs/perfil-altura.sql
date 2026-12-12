-- Cuidar+: altura na ficha de saúde (para o IMC do peso).
-- Sem esta coluna o app funciona: a altura fica guardada só no celular.
-- Pode rodar mais de uma vez.
alter table public.health_profiles
  add column if not exists height_cm numeric
  check (height_cm is null or (height_cm between 100 and 230));
