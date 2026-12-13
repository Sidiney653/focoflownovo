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
