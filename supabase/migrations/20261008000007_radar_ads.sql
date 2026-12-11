-- =====================================================================
-- FocoFlow · 0007 · Radar de Anúncios: Meta + Google + YouTube
-- =====================================================================

alter table public.radar_items add column if not exists platforms text[] not null default '{}';
create index if not exists radar_items_platforms_idx on public.radar_items using gin (platforms);

-- Classifica notícias já coletadas
update public.radar_items set platforms = array_remove(array[
  case when (title || ' ' || coalesce(summary, '')) ~* '(meta|facebook|instagram|whatsapp|threads|messenger)' then 'meta' end,
  case when (title || ' ' || coalesce(summary, '')) ~* '(google|performance max|pmax|adwords)' then 'google' end,
  case when (title || ' ' || coalesce(summary, '')) ~* '(youtube|shorts)' then 'youtube' end
], null)
where platforms = '{}';

-- Fontes padrão: Meta, Google e YouTube (todas gratuitas, via RSS)
create or replace function public.seed_radar_sources(_workspace uuid)
returns void
language sql security definer set search_path = public
as $$
  insert into public.radar_sources (workspace_id, name, url, keywords) values
    -- Meta
    (_workspace, 'Google Notícias · Meta Ads (Brasil)',
      'https://news.google.com/rss/search?q=%22Meta+Ads%22+OR+%22Facebook+Ads%22+OR+%22Instagram+Ads%22+OR+%22an%C3%BAncios+da+Meta%22&hl=pt-BR&gl=BR&ceid=BR:pt-419', '{}'),
    (_workspace, 'Google News · Meta Ads (global)',
      'https://news.google.com/rss/search?q=%22Meta+ads%22+OR+%22Meta+advertisers%22+OR+%22Advantage%2B%22+OR+%22Facebook+ads%22&hl=en-US&gl=US&ceid=US:en', '{}'),
    (_workspace, 'Meta Newsroom (oficial)', 'https://about.fb.com/news/feed/',
      array['ads', 'advertis', 'advertiser', 'business', 'marketing', 'reels', 'creator', 'commerce', 'advantage', 'messaging']),
    (_workspace, 'Meta for Developers (oficial)', 'https://developers.facebook.com/blog/feed/',
      array['marketing api', 'ads', 'advertis', 'conversions api', 'graph api', 'pixel', 'business']),
    (_workspace, 'Jon Loomer (especialista em Meta Ads)', 'https://www.jonloomer.com/feed/', '{}'),
    -- Google Ads
    (_workspace, 'Google Notícias · Google Ads (Brasil)',
      'https://news.google.com/rss/search?q=%22Google+Ads%22+OR+%22an%C3%BAncios+do+Google%22+OR+%22Performance+Max%22&hl=pt-BR&gl=BR&ceid=BR:pt-419', '{}'),
    (_workspace, 'Google News · Google Ads (global)',
      'https://news.google.com/rss/search?q=%22Google+Ads%22+OR+%22Performance+Max%22+OR+%22Demand+Gen%22+OR+%22Google+advertisers%22&hl=en-US&gl=US&ceid=US:en', '{}'),
    (_workspace, 'Google Ads & Commerce Blog (oficial)', 'https://blog.google/products/ads-commerce/rss/', '{}'),
    (_workspace, 'Google Ads Developer Blog (oficial)', 'https://ads-developers.googleblog.com/feeds/posts/default', '{}'),
    -- YouTube
    (_workspace, 'Google Notícias · YouTube Ads (Brasil)',
      'https://news.google.com/rss/search?q=%22YouTube+Ads%22+OR+%22an%C3%BAncios+no+YouTube%22+OR+%22publicidade+no+YouTube%22&hl=pt-BR&gl=BR&ceid=BR:pt-419', '{}'),
    (_workspace, 'Google News · YouTube Ads (global)',
      'https://news.google.com/rss/search?q=%22YouTube+ads%22+OR+%22YouTube+advertisers%22+OR+%22YouTube+Shorts+ads%22&hl=en-US&gl=US&ceid=US:en', '{}'),
    (_workspace, 'YouTube Official Blog', 'https://blog.youtube/rss/',
      array['ads', 'advertis', 'brand', 'shorts', 'monetiz', 'partner program', 'creator']),
    -- Especializados em mídia paga (todas as plataformas)
    (_workspace, 'Search Engine Land', 'https://searchengineland.com/feed',
      array['google ads', 'ppc', 'paid search', 'paid social', 'performance max', 'youtube', 'meta', 'facebook', 'advertis', 'ads']),
    (_workspace, 'PPC Land', 'https://ppc.land/rss/', '{}'),
    (_workspace, 'Social Media Today', 'https://www.socialmediatoday.com/feeds/news/',
      array['meta', 'facebook', 'instagram', 'threads', 'whatsapp', 'youtube'])
  on conflict (workspace_id, url) do nothing;
  insert into public.radar_refresh (workspace_id) values (_workspace) on conflict do nothing;
$$;

revoke execute on function public.seed_radar_sources(uuid) from public, anon, authenticated;

-- Workspaces existentes recebem as novas fontes; Social Media Today passa a incluir YouTube
select public.seed_radar_sources(id) from public.workspaces;
update public.radar_sources
  set keywords = array['meta', 'facebook', 'instagram', 'threads', 'whatsapp', 'youtube']
  where url = 'https://www.socialmediatoday.com/feeds/news/';
