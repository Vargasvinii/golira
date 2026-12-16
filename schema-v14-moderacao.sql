-- GOLIRA v14 - Moderação do Mural: ADM apaga recado de qualquer um do grupo + denúncias.
-- Pode rodar mais de uma vez.

-- 1) ADM apaga recado (e a foto) de qualquer um do grupo dele
drop policy if exists "mural: adm apaga recado do grupo" on public.mural_posts;
create policy "mural: adm apaga recado do grupo" on public.mural_posts for delete to authenticated
  using (public.is_admin() and group_id = public.my_group_id());

drop policy if exists "mural fotos: adm apaga do grupo" on storage.objects;
create policy "mural fotos: adm apaga do grupo" on storage.objects for delete to authenticated
  using (bucket_id = 'mural' and public.is_admin()
    and (storage.foldername(name))[1] = public.my_group_id()::text);

-- 2) denúncias. Guarda uma cópia do texto, porque o recado some em 24h e o ADM pode ver depois.
create table if not exists public.mural_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  post_id uuid not null,
  comment_id uuid,
  group_id uuid not null,
  reporter_name text not null default 'Gorila',
  author_name text not null default 'Gorila',
  content text not null default '',
  had_photo boolean not null default false,
  created_at timestamptz not null default now()
);
-- uma denúncia por pessoa para cada recado/comentário
create unique index if not exists mural_reports_unica on public.mural_reports
  (reporter_id, post_id, coalesce(comment_id, '00000000-0000-0000-0000-000000000000'::uuid));

alter table public.mural_reports enable row level security;

drop policy if exists "denuncias: enviar" on public.mural_reports;
create policy "denuncias: enviar" on public.mural_reports for insert to authenticated
  with check (reporter_id = auth.uid() and group_id = public.my_group_id());

drop policy if exists "denuncias: adm le" on public.mural_reports;
create policy "denuncias: adm le" on public.mural_reports for select to authenticated
  using (public.is_admin() and group_id = public.my_group_id());

drop policy if exists "denuncias: adm resolve" on public.mural_reports;
create policy "denuncias: adm resolve" on public.mural_reports for delete to authenticated
  using (public.is_admin() and group_id = public.my_group_id());

revoke all on public.mural_reports from anon, authenticated;
grant select, delete on public.mural_reports to authenticated;
grant insert (post_id, comment_id) on public.mural_reports to authenticated;

-- nomes, grupo e texto vêm do banco: ninguém inventa denúncia com texto falso
create or replace function public.mural_report_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  eu record;
  post record;
  com record;
begin
  select display_name, group_id into eu from public.profiles where id = auth.uid();
  select author_name, content, image_path, group_id into post from public.mural_posts
    where id = new.post_id and created_at > now() - interval '24 hours';
  if not found or post.group_id is distinct from eu.group_id then
    raise exception 'esse recado não existe mais';
  end if;
  new.reporter_id := auth.uid();
  new.reporter_name := coalesce(eu.display_name, 'Gorila');
  new.group_id := eu.group_id;
  new.created_at := now();
  if new.comment_id is null then
    new.author_name := coalesce(post.author_name, 'Gorila');
    new.content := coalesce(post.content, '');
    new.had_photo := post.image_path is not null;
  else
    select author_name, content into com from public.mural_comments
      where id = new.comment_id and post_id = new.post_id;
    if not found then
      raise exception 'esse comentário não existe mais';
    end if;
    new.author_name := com.author_name;
    new.content := com.content;
    new.had_photo := false;
  end if;
  return new;
end;
$$;
drop trigger if exists mural_report_bi on public.mural_reports;
create trigger mural_report_bi before insert on public.mural_reports
  for each row execute function public.mural_report_before_insert();

revoke execute on function public.mural_report_before_insert() from public, anon, authenticated;
