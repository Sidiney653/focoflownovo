-- =====================================================================
-- FocoFlow · 0017 · Radar: só low ticket + resposta direta no Facebook Ads
-- Pedido do Sidiney (2026-12-12): notícias todo dia SOMENTE de low
-- ticket + resposta direta no Facebook Ads (Meta) — criativos,
-- conjuntos de anúncios, públicos, Advantage+ e novidades oficiais da
-- Meta. Nada de Google, YouTube, WhatsApp ou outro assunto.
-- Fontes abaixo foram conferidas em 2026-12-12 (feed respondendo com
-- itens recentes). Saem: agregador Google News, blogs oficiais do
-- Google/YouTube, Search Engine Land (feed bloqueado) e DigitalMarketer
-- (feed parado desde 2024). A trava de escopo no código
-- (src/lib/radar/topics.ts) também barra item fora do tema na coleta.
-- =====================================================================

-- Remove fontes fora do escopo (os itens delas saem junto, cascade).
delete from public.radar_sources
where url ilike '%news.google.com%'
   or url ilike '%blog.google%'
   or url ilike '%googleblog.com%'
   or url ilike '%blog.youtube%'
   or url ilike '%searchengineland.com%'
   or url ilike '%digitalmarketer.com%';

-- Conjunto final de fontes (insere as novas, atualiza palavras-chave).
create or replace function public.seed_radar_sources(_workspace uuid)
returns void
language sql security definer set search_path = public
as $$
  insert into public.radar_sources (workspace_id, name, url, keywords) values
    (_workspace, 'Meta Newsroom (oficial)', 'https://about.fb.com/news/feed/',
      array['ads', 'advertis', 'business', 'marketing', 'advantage', 'creative', 'audience', 'instagram', 'facebook']),
    (_workspace, 'Meta for Developers (oficial)', 'https://developers.facebook.com/blog/feed/',
      array['marketing api', 'ads', 'advertis', 'conversions api', 'pixel', 'advantage', 'business']),
    (_workspace, 'Jon Loomer (especialista em Meta Ads)', 'https://www.jonloomer.com/feed/', '{}'),
    (_workspace, 'Social Media Today', 'https://www.socialmediatoday.com/feeds/news/',
      array['meta', 'facebook', 'instagram', 'advantage']),
    (_workspace, 'PPC Land', 'https://ppc.land/rss/',
      array['meta', 'facebook', 'instagram', 'advantage']),
    (_workspace, 'Social Media Examiner', 'https://www.socialmediaexaminer.com/feed/',
      array['facebook', 'instagram', 'meta', 'advantage']),
    (_workspace, 'Marketing Dive', 'https://www.marketingdive.com/feeds/news/',
      array['meta', 'facebook', 'instagram']),
    (_workspace, 'Adweek', 'https://www.adweek.com/feed/',
      array['meta', 'facebook', 'instagram', 'advantage']),
    (_workspace, 'Neil Patel Brasil', 'https://neilpatel.com/br/feed/',
      array['facebook', 'instagram', 'meta', 'anúncios', 'funil', 'copy', 'conversão', 'low ticket']),
    (_workspace, 'Copyblogger (copy e resposta direta)', 'https://copyblogger.com/feed/',
      array['copy', 'landing page', 'conversion', 'offer', 'funnel', 'lead', 'facebook']),
    (_workspace, 'Unbounce (páginas e conversão)', 'https://unbounce.com/feed/',
      array['landing page', 'conversion', 'facebook', 'meta', 'offer', 'funnel'])
  on conflict (workspace_id, url) do update
    set name = excluded.name, keywords = excluded.keywords, enabled = true;
  insert into public.radar_refresh (workspace_id) values (_workspace) on conflict do nothing;
$$;

-- Seeds antigos de WhatsApp/low ticket via Google News: desligados.
create or replace function public.seed_radar_sources_whatsapp_direct(_workspace uuid)
returns void language sql security definer set search_path = public
as $$ select; $$;

create or replace function public.seed_radar_sources_lowticket(_workspace uuid)
returns void language sql security definer set search_path = public
as $$ select; $$;

revoke execute on function public.seed_radar_sources(uuid) from public, anon, authenticated;
revoke execute on function public.seed_radar_sources_whatsapp_direct(uuid) from public, anon, authenticated;
revoke execute on function public.seed_radar_sources_lowticket(uuid) from public, anon, authenticated;

select public.seed_radar_sources(id) from public.workspaces;

-- Limpa notícias antigas fora do escopo e as marcas de plataforma antigas.
delete from public.radar_items
where (platforms && array['google', 'youtube', 'whatsapp'] and not ('meta' = any (platforms)))
   or ((title || ' ' || coalesce(summary, '')) ~* '(google ads|youtube|whatsapp|performance max)'
       and (title || ' ' || coalesce(summary, '')) !~* '(meta ads|facebook ads|instagram ads|advantage\+)');

update public.radar_items
  set platforms = array_remove(array_remove(array_remove(platforms, 'google'), 'youtube'), 'whatsapp')
  where platforms && array['google', 'youtube', 'whatsapp'];
