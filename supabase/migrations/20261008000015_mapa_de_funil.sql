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
