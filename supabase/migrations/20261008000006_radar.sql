-- =====================================================================
-- FocoFlow · 0006 · Radar Meta Ads (notícias via RSS, 100% gratuito)
-- Coleta feita no servidor com a Service Role (usuários não inserem notícias).
-- =====================================================================

create table public.radar_sources (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null references public.workspaces (id) on delete cascade,
  name             text not null check (char_length(trim(name)) between 2 and 80),
  url              text not null check (url ~* '^https?://' and char_length(url) <= 1000),
  keywords         text[] not null default '{}',
  enabled          boolean not null default true,
  last_fetched_at  timestamptz,
  last_status      text check (last_status in ('ok', 'error')),
  last_error       text,
  last_item_count  integer not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (workspace_id, url)
);
create trigger radar_sources_updated_at before update on public.radar_sources
  for each row execute function public.set_updated_at();

create table public.radar_items (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  source_id     uuid not null references public.radar_sources (id) on delete cascade,
  guid          text not null,
  title         text not null,
  link          text not null,
  summary       text,
  published_at  timestamptz not null,
  topics        text[] not null default '{}',
  fetched_at    timestamptz not null default now(),
  unique (source_id, guid)
);
create index radar_items_ws_pub_idx on public.radar_items (workspace_id, published_at desc);
create index radar_items_topics_idx on public.radar_items using gin (topics);
create index radar_items_title_trgm_idx on public.radar_items using gin (title gin_trgm_ops);

-- Leitura/salvos por usuário
create table public.radar_item_states (
  user_id     uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  item_id     uuid not null references public.radar_items (id) on delete cascade,
  read_at     timestamptz,
  saved       boolean not null default false,
  updated_at  timestamptz not null default now(),
  primary key (user_id, item_id)
);
create trigger radar_item_states_updated_at before update on public.radar_item_states
  for each row execute function public.set_updated_at();

-- Controle de execução (evita coletas repetidas e resumo duplicado)
create table public.radar_refresh (
  workspace_id      uuid primary key references public.workspaces (id) on delete cascade,
  last_run_at       timestamptz,
  last_digest_date  date
);

-- Fontes padrão (podem ser editadas/desativadas pelo administrador)
create or replace function public.seed_radar_sources(_workspace uuid)
returns void
language sql security definer set search_path = public
as $$
  insert into public.radar_sources (workspace_id, name, url, keywords) values
    (_workspace, 'Google Notícias · Meta Ads (Brasil)',
      'https://news.google.com/rss/search?q=%22Meta+Ads%22+OR+%22Facebook+Ads%22+OR+%22Instagram+Ads%22+OR+%22an%C3%BAncios+da+Meta%22&hl=pt-BR&gl=BR&ceid=BR:pt-419', '{}'),
    (_workspace, 'Google News · Meta Ads (global)',
      'https://news.google.com/rss/search?q=%22Meta+ads%22+OR+%22Meta+advertisers%22+OR+%22Advantage%2B%22+OR+%22Facebook+ads%22&hl=en-US&gl=US&ceid=US:en', '{}'),
    (_workspace, 'Meta Newsroom (oficial)', 'https://about.fb.com/news/feed/',
      array['ads', 'advertis', 'advertiser', 'business', 'marketing', 'reels', 'creator', 'commerce', 'advantage', 'messaging']),
    (_workspace, 'Meta for Developers (oficial)', 'https://developers.facebook.com/blog/feed/',
      array['marketing api', 'ads', 'advertis', 'conversions api', 'graph api', 'pixel', 'business']),
    (_workspace, 'Social Media Today', 'https://www.socialmediatoday.com/feeds/news/',
      array['meta', 'facebook', 'instagram', 'threads', 'whatsapp']),
    (_workspace, 'Jon Loomer (especialista em Meta Ads)', 'https://www.jonloomer.com/feed/', '{}')
  on conflict (workspace_id, url) do nothing;
  insert into public.radar_refresh (workspace_id) values (_workspace) on conflict do nothing;
$$;

create or replace function public.handle_new_workspace_radar()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  perform public.seed_radar_sources(new.id);
  return new;
end;
$$;
create trigger on_workspace_created_radar after insert on public.workspaces
  for each row execute function public.handle_new_workspace_radar();

-- Workspaces que já existem
select public.seed_radar_sources(id) from public.workspaces;

-- RLS
alter table public.radar_sources enable row level security;
alter table public.radar_items enable row level security;
alter table public.radar_item_states enable row level security;
alter table public.radar_refresh enable row level security;

create policy "radar_sources: membros veem" on public.radar_sources
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "radar_sources: admin cria" on public.radar_sources
  for insert to authenticated with check (public.is_workspace_admin(workspace_id));
create policy "radar_sources: admin edita" on public.radar_sources
  for update to authenticated using (public.is_workspace_admin(workspace_id)) with check (public.is_workspace_admin(workspace_id));
create policy "radar_sources: admin exclui" on public.radar_sources
  for delete to authenticated using (public.is_workspace_admin(workspace_id));

create policy "radar_items: membros veem" on public.radar_items
  for select to authenticated using (public.is_workspace_member(workspace_id));
-- sem políticas de escrita: apenas o servidor (Service Role) grava notícias

create policy "radar_states: o próprio usuário" on public.radar_item_states
  for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.radar_items i where i.id = item_id and public.is_workspace_member(i.workspace_id))
  );

create policy "radar_refresh: membros veem" on public.radar_refresh
  for select to authenticated using (public.is_workspace_member(workspace_id));

revoke execute on function public.seed_radar_sources(uuid) from public, anon, authenticated;
revoke execute on function public.handle_new_workspace_radar() from public, anon, authenticated;
