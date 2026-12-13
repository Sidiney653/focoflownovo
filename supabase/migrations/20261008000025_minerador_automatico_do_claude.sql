-- =====================================================================
-- FocoFlow · 0025 · Minerador automático → Do Muse
-- 1) offers.facebook_profile_url: perfil/página do anunciante no
--    Facebook (abrir direto e ver os criativos), além do link da
--    Biblioteca. Backfill a partir do view_all_page_id do link.
-- 2) excluded_offers: oferta que o Sidiney excluiu do card não volta
--    sozinha no próximo garimpo (dedupe do Minerador).
-- 3) muse_import_config: hash SHA-256 do segredo da importação
--    automática (POST /api/muse/ofertas). Só o hash fica no banco;
--    tabela sem policies = só service role lê. Assim a oferta
--    minerada entra sozinha em Ofertas Validadas > Do Muse, sem
--    ele aprovar/tocar link para entrar (aprovação é para modelar).
-- =====================================================================

alter table public.offers
  add column if not exists facebook_profile_url text not null default ''
    check (char_length(facebook_profile_url) <= 2000);

update public.offers
set facebook_profile_url =
  'https://www.facebook.com/profile.php?id=' ||
  substring(link from 'view_all_page_id=([0-9]+)')
where facebook_profile_url = ''
  and link ~ 'view_all_page_id=[0-9]+';

create table if not exists public.excluded_offers (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  link         text not null check (char_length(link) <= 2000),
  name         text not null default '' check (char_length(name) <= 160),
  excluded_at  timestamptz not null default now(),
  unique (workspace_id, link)
);
create index if not exists excluded_offers_workspace_idx
  on public.excluded_offers (workspace_id, excluded_at desc);

alter table public.excluded_offers enable row level security;

drop policy if exists "excluded_offers: membros veem" on public.excluded_offers;
create policy "excluded_offers: membros veem" on public.excluded_offers
  for select to authenticated using (public.is_workspace_member(workspace_id));
drop policy if exists "excluded_offers: membros criam" on public.excluded_offers;
create policy "excluded_offers: membros criam" on public.excluded_offers
  for insert to authenticated with check (public.is_workspace_member(workspace_id));
drop policy if exists "excluded_offers: membros excluem" on public.excluded_offers;
create policy "excluded_offers: membros excluem" on public.excluded_offers
  for delete to authenticated using (public.is_workspace_member(workspace_id));

create table if not exists public.muse_import_config (
  id          integer primary key check (id = 1),
  secret_hash text not null check (secret_hash ~ '^[0-9a-f]{64}$'),
  created_at  timestamptz not null default now()
);
alter table public.muse_import_config enable row level security;
-- Sem policies de propósito: anon/authenticated não leem nem escrevem;
-- só a service role (rota /api/muse/ofertas) acessa.

insert into public.muse_import_config (id, secret_hash)
values (1, '8eb276e6b586234aac2b1cb0cf4233b696fdc0ac1d22c7a64dea299115de1afc')
on conflict (id) do update set secret_hash = excluded.secret_hash;
