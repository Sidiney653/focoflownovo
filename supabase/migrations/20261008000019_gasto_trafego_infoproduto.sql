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
