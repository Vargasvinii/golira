-- GOLIRA v11 - Comentários nas fotos do Mural. Pode rodar mais de uma vez.
-- Somem junto com a foto: ficam invisíveis em 24h e são apagados pela faxina do v5.

create table if not exists public.mural_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.mural_posts(id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  author_name text not null default 'Gorila',
  content text not null check (char_length(btrim(content)) between 1 and 200),
  created_at timestamptz not null default now(),
  notified_at timestamptz
);
create index if not exists mural_comments_post_idx on public.mural_comments (post_id, created_at);

alter table public.mural_comments enable row level security;

-- o "exists" em mural_posts herda as regras do Mural: só a matilha, só por 24h
drop policy if exists "comentarios: ler" on public.mural_comments;
create policy "comentarios: ler" on public.mural_comments for select to authenticated
  using (exists (select 1 from public.mural_posts p where p.id = post_id));

drop policy if exists "comentarios: escrever" on public.mural_comments;
create policy "comentarios: escrever" on public.mural_comments for insert to authenticated
  with check (author_id = auth.uid()
    and exists (select 1 from public.mural_posts p where p.id = post_id and p.image_path is not null));

-- cada um apaga o seu; o ADM apaga qualquer um da matilha dele
drop policy if exists "comentarios: apagar" on public.mural_comments;
create policy "comentarios: apagar" on public.mural_comments for delete to authenticated
  using (author_id = auth.uid() or public.is_admin());

revoke all on public.mural_comments from anon, authenticated;
grant select, delete on public.mural_comments to authenticated;
grant insert (post_id, content) on public.mural_comments to authenticated;
grant select, update on public.mural_comments to service_role;

-- o nome vem do perfil, ninguém comenta se passando por outro
create or replace function public.mural_comment_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.author_id := auth.uid();
  new.author_name := coalesce((select display_name from public.profiles where id = auth.uid()), 'Gorila');
  new.created_at := now();
  new.notified_at := null;
  return new;
end;
$$;
drop trigger if exists mural_comment_bi on public.mural_comments;
create trigger mural_comment_bi before insert on public.mural_comments
  for each row execute function public.mural_comment_before_insert();

-- opção de desligar esse aviso
alter table public.notification_prefs add column if not exists comments boolean not null default true;

revoke execute on function public.mural_comment_before_insert() from public, anon, authenticated; -- função de gatilho: ninguém chama direto
