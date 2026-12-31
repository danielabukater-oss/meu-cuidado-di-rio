-- A função "avisos" precisa ler as vacinas marcadas. Só leitura, só para o servidor.
grant select on public.vaccines to service_role;
