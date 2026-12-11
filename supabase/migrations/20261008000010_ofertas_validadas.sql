-- =====================================================================
-- FocoFlow · 0010 · Ofertas Validadas (Painel de Ofertas)
-- Ofertas mineradas na Biblioteca de Anúncios, salvas no Supabase e
-- vinculadas ao workspace — sincronizam entre celular e notebook, pois
-- a fonte da verdade é o banco, não o navegador.
-- =====================================================================

create type public.offer_origin as enum ('minhas', 'muse');

-- ---------------------------------------------------------------------
-- Ofertas
-- ---------------------------------------------------------------------
create table public.offers (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references public.workspaces (id) on delete cascade,
  created_by      uuid references public.profiles (id) on delete set null,
  name            text not null check (char_length(trim(name)) between 2 and 160),
  price           text check (price is null or char_length(price) <= 30),
  origin          public.offer_origin not null default 'minhas',
  link            text not null default '' check (char_length(link) <= 2000),
  sales_link      text not null default '' check (char_length(sales_link) <= 2000),
  video_url       text not null default '' check (char_length(video_url) <= 2000),
  ad_count        integer not null default 0 check (ad_count >= 0),
  ads_started_on  date,
  approved        boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create trigger offers_updated_at before update on public.offers
  for each row execute function public.set_updated_at();

create index offers_workspace_idx on public.offers (workspace_id, created_at desc);
create index offers_workspace_origin_idx on public.offers (workspace_id, origin);
-- Evita duplicar a mesma oferta (mesmo link da Biblioteca) dentro do workspace.
create unique index offers_workspace_link_uidx on public.offers (workspace_id, link) where link <> '';

-- ---------------------------------------------------------------------
-- Histórico de anúncios ativos (um ponto por data: o gráfico do card)
-- ---------------------------------------------------------------------
create table public.offer_observations (
  id          uuid primary key default gen_random_uuid(),
  offer_id    uuid not null references public.offers (id) on delete cascade,
  observed_on date not null,
  ad_count    integer not null check (ad_count >= 0),
  created_at  timestamptz not null default now(),
  unique (offer_id, observed_on)
);
create index offer_observations_offer_idx on public.offer_observations (offer_id, observed_on);

-- ---------------------------------------------------------------------
-- Ofertas escaladas conhecidas (sementes por workspace)
-- Valores conferidos na Biblioteca de Anúncios em 2026-12-08:
-- Desafio 7D Mulher em Forma (~260 anúncios ativos, mais antigo ~2026-05-08)
-- e Doce Obsessão (~260 anúncios ativos, mais antigo ~2026-07-09).
-- ---------------------------------------------------------------------
create or replace function public.seed_offers_validadas(_workspace uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_offer uuid;
begin
  insert into public.offers (workspace_id, name, price, origin, link, sales_link, ad_count, ads_started_on)
  values (
    _workspace,
    'Desafio 7D Mulher em Forma',
    'R$29,90',
    'muse',
    'https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=BR&is_targeted_country=false&media_type=all&search_type=page&view_all_page_id=107376773956711',
    'https://pages.mulheremforma.com/desafio-7d-v3/?utm_source=FacebookAds&utm_medium=%7B%7Badset.name%7D%7D&utm_campaign=%7B%7Bcampaign.name%7D%7D&utm_content=%7B%7Bad.name%7D%7D&utm_term=%7B%7Bplacement%7D%7D',
    260,
    '2026-05-08'
  )
  on conflict (workspace_id, link) where link <> '' do nothing
  returning id into v_offer;

  if v_offer is not null then
    insert into public.offer_observations (offer_id, observed_on, ad_count)
    values (v_offer, '2026-05-08', 260)
    on conflict (offer_id, observed_on) do nothing;
  end if;

  v_offer := null;
  insert into public.offers (workspace_id, name, price, origin, link, sales_link, ad_count, ads_started_on)
  values (
    _workspace,
    'Doce Obsessão',
    'R$39,90',
    'muse',
    'https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=BR&is_targeted_country=false&media_type=all&search_type=page&view_all_page_id=105784057830847',
    'https://livroobsessao.com.br/pv/',
    260,
    '2026-07-09'
  )
  on conflict (workspace_id, link) where link <> '' do nothing
  returning id into v_offer;

  if v_offer is not null then
    insert into public.offer_observations (offer_id, observed_on, ad_count)
    values (v_offer, '2026-07-09', 260)
    on conflict (offer_id, observed_on) do nothing;
  end if;
end;
$$;

revoke execute on function public.seed_offers_validadas(uuid) from public, anon, authenticated;

create or replace function public.handle_new_workspace_offers()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  perform public.seed_offers_validadas(new.id);
  return new;
end;
$$;
create trigger on_workspace_created_offers after insert on public.workspaces
  for each row execute function public.handle_new_workspace_offers();

-- Workspaces que já existem recebem as ofertas escaladas conhecidas.
select public.seed_offers_validadas(id) from public.workspaces;

-- ---------------------------------------------------------------------
-- RLS: membros do workspace veem e gerenciam as ofertas dele.
-- ---------------------------------------------------------------------
alter table public.offers enable row level security;
alter table public.offer_observations enable row level security;

create policy "offers: membros veem" on public.offers
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "offers: membros criam" on public.offers
  for insert to authenticated with check (public.is_workspace_member(workspace_id));
create policy "offers: membros editam" on public.offers
  for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));
create policy "offers: membros excluem" on public.offers
  for delete to authenticated using (public.is_workspace_member(workspace_id));

create policy "offer_observations: membros veem" on public.offer_observations
  for select to authenticated
  using (exists (select 1 from public.offers o where o.id = offer_id and public.is_workspace_member(o.workspace_id)));
create policy "offer_observations: membros criam" on public.offer_observations
  for insert to authenticated
  with check (exists (select 1 from public.offers o where o.id = offer_id and public.is_workspace_member(o.workspace_id)));
create policy "offer_observations: membros editam" on public.offer_observations
  for update to authenticated
  using (exists (select 1 from public.offers o where o.id = offer_id and public.is_workspace_member(o.workspace_id)))
  with check (exists (select 1 from public.offers o where o.id = offer_id and public.is_workspace_member(o.workspace_id)));
create policy "offer_observations: membros excluem" on public.offer_observations
  for delete to authenticated
  using (exists (select 1 from public.offers o where o.id = offer_id and public.is_workspace_member(o.workspace_id)));
