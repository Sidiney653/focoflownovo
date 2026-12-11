-- =====================================================================
-- FocoFlow · 0012 · Radar: fontes de low ticket
-- O Radar já cobria Meta Ads, resposta direta e campanhas de WhatsApp
-- (migrations 0007 e 0009). Esta migration acrescenta fontes de
-- notícias sobre o mercado low ticket (ofertas de baixo ticket /
-- tripwire), que passam pela mesma coleta RSS de 15 minutos e pelo
-- mesmo botão "Atualizar agora" — sem inventar notícias: só entram
-- itens lidos dos feeds.
-- =====================================================================

create or replace function public.seed_radar_sources_lowticket(_workspace uuid)
returns void
language sql security definer set search_path = public
as $$
  insert into public.radar_sources (workspace_id, name, url, keywords) values
    (_workspace, 'Google Notícias · Low ticket (Brasil)',
      'https://news.google.com/rss/search?q=%22low+ticket%22+OR+%22baixo+ticket%22+OR+%22produto+de+baixo+ticket%22+OR+%22oferta+low+ticket%22+OR+%22produto+de+entrada%22&hl=pt-BR&gl=BR&ceid=BR:pt-419', '{}'),
    (_workspace, 'Google News · Low ticket / tripwire (global)',
      'https://news.google.com/rss/search?q=%22low+ticket+offer%22+OR+%22low-ticket%22+OR+%22tripwire+offer%22+OR+%22low+ticket+product%22&hl=en-US&gl=US&ceid=US:en', '{}'),
    (_workspace, 'Google Notícias · Infoprodutos e ofertas baratas (Brasil)',
      'https://news.google.com/rss/search?q=%22infoproduto%22+OR+%22produto+digital+barato%22+OR+%22oferta+de+entrada%22+OR+%22tripwire%22&hl=pt-BR&gl=BR&ceid=BR:pt-419', '{}')
  on conflict (workspace_id, url) do nothing;
$$;

-- Workspaces novos também recebem as fontes de low ticket
create or replace function public.handle_new_workspace_radar()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  perform public.seed_radar_sources(new.id);
  perform public.seed_radar_sources_whatsapp_direct(new.id);
  perform public.seed_radar_sources_lowticket(new.id);
  return new;
end;
$$;

revoke execute on function public.seed_radar_sources_lowticket(uuid) from public, anon, authenticated;
revoke execute on function public.handle_new_workspace_radar() from public, anon, authenticated;

select public.seed_radar_sources_lowticket(id) from public.workspaces;

-- Reclassifica notícias já coletadas sobre low ticket com o tema novo
-- (a classificação por palavra-chave em src/lib/radar/topics.ts passa
-- a marcar os itens novos automaticamente na coleta).
update public.radar_items
  set topics = array_append(topics, 'lowticket')
  where not ('lowticket' = any (topics))
    and (title || ' ' || coalesce(summary, '')) ~* '(low[- ]ticket|baixo ticket|produto de baixo ticket|tripwire|produto de entrada)';
