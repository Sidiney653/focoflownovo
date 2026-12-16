-- =====================================================================
-- FocoFlow · 0036 · Produtos Prontos
-- Aba "Produtos Prontos" dentro de Ofertas Mineradas: o Sidiney cadastra
-- o link da página do produto que já está pronto e escreve, com as
-- palavras dele, em qual processo o projeto está / o que falta.
-- RLS por workspace, como as demais tabelas: sincroniza celular e
-- notebook.
-- =====================================================================

create table if not exists public.finished_products (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  created_by    uuid references public.profiles (id) on delete set null,
  name          text not null check (char_length(trim(name)) between 1 and 160),
  page_url      text not null default '' check (char_length(page_url) <= 2000),
  process_notes text not null default '',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

drop trigger if exists finished_products_updated_at on public.finished_products;
create trigger finished_products_updated_at before update on public.finished_products
  for each row execute function public.set_updated_at();

create index if not exists finished_products_workspace_idx
  on public.finished_products (workspace_id, created_at desc);

alter table public.finished_products enable row level security;

drop policy if exists "finished_products: membros veem" on public.finished_products;
create policy "finished_products: membros veem" on public.finished_products
  for select to authenticated using (public.is_workspace_member(workspace_id));

drop policy if exists "finished_products: membros criam" on public.finished_products;
create policy "finished_products: membros criam" on public.finished_products
  for insert to authenticated with check (public.is_workspace_member(workspace_id));

drop policy if exists "finished_products: membros editam" on public.finished_products;
create policy "finished_products: membros editam" on public.finished_products
  for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));

drop policy if exists "finished_products: membros excluem" on public.finished_products;
create policy "finished_products: membros excluem" on public.finished_products
  for delete to authenticated using (public.is_workspace_member(workspace_id));
