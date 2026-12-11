-- =====================================================================
-- FocoFlow · 0003 · Tabelas dos módulos secundários
-- Todas ligadas a workspace_id. Dados pessoais: dono + admins do workspace.
-- Conteúdo: colaborativo para toda a equipe.
-- =====================================================================

create type public.goal_category as enum ('personal', 'professional', 'financial');
create type public.goal_status as enum ('not_started', 'in_progress', 'completed', 'cancelled');
create type public.content_platform as enum ('instagram', 'facebook', 'tiktok', 'youtube', 'linkedin', 'other');
create type public.content_status as enum ('idea', 'production', 'review', 'approved', 'published');
create type public.transaction_type as enum ('income', 'expense');
create type public.income_source as enum ('new_client', 'renewal', 'service', 'other');
create type public.debt_status as enum ('open', 'paid', 'overdue', 'renegotiated');
create type public.focus_status as enum ('completed', 'interrupted');
create type public.memory_category as enum ('learning', 'process', 'idea', 'decision', 'reference', 'important');

-- Política padrão para dados pessoais
-- (gerada abaixo para cada tabela com workspace_id + user_id)

create table public.goals (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references public.workspaces (id) on delete cascade,
  user_id        uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  title          text not null check (char_length(trim(title)) between 1 and 200),
  description    text,
  target_value   numeric(14, 2) check (target_value is null or target_value > 0),
  current_value  numeric(14, 2) not null default 0 check (current_value >= 0),
  unit           text check (char_length(unit) <= 20),
  due_date       date,
  category       public.goal_category not null default 'personal',
  status         public.goal_status not null default 'in_progress',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index goals_ws_user_idx on public.goals (workspace_id, user_id);

create table public.habits (
  id                    uuid primary key default gen_random_uuid(),
  workspace_id          uuid not null references public.workspaces (id) on delete cascade,
  user_id               uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  name                  text not null check (char_length(trim(name)) between 1 and 80),
  description           text,
  color                 text not null default '#FF7A2F',
  icon                  text,
  target_days_per_week  smallint not null default 7 check (target_days_per_week between 1 and 7),
  is_archived           boolean not null default false,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index habits_ws_user_idx on public.habits (workspace_id, user_id);

create table public.habit_logs (
  id          uuid primary key default gen_random_uuid(),
  habit_id    uuid not null references public.habits (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  log_date    date not null,
  created_at  timestamptz not null default now(),
  unique (habit_id, log_date)
);
create index habit_logs_user_date_idx on public.habit_logs (user_id, log_date);

create table public.note_folders (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  parent_id     uuid references public.note_folders (id) on delete cascade,
  name          text not null check (char_length(trim(name)) between 1 and 80),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index note_folders_ws_user_idx on public.note_folders (workspace_id, user_id);

create table public.notes (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  folder_id     uuid references public.note_folders (id) on delete set null,
  title         text not null default 'Sem título' check (char_length(title) <= 200),
  content       text not null default '',
  tags          text[] not null default '{}',
  is_pinned     boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index notes_ws_user_idx on public.notes (workspace_id, user_id, is_pinned desc, updated_at desc);
create index notes_title_trgm_idx on public.notes using gin (title gin_trgm_ops);
create index notes_tags_idx on public.notes using gin (tags);

create table public.content_items (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  created_by    uuid references public.profiles (id) on delete set null default auth.uid(),
  assignee_id   uuid references public.profiles (id) on delete set null,
  title         text not null check (char_length(trim(title)) between 1 and 200),
  platform      public.content_platform not null default 'instagram',
  format        text check (char_length(format) <= 60),
  status        public.content_status not null default 'idea',
  publish_at    timestamptz,
  description   text,
  script        text,
  notes         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index content_items_ws_status_idx on public.content_items (workspace_id, status);
create index content_items_title_trgm_idx on public.content_items using gin (title gin_trgm_ops);

create table public.financial_transactions (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null references public.workspaces (id) on delete cascade,
  user_id           uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  type              public.transaction_type not null,
  description       text not null check (char_length(trim(description)) between 1 and 200),
  amount            numeric(14, 2) not null check (amount > 0),
  category          text check (char_length(category) <= 60),
  income_source     public.income_source,
  transaction_date  date not null default current_date,
  notes             text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint income_source_only_for_income check (income_source is null or type = 'income')
);
create index financial_tx_ws_date_idx on public.financial_transactions (workspace_id, transaction_date desc);
create index financial_tx_user_idx on public.financial_transactions (user_id);

create table public.debts (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null references public.workspaces (id) on delete cascade,
  user_id            uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  description        text not null check (char_length(trim(description)) between 1 and 200),
  creditor           text check (char_length(creditor) <= 120),
  total_amount       numeric(14, 2) not null check (total_amount > 0),
  paid_amount        numeric(14, 2) not null default 0 check (paid_amount >= 0),
  installments       smallint not null default 1 check (installments >= 1),
  installments_paid  smallint not null default 0 check (installments_paid >= 0),
  due_date           date,
  status             public.debt_status not null default 'open',
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint debts_paid_lte_total check (paid_amount <= total_amount),
  constraint debts_installments_lte check (installments_paid <= installments)
);
create index debts_ws_user_idx on public.debts (workspace_id, user_id);

create table public.focus_sessions (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null references public.workspaces (id) on delete cascade,
  user_id          uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  task_id          uuid references public.tasks (id) on delete set null,
  planned_minutes  smallint not null check (planned_minutes between 1 and 480),
  actual_seconds   integer not null default 0 check (actual_seconds >= 0),
  started_at       timestamptz not null default now(),
  ended_at         timestamptz,
  status           public.focus_status not null default 'completed',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index focus_sessions_ws_user_idx on public.focus_sessions (workspace_id, user_id, started_at desc);

create table public.memories (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  title         text not null check (char_length(trim(title)) between 1 and 200),
  content       text not null default '',
  category      public.memory_category not null default 'learning',
  tags          text[] not null default '{}',
  memory_date   date not null default current_date,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index memories_ws_user_idx on public.memories (workspace_id, user_id);
create index memories_title_trgm_idx on public.memories using gin (title gin_trgm_ops);

-- updated_at + RLS padrão para dados pessoais
do $$
declare t text;
begin
  foreach t in array array['goals', 'habits', 'note_folders', 'notes', 'financial_transactions', 'debts', 'focus_sessions', 'memories']
  loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_updated_at', t);
    execute format('alter table public.%I enable row level security', t);
    execute format($p$create policy "%s: dono e administradores visualizam" on public.%I for select to authenticated
      using (public.is_workspace_member(workspace_id) and (user_id = auth.uid() or public.is_workspace_admin(workspace_id)))$p$, t, t);
    execute format($p$create policy "%s: dono cria" on public.%I for insert to authenticated
      with check (public.is_workspace_member(workspace_id) and user_id = auth.uid())$p$, t, t);
    execute format($p$create policy "%s: dono edita" on public.%I for update to authenticated
      using (user_id = auth.uid() and public.is_workspace_member(workspace_id))
      with check (user_id = auth.uid() and public.is_workspace_member(workspace_id))$p$, t, t);
    execute format($p$create policy "%s: dono exclui" on public.%I for delete to authenticated
      using (user_id = auth.uid() and public.is_workspace_member(workspace_id))$p$, t, t);
  end loop;
end $$;

-- habit_logs: segue o dono do hábito
alter table public.habit_logs enable row level security;
create policy "habit_logs: dono" on public.habit_logs
  for all to authenticated
  using (user_id = auth.uid() and exists (select 1 from public.habits h where h.id = habit_id and h.user_id = auth.uid()))
  with check (user_id = auth.uid() and exists (select 1 from public.habits h where h.id = habit_id and h.user_id = auth.uid()));

-- content_items: colaborativo
create trigger content_items_updated_at before update on public.content_items
  for each row execute function public.set_updated_at();
alter table public.content_items enable row level security;
create policy "content: membros visualizam" on public.content_items
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "content: membros criam" on public.content_items
  for insert to authenticated with check (public.is_workspace_member(workspace_id) and created_by = auth.uid());
create policy "content: gestão, criador ou responsável edita" on public.content_items
  for update to authenticated
  using (public.is_workspace_member(workspace_id) and (public.is_workspace_manager(workspace_id) or created_by = auth.uid() or assignee_id = auth.uid()))
  with check (public.is_workspace_member(workspace_id));
create policy "content: gestão ou criador exclui" on public.content_items
  for delete to authenticated
  using (public.is_workspace_manager(workspace_id) or created_by = auth.uid());
