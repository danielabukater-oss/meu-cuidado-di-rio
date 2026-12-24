-- Integração com Saúde (Apple Saúde e Health Connect): novos tipos de medição e de onde cada uma veio.
-- Só acrescenta; não muda nem apaga nada do que já existe. Pode rodar mais de uma vez.

alter table public.vital_signs drop constraint if exists vital_signs_tipo_check;
alter table public.vital_signs add constraint vital_signs_tipo_check check (tipo in (
  'pressao','glicemia','batimentos','saturacao','temperatura','peso','passos','sono',
  'altura','gordura','distancia','calorias','atividade'
));

alter table public.vital_signs
  add column if not exists fonte text,     -- app ou aparelho de origem ("Samsung Health", "Apple Watch de Ana")
  add column if not exists aparelho text,  -- watch, phone, scale... quando o celular informa
  add column if not exists detalhe text,   -- "Caminhada · 2,1 km", "mín. 52 · máx. 131"
  add column if not exists fim timestamptz; -- fim do sono ou do exercício

notify pgrst, 'reload schema';
