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
