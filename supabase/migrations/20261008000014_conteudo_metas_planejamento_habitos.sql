-- =====================================================================
-- FocoFlow · 0014 · Criação de Conteúdo (tipos), Metas, Planejamento,
-- Hábitos e Central do Gestor (clientes)
-- ATENÇÃO: as tabelas public.goals, public.habits, public.habit_logs
-- e public.content_items JÁ EXISTEM desde a migration 0003, com RLS.
-- Esta migration NÃO as recria: só cria as tabelas novas
-- public.content_types e public.plans e acrescenta a coluna
-- content_type_id em content_items. Recriá-las quebraria a migration.
-- Central do Gestor NÃO cria tabela de clientes: ela reutiliza
-- public.clients (criada na 0011, usada por Finanças). Não existe aba
-- "Clientes" na lateral — os clientes vivem só na Central do Gestor.
-- Tudo vinculado ao workspace e com RLS, como as demais tabelas: a
-- fonte da verdade é o Supabase, então os dados sincronizam entre
-- celular e notebook na mesma conta.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Tipos de conteúdo (tabela nova): o usuário cadastra os tipos que
-- usa (vídeo, post, reel, story, e-mail...). Colaborativa: todos os
-- membros do workspace veem e criam tipos.
-- ---------------------------------------------------------------------
create table public.content_types (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by   uuid references public.profiles (id) on delete set null default auth.uid(),
  name         text not null check (char_length(trim(name)) between 1 and 60),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create trigger content_types_updated_at before update on public.content_types
  for each row execute function public.set_updated_at();
create unique index content_types_workspace_name_idx on public.content_types (workspace_id, lower(trim(name)));

alter table public.content_types enable row level security;

create policy "content_types: membros veem" on public.content_types
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "content_types: membros criam" on public.content_types
  for insert to authenticated with check (public.is_workspace_member(workspace_id) and created_by = auth.uid());
create policy "content_types: membros editam" on public.content_types
  for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));
create policy "content_types: criador exclui" on public.content_types
  for delete to authenticated using (created_by = auth.uid());

-- Conteúdos (tabela content_items da 0003): vínculo opcional com o
-- tipo cadastrado. O tipo continua editável por nome em "format"
-- quando o item não usa um tipo cadastrado.
alter table public.content_items
  add column if not exists content_type_id uuid references public.content_types (id) on delete set null;

-- ---------------------------------------------------------------------
-- Planejamento (tabela nova): planejamentos com datas de início e fim.
-- Dados pessoais (dono vê os seus; admins veem todos), como goals.
-- status: planejado | em_andamento | concluido | cancelado.
-- ---------------------------------------------------------------------
create table public.plans (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  title        text not null check (char_length(trim(title)) between 1 and 200),
  description  text,
  start_date   date not null,
  end_date     date not null,
  status       text not null default 'planejado'
    check (status in ('planejado', 'em_andamento', 'concluido', 'cancelado')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint plans_end_after_start check (end_date >= start_date)
);
create index plans_ws_user_idx on public.plans (workspace_id, user_id, start_date);
create trigger plans_updated_at before update on public.plans
  for each row execute function public.set_updated_at();

alter table public.plans enable row level security;

create policy "plans: dono e administradores visualizam" on public.plans
  for select to authenticated
  using (public.is_workspace_member(workspace_id) and (user_id = auth.uid() or public.is_workspace_admin(workspace_id)));
create policy "plans: dono cria" on public.plans
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id) and user_id = auth.uid());
create policy "plans: dono edita" on public.plans
  for update to authenticated
  using (user_id = auth.uid() and public.is_workspace_member(workspace_id))
  with check (user_id = auth.uid() and public.is_workspace_member(workspace_id));
create policy "plans: dono exclui" on public.plans
  for delete to authenticated
  using (user_id = auth.uid() and public.is_workspace_member(workspace_id));
