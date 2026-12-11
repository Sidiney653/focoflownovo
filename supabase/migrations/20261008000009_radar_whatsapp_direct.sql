-- =====================================================================
-- FocoFlow · 0009 · Radar: campanhas de WhatsApp e resposta direta
-- =====================================================================

-- Fontes novas (o seed completo continua valendo para workspaces futuros)
create or replace function public.seed_radar_sources_whatsapp_direct(_workspace uuid)
returns void
language sql security definer set search_path = public
as $$
  insert into public.radar_sources (workspace_id, name, url, keywords) values
    -- WhatsApp: anúncios que levam ao WhatsApp, WhatsApp Business, mensagens de negócios
    (_workspace, 'Google Notícias · Campanhas de WhatsApp (Brasil)',
      'https://news.google.com/rss/search?q=%22an%C3%BAncios+para+WhatsApp%22+OR+%22an%C3%BAncios+no+WhatsApp%22+OR+%22WhatsApp+Business%22+OR+%22click+to+WhatsApp%22+OR+%22campanha+de+WhatsApp%22&hl=pt-BR&gl=BR&ceid=BR:pt-419', '{}'),
    (_workspace, 'Google News · WhatsApp Ads (global)',
      'https://news.google.com/rss/search?q=%22click-to-WhatsApp%22+OR+%22WhatsApp+Business+API%22+OR+%22WhatsApp+ads%22+OR+%22business+messaging%22&hl=en-US&gl=US&ceid=US:en', '{}'),
    -- Resposta direta
    (_workspace, 'Google Notícias · Resposta direta e tráfego pago (Brasil)',
      'https://news.google.com/rss/search?q=%22resposta+direta%22+OR+%22tr%C3%A1fego+pago%22+OR+%22funil+de+vendas%22+OR+%22copywriting%22&hl=pt-BR&gl=BR&ceid=BR:pt-419', '{}'),
    (_workspace, 'Google News · Direct response (global)',
      'https://news.google.com/rss/search?q=%22direct+response+marketing%22+OR+%22direct+response+advertising%22+OR+%22performance+marketing%22&hl=en-US&gl=US&ceid=US:en', '{}'),
    (_workspace, 'DigitalMarketer (resposta direta)', 'https://www.digitalmarketer.com/feed/',
      array['ads', 'advertis', 'facebook', 'meta', 'google', 'youtube', 'whatsapp', 'funnel', 'copy', 'offer', 'lead', 'conversion', 'traffic', 'campaign']),
    (_workspace, 'Neil Patel Brasil', 'https://neilpatel.com/br/feed/',
      array['anúncio', 'anúncios', 'tráfego', 'facebook', 'instagram', 'google ads', 'youtube', 'whatsapp', 'funil', 'copy', 'conversão', 'leads', 'campanha', 'meta'])
  on conflict (workspace_id, url) do nothing;
$$;

-- Workspaces novos também recebem essas fontes
create or replace function public.handle_new_workspace_radar()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  perform public.seed_radar_sources(new.id);
  perform public.seed_radar_sources_whatsapp_direct(new.id);
  return new;
end;
$$;

revoke execute on function public.seed_radar_sources_whatsapp_direct(uuid) from public, anon, authenticated;
revoke execute on function public.handle_new_workspace_radar() from public, anon, authenticated;

select public.seed_radar_sources_whatsapp_direct(id) from public.workspaces;

-- Meta Newsroom: incluir novidades de WhatsApp Business
update public.radar_sources
  set keywords = array['ads', 'advertis', 'advertiser', 'business', 'marketing', 'reels', 'creator', 'commerce', 'advantage', 'messaging', 'whatsapp', 'click to message']
  where url = 'https://about.fb.com/news/feed/';

-- Marca WhatsApp nas notícias já coletadas
update public.radar_items
  set platforms = array_append(platforms, 'whatsapp')
  where not ('whatsapp' = any (platforms))
    and (title || ' ' || coalesce(summary, '')) ~* '(whatsapp|click.to.message)';
