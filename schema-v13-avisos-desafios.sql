-- GOLIRA v13 - Avisos de desafio. Pode rodar mais de uma vez.
-- avisado_em: o aviso de "desafio novo" sai uma única vez por desafio.
-- challenges: a pessoa pode desligar os avisos de desafio em Configurações.
alter table public.challenges add column if not exists avisado_em timestamptz;
alter table public.notification_prefs add column if not exists challenges boolean not null default true;
