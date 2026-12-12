-- =====================================================================
-- FocoFlow · 0018 · Tudo no Supabase: Memória, Modo Foco e tema
-- Auditoria 2026-12-12: Memória e a contagem de sessões do Modo Foco
-- viviam só no navegador (localStorage) e o tema também. Agora tudo
-- grava no Supabase e sincroniza celular/notebook. O app sobe sozinho
-- o que estiver salvo no aparelho quando estas tabelas aparecerem.
-- =====================================================================

-- Memória: itens guardados pelo usuário, por workspace.
create table if not exists public.memory_items (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by   uuid references public.profiles (id) on delete set null,
  text         text not null check (char_length(trim(text)) between 1 and 10000),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

drop trigger if exists memory_items_updated_at on public.memory_items;
create trigger memory_items_updated_at before update on public.memory_items
  for each row execute function public.set_updated_at();

create index if not exists memory_items_workspace_idx
  on public.memory_items (workspace_id, created_at desc);

alter table public.memory_items enable row level security;

drop policy if exists "memory_items: membros veem" on public.memory_items;
create policy "memory_items: membros veem" on public.memory_items
  for select to authenticated using (public.is_workspace_member(workspace_id));

drop policy if exists "memory_items: membros criam" on public.memory_items;
create policy "memory_items: membros criam" on public.memory_items
  for insert to authenticated with check (public.is_workspace_member(workspace_id));

drop policy if exists "memory_items: membros editam" on public.memory_items;
create policy "memory_items: membros editam" on public.memory_items
  for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));

drop policy if exists "memory_items: membros excluem" on public.memory_items;
create policy "memory_items: membros excluem" on public.memory_items
  for delete to authenticated using (public.is_workspace_member(workspace_id));

-- Modo Foco: uma linha por sessão concluída (minutes = 0 nas sessões
-- antigas migradas da contagem que vivia no aparelho).
create table if not exists public.focus_sessions (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id      uuid references public.profiles (id) on delete set null,
  minutes      integer not null default 0 check (minutes >= 0 and minutes <= 1440),
  completed_at timestamptz not null default now()
);

create index if not exists focus_sessions_workspace_idx
  on public.focus_sessions (workspace_id, completed_at desc);

alter table public.focus_sessions enable row level security;

drop policy if exists "focus_sessions: membros veem" on public.focus_sessions;
create policy "focus_sessions: membros veem" on public.focus_sessions
  for select to authenticated using (public.is_workspace_member(workspace_id));

drop policy if exists "focus_sessions: membros criam" on public.focus_sessions;
create policy "focus_sessions: membros criam" on public.focus_sessions
  for insert to authenticated with check (public.is_workspace_member(workspace_id));

drop policy if exists "focus_sessions: membros excluem" on public.focus_sessions;
create policy "focus_sessions: membros excluem" on public.focus_sessions
  for delete to authenticated using (public.is_workspace_member(workspace_id));

-- Tema (claro/escuro) salvo no perfil, igual em todos os aparelhos.
alter table public.profiles
  add column if not exists theme text check (theme is null or theme in ('dark', 'light'));
