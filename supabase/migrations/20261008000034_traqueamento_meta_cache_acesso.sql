-- FocoFlow · 0034 · Cache Meta: garante tabela + acesso autenticado
-- Stale persistente precisa ser lido/gravado mesmo sem service role na
-- instância; sem isso, rate limit (#80004) zerava gasto/cliques/visitas.
create table if not exists public.tracking_meta_cache (
  cache_key text primary key,
  rows jsonb,
  fetched_at timestamptz,
  cooldown_until timestamptz,
  cooldown_strikes integer not null default 0,
  last_error text,
  updated_at timestamptz not null default now()
);
alter table public.tracking_meta_cache enable row level security;
grant select, insert, update on public.tracking_meta_cache to authenticated;
grant all on public.tracking_meta_cache to service_role;
drop policy if exists "tracking_meta_cache: autenticados leem" on public.tracking_meta_cache;
create policy "tracking_meta_cache: autenticados leem" on public.tracking_meta_cache
  for select to authenticated using (true);
drop policy if exists "tracking_meta_cache: autenticados gravam" on public.tracking_meta_cache;
create policy "tracking_meta_cache: autenticados gravam" on public.tracking_meta_cache
  for insert to authenticated with check (true);
drop policy if exists "tracking_meta_cache: autenticados atualizam" on public.tracking_meta_cache;
create policy "tracking_meta_cache: autenticados atualizam" on public.tracking_meta_cache
  for update to authenticated using (true) with check (true);
