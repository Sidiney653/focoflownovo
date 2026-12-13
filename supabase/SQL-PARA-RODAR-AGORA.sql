-- =====================================================================
-- FOCOFLOW · SQL PARA RODAR AGORA (um arquivo só, uma vez)
-- =====================================================================
-- Como rodar (2 minutos):
--   1. Abre o Supabase do projeto "focoflow" (supabase.com/dashboard)
--   2. Menu da esquerda: SQL Editor -> New query
--   3. Cola TODO este arquivo e clica em Run
--   4. Pronto. Pode rodar de novo sem problema (não duplica nada).
--
-- O que ele cria/ajusta:
--   · Mapa de Funil salva na nuvem (tabela funnel_maps)
--   · Ofertas Prontas salva na nuvem (tabela ready_offers)
--   · Radar só com low ticket + resposta direta no Facebook Ads
--     (remove fontes de Google/YouTube/WhatsApp e notícias fora do tema)
--   · Memória e sessões do Modo Foco na nuvem + tema salvo no perfil
-- Depois de rodar, o que estiver salvo só no celular/notebook sobe
-- sozinho para a nuvem ao abrir cada aba. Nada se perde.
-- =====================================================================


-- ---------------------------------------------------------------------
-- supabase/migrations/20261008000015_mapa_de_funil.sql
-- ---------------------------------------------------------------------
-- =====================================================================
-- FocoFlow · 0015 · Mapa de Funil
-- Mapas mentais visuais do funil low ticket (anúncio → página de
-- vendas → oferta principal → order bumps → upsell/downsell → obrigado).
-- Cada mapa guarda nós e ligações em JSON (data), vinculado ao
-- workspace e com RLS como as demais tabelas: a fonte da verdade é o
-- Supabase, então os mapas sincronizam entre celular e notebook.
-- =====================================================================

create table if not exists public.funnel_maps (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  created_by    uuid references public.profiles (id) on delete set null,
  name          text not null check (char_length(trim(name)) between 1 and 120),
  data          jsonb not null default '{"nodes":[],"edges":[]}'::jsonb,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

drop trigger if exists funnel_maps_updated_at on public.funnel_maps;
create trigger funnel_maps_updated_at before update on public.funnel_maps
  for each row execute function public.set_updated_at();

create index if not exists funnel_maps_workspace_idx
  on public.funnel_maps (workspace_id, updated_at desc);

alter table public.funnel_maps enable row level security;

drop policy if exists "funnel_maps: membros veem" on public.funnel_maps;
create policy "funnel_maps: membros veem" on public.funnel_maps
  for select to authenticated using (public.is_workspace_member(workspace_id));

drop policy if exists "funnel_maps: membros criam" on public.funnel_maps;
create policy "funnel_maps: membros criam" on public.funnel_maps
  for insert to authenticated with check (public.is_workspace_member(workspace_id));

drop policy if exists "funnel_maps: membros editam" on public.funnel_maps;
create policy "funnel_maps: membros editam" on public.funnel_maps
  for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));

drop policy if exists "funnel_maps: membros excluem" on public.funnel_maps;
create policy "funnel_maps: membros excluem" on public.funnel_maps
  for delete to authenticated using (public.is_workspace_member(workspace_id));

-- ---------------------------------------------------------------------
-- supabase/migrations/20261008000016_ofertas_prontas.sql
-- ---------------------------------------------------------------------
-- =====================================================================
-- FocoFlow · 0016 · Ofertas Prontas
-- Ofertas já modeladas (página construída, copies e criativos prontos)
-- aguardando a revisão do Sidiney na aba "Ofertas Prontas".
-- Fluxo: aguardando -> aprovada (libera subir campanha em rascunho,
-- quem publica é ele) ou descartada. RLS por workspace, como as
-- demais tabelas: sincroniza entre celular e notebook.
-- =====================================================================

create table if not exists public.ready_offers (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null references public.workspaces (id) on delete cascade,
  created_by         uuid references public.profiles (id) on delete set null,
  name               text not null check (char_length(trim(name)) between 1 and 160),
  sales_page_url     text not null default '' check (char_length(sales_page_url) <= 2000),
  page_copy          text not null default '',
  creative_copies    text not null default '',
  -- Criativos: lista JSON de { "label": "Criativo 1", "url": "https://..." }
  creatives          jsonb not null default '[]'::jsonb,
  original_offer_url text not null default '' check (char_length(original_offer_url) <= 2000),
  notes              text not null default '',
  status             text not null default 'aguardando'
                       check (status in ('aguardando', 'aprovada', 'descartada')),
  approved_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

drop trigger if exists ready_offers_updated_at on public.ready_offers;
create trigger ready_offers_updated_at before update on public.ready_offers
  for each row execute function public.set_updated_at();

create index if not exists ready_offers_workspace_idx
  on public.ready_offers (workspace_id, created_at desc);

alter table public.ready_offers enable row level security;

drop policy if exists "ready_offers: membros veem" on public.ready_offers;
create policy "ready_offers: membros veem" on public.ready_offers
  for select to authenticated using (public.is_workspace_member(workspace_id));

drop policy if exists "ready_offers: membros criam" on public.ready_offers;
create policy "ready_offers: membros criam" on public.ready_offers
  for insert to authenticated with check (public.is_workspace_member(workspace_id));

drop policy if exists "ready_offers: membros editam" on public.ready_offers;
create policy "ready_offers: membros editam" on public.ready_offers
  for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));

drop policy if exists "ready_offers: membros excluem" on public.ready_offers;
create policy "ready_offers: membros excluem" on public.ready_offers
  for delete to authenticated using (public.is_workspace_member(workspace_id));

-- ---------------------------------------------------------------------
-- supabase/migrations/20261008000017_radar_escopo_meta.sql
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- supabase/migrations/20261008000018_memoria_foco_tema.sql
-- ---------------------------------------------------------------------
-- =====================================================================
-- FocoFlow · 0018 · Tudo no Supabase: Memória, Modo Foco e tema
-- Auditoria 2026-12-12: Memória e a contagem de sessões do Modo Foco
-- viviam só no navegador (localStorage) e o tema também. Agora tudo
-- grava no Supabase e sincroniza celular/notebook. O app sobe sozinho
-- o que estiver salvo no aparelho quando estas tabelas aparecerem.
-- =====================================================================

-- Memória: itens guardados pelo usuário, por workspace.
create table if not exists public.memory_items (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by   uuid references public.profiles (id) on delete set null,
  text         text not null check (char_length(trim(text)) between 1 and 10000),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

drop trigger if exists memory_items_updated_at on public.memory_items;
create trigger memory_items_updated_at before update on public.memory_items
  for each row execute function public.set_updated_at();

create index if not exists memory_items_workspace_idx
  on public.memory_items (workspace_id, created_at desc);

alter table public.memory_items enable row level security;

drop policy if exists "memory_items: membros veem" on public.memory_items;
create policy "memory_items: membros veem" on public.memory_items
  for select to authenticated using (public.is_workspace_member(workspace_id));

drop policy if exists "memory_items: membros criam" on public.memory_items;
create policy "memory_items: membros criam" on public.memory_items
  for insert to authenticated with check (public.is_workspace_member(workspace_id));

drop policy if exists "memory_items: membros editam" on public.memory_items;
create policy "memory_items: membros editam" on public.memory_items
  for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));

drop policy if exists "memory_items: membros excluem" on public.memory_items;
create policy "memory_items: membros excluem" on public.memory_items
  for delete to authenticated using (public.is_workspace_member(workspace_id));

-- Modo Foco: uma linha por sessão concluída (minutes = 0 nas sessões
-- antigas migradas da contagem que vivia no aparelho).
create table if not exists public.focus_sessions (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id      uuid references public.profiles (id) on delete set null,
  minutes      integer not null default 0 check (minutes >= 0 and minutes <= 1440),
  completed_at timestamptz not null default now()
);

create index if not exists focus_sessions_workspace_idx
  on public.focus_sessions (workspace_id, completed_at desc);

alter table public.focus_sessions enable row level security;

drop policy if exists "focus_sessions: membros veem" on public.focus_sessions;
create policy "focus_sessions: membros veem" on public.focus_sessions
  for select to authenticated using (public.is_workspace_member(workspace_id));

drop policy if exists "focus_sessions: membros criam" on public.focus_sessions;
create policy "focus_sessions: membros criam" on public.focus_sessions
  for insert to authenticated with check (public.is_workspace_member(workspace_id));

drop policy if exists "focus_sessions: membros excluem" on public.focus_sessions;
create policy "focus_sessions: membros excluem" on public.focus_sessions
  for delete to authenticated using (public.is_workspace_member(workspace_id));

-- Tema (claro/escuro) salvo no perfil, igual em todos os aparelhos.
alter table public.profiles
  add column if not exists theme text check (theme is null or theme in ('dark', 'light'));


-- ---------------------------------------------------------------------
-- supabase/migrations/20261008000019_gasto_trafego_infoproduto.sql
-- ---------------------------------------------------------------------
-- =====================================================================
-- FocoFlow · 0019 · Gasto em tráfego infoproduto
-- Pedido do Sidiney (2026-12-13): aba com os relatórios de tráfego que
-- o Muse manda (gasto, cliques, visitas na página, custo por visita,
-- CTR, IC, compras, faturamento/retorno, imposto do Meta), por data,
-- produto e campanha, com filtro de data e totais do período.
-- Fonte da verdade: Supabase (sincroniza celular/notebook), RLS por
-- workspace como as demais tabelas.
-- Uma linha por (data, produto, campanha): quando o Muse manda o
-- relatório de novo no mesmo dia, a linha é ATUALIZADA (upsert), não
-- duplicada. Campos desconhecidos ficam NULL (nunca inventar número).
-- =====================================================================

create table if not exists public.traffic_reports (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  created_by    uuid references public.profiles (id) on delete set null,
  report_date   date not null,
  product       text not null check (char_length(trim(product)) between 1 and 160),
  campaign      text not null default '' check (char_length(campaign) <= 200),
  ad_account    text check (ad_account is null or char_length(ad_account) <= 120),
  spend         numeric(12,2) check (spend is null or spend >= 0),
  meta_tax      numeric(12,2) check (meta_tax is null or meta_tax >= 0),
  clicks        integer check (clicks is null or clicks >= 0),
  page_views    integer check (page_views is null or page_views >= 0),
  cost_per_view numeric(12,4) check (cost_per_view is null or cost_per_view >= 0),
  ctr           numeric(8,4) check (ctr is null or ctr >= 0),
  ic            integer check (ic is null or ic >= 0),
  purchases     integer check (purchases is null or purchases >= 0),
  revenue       numeric(12,2) check (revenue is null or revenue >= 0),
  currency      text not null default 'BRL' check (char_length(currency) = 3),
  source        text not null default 'muse' check (source in ('muse', 'manual')),
  notes         text check (notes is null or char_length(notes) <= 2000),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (workspace_id, report_date, product, campaign)
);

drop trigger if exists traffic_reports_updated_at on public.traffic_reports;
create trigger traffic_reports_updated_at before update on public.traffic_reports
  for each row execute function public.set_updated_at();

create index if not exists traffic_reports_workspace_date_idx
  on public.traffic_reports (workspace_id, report_date desc);

alter table public.traffic_reports enable row level security;

drop policy if exists "traffic_reports: membros veem" on public.traffic_reports;
create policy "traffic_reports: membros veem" on public.traffic_reports
  for select to authenticated using (public.is_workspace_member(workspace_id));

drop policy if exists "traffic_reports: membros criam" on public.traffic_reports;
create policy "traffic_reports: membros criam" on public.traffic_reports
  for insert to authenticated with check (public.is_workspace_member(workspace_id));

drop policy if exists "traffic_reports: membros editam" on public.traffic_reports;
create policy "traffic_reports: membros editam" on public.traffic_reports
  for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));

drop policy if exists "traffic_reports: membros excluem" on public.traffic_reports;
create policy "traffic_reports: membros excluem" on public.traffic_reports
  for delete to authenticated using (public.is_workspace_member(workspace_id));
-- FocoFlow · 0020 · Vendas Hotmart por dia/produto (aba Gasto em tráfego infoproduto)
-- Vendas/faturamento vêm da Hotmart (USD; BRL convertido na tela, cotação rotulada).
create table if not exists public.hotmart_sales (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  sale_date date not null,
  product text not null check (char_length(trim(product)) between 1 and 200),
  sales_count integer not null default 0 check (sales_count >= 0),
  revenue_usd numeric(12,2) not null default 0 check (revenue_usd >= 0),
  source text not null default 'hotmart' check (source in ('hotmart','manual')),
  notes text check (notes is null or char_length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, sale_date, product)
);
drop trigger if exists hotmart_sales_updated_at on public.hotmart_sales;
create trigger hotmart_sales_updated_at before update on public.hotmart_sales
  for each row execute function public.set_updated_at();
create index if not exists hotmart_sales_workspace_date_idx
  on public.hotmart_sales (workspace_id, sale_date desc);
alter table public.hotmart_sales enable row level security;
drop policy if exists "hotmart_sales: membros veem" on public.hotmart_sales;
create policy "hotmart_sales: membros veem" on public.hotmart_sales
  for select to authenticated using (public.is_workspace_member(workspace_id));
drop policy if exists "hotmart_sales: membros criam" on public.hotmart_sales;
create policy "hotmart_sales: membros criam" on public.hotmart_sales
  for insert to authenticated with check (public.is_workspace_member(workspace_id));
drop policy if exists "hotmart_sales: membros editam" on public.hotmart_sales;
create policy "hotmart_sales: membros editam" on public.hotmart_sales
  for update to authenticated using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));
drop policy if exists "hotmart_sales: membros excluem" on public.hotmart_sales;
create policy "hotmart_sales: membros excluem" on public.hotmart_sales
  for delete to authenticated using (public.is_workspace_member(workspace_id));

-- ===== 0021 · Traqueamento Hotmart (webhook) =====
-- FocoFlow · 0021 · Traqueamento Hotmart (webhook)
-- Eventos brutos da Hotmart (IC/pendente, venda aprovada, cancelada,
-- reembolso...). Escrita SOMENTE pelo servidor (service role, rota
-- /api/hotmart/webhook); membros do workspace só leem. E-mail do
-- comprador é gravado mascarado e removido do payload bruto.
create table if not exists public.hotmart_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  event_type text not null check (char_length(event_type) between 1 and 80),
  transaction text not null check (char_length(transaction) between 1 and 80),
  product_id text check (product_id is null or char_length(product_id) <= 40),
  product_name text check (product_name is null or char_length(product_name) <= 200),
  status text check (status is null or char_length(status) <= 40),
  value numeric(12,2) check (value is null or value >= 0),
  currency text check (currency is null or char_length(currency) = 3),
  buyer_name text check (buyer_name is null or char_length(buyer_name) <= 160),
  buyer_email_masked text check (buyer_email_masked is null or char_length(buyer_email_masked) <= 160),
  utm_source text, utm_medium text, utm_campaign text, utm_content text, utm_term text,
  sck text check (sck is null or char_length(sck) <= 500),
  is_test boolean not null default false,
  event_at timestamptz,
  raw jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (transaction, event_type)
);
create index if not exists hotmart_events_workspace_created_idx
  on public.hotmart_events (workspace_id, created_at desc);
create index if not exists hotmart_events_campaign_idx
  on public.hotmart_events (workspace_id, utm_campaign);
alter table public.hotmart_events enable row level security;
drop policy if exists "hotmart_events: membros veem" on public.hotmart_events;
create policy "hotmart_events: membros veem" on public.hotmart_events
  for select to authenticated using (public.is_workspace_member(workspace_id));
-- Sem policy de insert/update/delete: só a service role (webhook) escreve.
-- Realtime para a aba Traqueamento atualizar sozinha (ignora se já estiver).
do $$
begin
  alter publication supabase_realtime add table public.hotmart_events;
exception when duplicate_object then null;
end $$;


-- ===== 0022 Traqueamento fase 2 (colar e Run) =====
-- FocoFlow · 0022 · Traqueamento fase 2 (estrutura equivalente à Utmify,
-- só Meta + Hotmart): regras, despesas, taxas/custos, notificações,
-- preferências (colunas/metas/dashboard) e log de execução de regras.
-- RLS por workspace como as demais tabelas. Idempotente.

-- Pagamento/país do pedido Hotmart (preenchidos pelo webhook quando vêm).
alter table public.hotmart_events add column if not exists payment_type text;
alter table public.hotmart_events add column if not exists country text;

create table if not exists public.tracking_rules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  name text not null check (char_length(trim(name)) between 1 and 160),
  product text check (product is null or char_length(product) <= 200),
  level text not null default 'campaign' check (level in ('campaign','adset','ad')),
  action text not null check (action in ('pause','activate','budget_up','budget_down')),
  budget_percent numeric(6,2) check (budget_percent is null or (budget_percent > 0 and budget_percent <= 100)),
  metric text not null check (metric in ('spend','cpc','ctr','cpv','cpi','cpa','roas','roi','profit','sales','ic')),
  operator text not null check (operator in ('>','>=','<','<=','=')),
  threshold numeric(14,4) not null,
  period text not null default 'hoje' check (period in ('hoje','ontem','7d','30d')),
  frequency_minutes integer not null default 60 check (frequency_minutes between 5 and 1440),
  active boolean not null default true,
  notify boolean not null default true,
  last_run_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tracking_rule_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  rule_id uuid references public.tracking_rules (id) on delete cascade,
  rule_name text not null default '',
  entity_id text not null default '',
  entity_name text not null default '',
  level text not null default 'campaign',
  action text not null default '',
  metric_value numeric(14,4),
  executed boolean not null default false,
  detail text check (detail is null or char_length(detail) <= 1000),
  created_at timestamptz not null default now()
);

create table if not exists public.tracking_expenses (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  description text not null check (char_length(trim(description)) between 1 and 200),
  category text not null default 'Outros' check (char_length(category) <= 80),
  amount numeric(12,2) not null check (amount >= 0),
  expense_date date not null default current_date,
  recurrence text not null default 'unica' check (recurrence in ('unica','mensal','anual')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Taxas: imposto Meta (%), taxas adicionais e custo por produto.
create table if not exists public.tracking_fees (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  kind text not null check (kind in ('meta_tax','fee','product_cost')),
  name text not null check (char_length(trim(name)) between 1 and 200),
  product text check (product is null or char_length(product) <= 200),
  percent numeric(8,4) check (percent is null or (percent >= 0 and percent <= 100)),
  amount numeric(12,2) check (amount is null or amount >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tracking_notifications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  channel text not null check (channel in ('app','email','whatsapp','push')),
  event text not null check (event in ('sale','pending','refund','chargeback','goal','rule','integration_error')),
  destination text check (destination is null or char_length(destination) <= 200),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, channel, event)
);

create table if not exists public.tracking_preferences (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  dashboard text not null default 'FATIAS DE BOLO 01',
  columns jsonb not null default '[]'::jsonb,
  daily_goal_revenue numeric(12,2) check (daily_goal_revenue is null or daily_goal_revenue >= 0),
  daily_goal_profit numeric(12,2) check (daily_goal_profit is null or daily_goal_profit >= 0),
  whatsapp_number text check (whatsapp_number is null or char_length(whatsapp_number) <= 40),
  updated_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['tracking_rules','tracking_expenses','tracking_fees','tracking_notifications','tracking_preferences']
  loop
    execute format('drop trigger if exists %I_updated_at on public.%I', t, t);
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;

create index if not exists tracking_rules_workspace_idx on public.tracking_rules (workspace_id, active);
create index if not exists tracking_rule_runs_workspace_idx on public.tracking_rule_runs (workspace_id, created_at desc);
create index if not exists tracking_expenses_workspace_idx on public.tracking_expenses (workspace_id, expense_date desc);

do $$
declare t text; p text;
begin
  foreach t in array array['tracking_rules','tracking_rule_runs','tracking_expenses','tracking_fees','tracking_notifications','tracking_preferences']
  loop
    execute format('alter table public.%I enable row level security', t);
    foreach p in array array['veem','criam','editam','excluem']
    loop
      execute format('drop policy if exists "%s: membros %s" on public.%I', t, p, t);
    end loop;
    execute format('create policy "%s: membros veem" on public.%I for select to authenticated using (public.is_workspace_member(workspace_id))', t, t);
    execute format('create policy "%s: membros criam" on public.%I for insert to authenticated with check (public.is_workspace_member(workspace_id))', t, t);
    execute format('create policy "%s: membros editam" on public.%I for update to authenticated using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id))', t, t);
    execute format('create policy "%s: membros excluem" on public.%I for delete to authenticated using (public.is_workspace_member(workspace_id))', t, t);
  end loop;
end $$;

-- ===== 0023 · Web Push (alertas venda/IC no celular) =====
-- FocoFlow · 0023 · Web Push (alertas de venda/IC no celular)
-- push_subscriptions: aparelhos inscritos (um por navegador/celular).
-- push_config: chaves VAPID — SOMENTE service role (sem policy para
-- authenticated: a chave privada nunca sai do servidor). A linha é
-- criada pela rota POST /api/push/setup na primeira ativação.
-- Idempotente.

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  endpoint text not null unique check (char_length(endpoint) between 10 and 2000),
  p256dh text not null check (char_length(p256dh) between 10 and 500),
  auth text not null check (char_length(auth) between 5 and 200),
  user_agent text check (user_agent is null or char_length(user_agent) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_subscriptions_workspace_idx
  on public.push_subscriptions (workspace_id);

create table if not exists public.push_config (
  id integer primary key default 1 check (id = 1),
  vapid_public_key text not null,
  vapid_private_key text not null,
  created_at timestamptz not null default now()
);

do $$
begin
  drop trigger if exists push_subscriptions_updated_at on public.push_subscriptions;
  create trigger push_subscriptions_updated_at before update on public.push_subscriptions
    for each row execute function public.set_updated_at();
end $$;

alter table public.push_subscriptions enable row level security;
drop policy if exists "push_subscriptions: membros veem" on public.push_subscriptions;
create policy "push_subscriptions: membros veem" on public.push_subscriptions
  for select to authenticated using (public.is_workspace_member(workspace_id));
drop policy if exists "push_subscriptions: membros criam" on public.push_subscriptions;
create policy "push_subscriptions: membros criam" on public.push_subscriptions
  for insert to authenticated with check (public.is_workspace_member(workspace_id));
drop policy if exists "push_subscriptions: membros editam" on public.push_subscriptions;
create policy "push_subscriptions: membros editam" on public.push_subscriptions
  for update to authenticated using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));
drop policy if exists "push_subscriptions: membros excluem" on public.push_subscriptions;
create policy "push_subscriptions: membros excluem" on public.push_subscriptions
  for delete to authenticated using (public.is_workspace_member(workspace_id));

-- push_config: RLS ligado e NENHUMA policy — só a service role acessa.
alter table public.push_config enable row level security;


-- ===== 0024 integrações ilimitadas =====
-- FocoFlow · 0024 · Integrações ilimitadas estilo Utmify
-- SOMENTE Meta/Facebook (tráfego) + plataformas de venda.
-- Sem Google, sem Kwai, sem TikTok, sem Taboola.
-- Webhooks, credenciais de API, pixels Meta, números WhatsApp,
-- parâmetros personalizados e contas de anúncio: quantos quiser.
-- Segredos ficam em tabelas SEM policies (só service role lê/escreve);
-- a API devolve sempre mascarado. Idempotente.

alter table public.hotmart_events add column if not exists platform text not null default 'hotmart';
alter table public.hotmart_events add column if not exists webhook_id uuid;
alter table public.hotmart_events add column if not exists src text;

create table if not exists public.tracking_ad_accounts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  account_id text not null check (account_id ~ '^[0-9]{5,30}$'),
  name text not null default '',
  status text not null default 'Ativa',
  active boolean not null default true,
  product text check (product is null or char_length(product) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, account_id)
);

create table if not exists public.tracking_webhooks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  name text not null check (char_length(trim(name)) between 1 and 160),
  platform text not null check (char_length(platform) between 1 and 60),
  active boolean not null default true,
  ignore_recurrence boolean not null default false,
  last_event_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.tracking_webhook_secrets (
  webhook_id uuid primary key references public.tracking_webhooks (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  secrets jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.tracking_api_credentials (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  name text not null check (char_length(trim(name)) between 1 and 160),
  token_hash text not null,
  token_prefix text not null default '',
  active boolean not null default true,
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tracking_pixels (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  name text not null check (char_length(trim(name)) between 1 and 160),
  type text not null default 'meta' check (type = 'meta'),
  active boolean not null default true,
  subpixels jsonb not null default '[]'::jsonb,
  rules jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.tracking_pixel_secrets (
  pixel_config_id uuid primary key references public.tracking_pixels (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  secrets jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.tracking_pixel_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  pixel_config_id uuid references public.tracking_pixels (id) on delete set null,
  pixel_id text,
  event_name text not null,
  event_id text,
  status text not null default 'received' check (status in ('received','sent','error','skipped')),
  detail text check (detail is null or char_length(detail) <= 1000),
  url text check (url is null or char_length(url) <= 1000),
  value numeric(14,2),
  currency text check (currency is null or char_length(currency) = 3),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.tracking_whatsapp_numbers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 160),
  number text not null check (char_length(number) between 8 and 30),
  pixel_config_id uuid references public.tracking_pixels (id) on delete set null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tracking_custom_params (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (name ~ '^[a-zA-Z0-9_]{1,60}$'),
  created_at timestamptz not null default now(),
  unique (workspace_id, name)
);

create table if not exists public.tracking_scheduled_reports (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 160),
  channel text not null default 'email' check (channel in ('email','whatsapp','app')),
  destination text check (destination is null or char_length(destination) <= 200),
  frequency text not null default 'diario' check (frequency in ('diario','semanal','mensal')),
  send_time text not null default '08:00',
  metrics jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  last_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Regras: condições múltiplas E/OU + ação duplicar + contas.
alter table public.tracking_rules add column if not exists conditions jsonb not null default '[]'::jsonb;
alter table public.tracking_rules add column if not exists logic text not null default 'E';
alter table public.tracking_rules add column if not exists account_ids jsonb not null default '[]'::jsonb;
alter table public.tracking_rules drop constraint if exists tracking_rules_action_check;
alter table public.tracking_rules add constraint tracking_rules_action_check
  check (action in ('pause','activate','budget_up','budget_down','duplicate'));
alter table public.tracking_rules drop constraint if exists tracking_rules_metric_check;
alter table public.tracking_rules add constraint tracking_rules_metric_check
  check (metric in ('spend','cpc','ctr','cpv','cpi','cpa','roas','roi','profit','sales','ic','impressions','clicks','page_views','revenue','margin'));

-- Taxas: impostos sobre faturamento e metas além das taxas/custos.
alter table public.tracking_fees drop constraint if exists tracking_fees_kind_check;
alter table public.tracking_fees add constraint tracking_fees_kind_check
  check (kind in ('meta_tax','fee','product_cost','tax','goal'));

do $$
declare t text;
begin
  foreach t in array array['tracking_ad_accounts','tracking_webhooks','tracking_api_credentials','tracking_pixels','tracking_whatsapp_numbers','tracking_scheduled_reports']
  loop
    execute format('drop trigger if exists %I_updated_at on public.%I', t, t);
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;

create index if not exists tracking_pixel_events_ws_idx on public.tracking_pixel_events (workspace_id, created_at desc);
create index if not exists tracking_webhooks_ws_idx on public.tracking_webhooks (workspace_id, platform);
create index if not exists tracking_pixels_ws_idx on public.tracking_pixels (workspace_id, active);

-- RLS membro nas tabelas de configuração (sem segredos).
do $$
declare t text; p text;
begin
  foreach t in array array['tracking_ad_accounts','tracking_webhooks','tracking_pixels','tracking_whatsapp_numbers','tracking_custom_params','tracking_scheduled_reports']
  loop
    execute format('alter table public.%I enable row level security', t);
    foreach p in array array['veem','criam','editam','excluem']
    loop
      execute format('drop policy if exists "%s: membros %s" on public.%I', t, p, t);
    end loop;
    execute format('create policy "%s: membros veem" on public.%I for select to authenticated using (public.is_workspace_member(workspace_id))', t, t);
    execute format('create policy "%s: membros criam" on public.%I for insert to authenticated with check (public.is_workspace_member(workspace_id))', t, t);
    execute format('create policy "%s: membros editam" on public.%I for update to authenticated using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id))', t, t);
    execute format('create policy "%s: membros excluem" on public.%I for delete to authenticated using (public.is_workspace_member(workspace_id))', t, t);
  end loop;
end $$;

-- Pixel events: membro só lê; escrita é service role (loader/webhook).
alter table public.tracking_pixel_events enable row level security;
drop policy if exists "tracking_pixel_events: membros veem" on public.tracking_pixel_events;
create policy "tracking_pixel_events: membros veem" on public.tracking_pixel_events
  for select to authenticated using (public.is_workspace_member(workspace_id));

-- Segredos e credenciais: RLS ligado SEM policies = só service role.
alter table public.tracking_webhook_secrets enable row level security;
alter table public.tracking_pixel_secrets enable row level security;
alter table public.tracking_api_credentials enable row level security;
