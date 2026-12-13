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
