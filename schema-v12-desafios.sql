-- GOLIRA v12 - Desafios da matilha + selos no perfil. Pode rodar mais de uma vez.
-- Dois formatos: COLETIVO (a matilha inteira soma pra uma meta) e PESSOAL (cada um entra com "TÔ DENTRO").
-- Só o ADM cria. Progresso é calculado dos registros que já existem (água, treino, junk), dia de Brasília.

create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  kind text not null check (kind in ('coletivo', 'pessoal')),
  metric text not null check (metric in ('treino', 'agua', 'junk')),
  title text not null check (char_length(title) between 3 and 80),
  description text not null default '' check (char_length(description) <= 240),
  badge text not null default '🏅' check (char_length(badge) between 1 and 8),
  target integer not null check (target between 1 and 200),
  starts_on date not null,
  ends_on date not null,
  status text not null default 'ativo' check (status in ('ativo', 'encerrado')),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on and ends_on <= starts_on + 30)
);

create table if not exists public.challenge_members (
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);

-- selos ganhos (guarda título e emoji, então continua valendo se o desafio for apagado)
create table if not exists public.challenge_badges (
  user_id uuid not null references public.profiles(id) on delete cascade,
  challenge_id uuid not null,
  badge text not null,
  title text not null,
  earned_at timestamptz not null default now(),
  primary key (user_id, challenge_id)
);

alter table public.challenges enable row level security;
alter table public.challenge_members enable row level security;
alter table public.challenge_badges enable row level security; -- sem políticas: só funções do servidor

drop policy if exists "desafios: ler do meu grupo" on public.challenges;
create policy "desafios: ler do meu grupo" on public.challenges for select to authenticated
  using (group_id = public.my_group_id());
drop policy if exists "desafios: ADM cria" on public.challenges;
create policy "desafios: ADM cria" on public.challenges for insert to authenticated
  with check (public.is_admin() and group_id = public.my_group_id());
drop policy if exists "desafios: ADM apaga" on public.challenges;
create policy "desafios: ADM apaga" on public.challenges for delete to authenticated
  using (public.is_admin() and group_id = public.my_group_id());

drop policy if exists "participantes: ler do meu grupo" on public.challenge_members;
create policy "participantes: ler do meu grupo" on public.challenge_members for select to authenticated
  using (exists (select 1 from public.challenges c where c.id = challenge_id));
drop policy if exists "participantes: entrar" on public.challenge_members;
create policy "participantes: entrar" on public.challenge_members for insert to authenticated
  with check (user_id = auth.uid() and exists (
    select 1 from public.challenges c
    where c.id = challenge_id and c.kind = 'pessoal' and c.status = 'ativo'
      and c.ends_on >= (now() at time zone 'America/Sao_Paulo')::date));
drop policy if exists "participantes: sair" on public.challenge_members;
create policy "participantes: sair" on public.challenge_members for delete to authenticated
  using (user_id = auth.uid());

revoke all on public.challenges, public.challenge_members, public.challenge_badges from anon, authenticated;
grant select, delete on public.challenges to authenticated;
grant insert (kind, metric, title, description, badge, target, starts_on, ends_on) on public.challenges to authenticated;
grant select, delete on public.challenge_members to authenticated;
grant insert (challenge_id) on public.challenge_members to authenticated;

-- grupo, autor e status não vêm do aplicativo
create or replace function public.challenges_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.group_id := (select group_id from public.profiles where id = auth.uid());
  new.created_by := auth.uid();
  new.status := 'ativo';
  new.created_at := now();
  return new;
end;
$$;
drop trigger if exists challenges_bi on public.challenges;
create trigger challenges_bi before insert on public.challenges
  for each row execute function public.challenges_before_insert();

-- Quantos dias da pessoa contam no desafio. Só é chamada por outras funções (ninguém chama direto).
--  treino: dia com treino concluído ou check de treino
--  agua:   dia que bateu a meta de água do perfil (3000 ml se não tiver)
--  junk:   dia JÁ ENCERRADO, com algum registro no app (água ou treino) e sem marcar "comi junk"
create or replace function public.dias_ok(p_user uuid, p_metric text, p_from date, p_to date)
returns integer language sql stable security definer set search_path = '' as $$
  with hoje as (select (now() at time zone 'America/Sao_Paulo')::date d),
  dias as (
    select p_from + i as d from generate_series(0, (select least(p_to, hoje.d) from hoje) - p_from) i
  ),
  treino as (
    select (finished_at at time zone 'America/Sao_Paulo')::date d
      from public.workout_sessions where user_id = p_user and finished_at is not null
    union
    select logged_on from public.habit_logs where user_id = p_user and habit = 'workout'
  ),
  agua as (
    select (logged_at at time zone 'America/Sao_Paulo')::date d, sum(amount_ml) ml
      from public.water_logs where user_id = p_user group by 1
  )
  select (case p_metric
    when 'treino' then (select count(*) from dias where dias.d in (select d from treino))
    when 'agua' then (select count(*) from dias join agua on agua.d = dias.d
        where agua.ml >= coalesce((select water_goal_ml from public.profiles where id = p_user), 3000))
    when 'junk' then (select count(*) from dias
        where dias.d < (select d from hoje)
          and (dias.d in (select d from treino) or dias.d in (select d from agua))
          and not exists (select 1 from public.habit_logs h
                           where h.user_id = p_user and h.habit = 'junk' and h.logged_on = dias.d))
    else 0 end)::integer;
$$;
revoke execute on function public.dias_ok(uuid, text, date, date) from public, anon, authenticated;

-- Desafios ativos da minha matilha, com o meu progresso e o da turma
create or replace function public.desafios_do_grupo()
returns table (id uuid, kind text, metric text, title text, description text, badge text, target integer,
               starts_on date, ends_on date, total integer, meus integer, dentro boolean,
               participantes integer, cumpriram integer)
language sql stable security definer set search_path = '' as $$
  with eu as (select auth.uid() as uid, (select group_id from public.profiles where id = auth.uid()) as g)
  select c.id, c.kind, c.metric, c.title, c.description, c.badge, c.target, c.starts_on, c.ends_on,
    case when c.kind = 'coletivo'
      then (select coalesce(sum(public.dias_ok(p.id, c.metric, c.starts_on, c.ends_on)), 0)::integer
              from public.profiles p where p.group_id = eu.g)
      else 0 end,
    public.dias_ok(eu.uid, c.metric, c.starts_on, c.ends_on),
    exists (select 1 from public.challenge_members m where m.challenge_id = c.id and m.user_id = eu.uid),
    case when c.kind = 'coletivo'
      then (select count(*) from public.profiles p where p.group_id = eu.g)::integer
      else (select count(*) from public.challenge_members m where m.challenge_id = c.id)::integer end,
    case when c.kind = 'coletivo' then 0
      else (select count(*) from public.challenge_members m
             where m.challenge_id = c.id
               and public.dias_ok(m.user_id, c.metric, c.starts_on, c.ends_on) >= c.target)::integer end
  from public.challenges c, eu
  where eu.g is not null and c.group_id = eu.g and c.status = 'ativo'
    and c.ends_on >= (now() at time zone 'America/Sao_Paulo')::date
  order by c.created_at desc;
$$;
revoke execute on function public.desafios_do_grupo() from public, anon;
grant execute on function public.desafios_do_grupo() to authenticated;

-- Dá os selos de quem cumpriu e encerra o que já passou do prazo. Pode ser chamada quantas vezes quiser.
create or replace function public.desafios_fechar()
returns void language plpgsql security definer set search_path = '' as $$
declare
  g uuid;
  c record;
  tot integer;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  select group_id into g from public.profiles where id = auth.uid();
  if g is null then return; end if;
  for c in select * from public.challenges where group_id = g and status = 'ativo' loop
    if c.kind = 'coletivo' then
      select coalesce(sum(public.dias_ok(p.id, c.metric, c.starts_on, c.ends_on)), 0) into tot
        from public.profiles p where p.group_id = g;
      if tot >= c.target then
        insert into public.challenge_badges (user_id, challenge_id, badge, title)
        select p.id, c.id, c.badge, c.title from public.profiles p
         where p.group_id = g and public.dias_ok(p.id, c.metric, c.starts_on, c.ends_on) >= 1
        on conflict do nothing;
      end if;
    else
      insert into public.challenge_badges (user_id, challenge_id, badge, title)
      select m.user_id, c.id, c.badge, c.title from public.challenge_members m
       where m.challenge_id = c.id and public.dias_ok(m.user_id, c.metric, c.starts_on, c.ends_on) >= c.target
      on conflict do nothing;
    end if;
    if c.ends_on < hoje then
      update public.challenges set status = 'encerrado' where id = c.id;
    end if;
  end loop;
end;
$$;
revoke execute on function public.desafios_fechar() from public, anon;
grant execute on function public.desafios_fechar() to authenticated;

-- Selos da matilha (só de quem deixou o perfil aparecer, e os meus)
create or replace function public.group_badges()
returns table (user_id uuid, badge text, title text, earned_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select b.user_id, b.badge, b.title, b.earned_at
  from public.challenge_badges b
  join public.profiles p on p.id = b.user_id
  where p.group_id is not null
    and p.group_id = (select group_id from public.profiles where id = auth.uid())
    and (p.show_profile or p.id = auth.uid())
  order by b.earned_at desc;
$$;
revoke execute on function public.group_badges() from public, anon;
grant execute on function public.group_badges() to authenticated;

revoke execute on function public.challenges_before_insert() from public, anon, authenticated; -- função de gatilho: ninguém chama direto
