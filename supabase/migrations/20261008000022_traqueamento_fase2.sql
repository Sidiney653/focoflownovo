-- FocoFlow · 0022 · Traqueamento fase 2 (estrutura equivalente à Utmify,
-- só Meta + Hotmart): regras, despesas, taxas/custos, notificações,
-- preferências (colunas/metas/dashboard) e log de execução de regras.
-- RLS por workspace como as demais tabelas. Idempotente.

-- Pagamento/país do pedido Hotmart (preenchidos pelo webhook quando vêm).
alter table public.hotmart_events add column if not exists payment_type text;
alter table public.hotmart_events add column if not exists country text;

create table if not exists public.tracking_rules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  name text not null check (char_length(trim(name)) between 1 and 160),
  product text check (product is null or char_length(product) <= 200),
  level text not null default 'campaign' check (level in ('campaign','adset','ad')),
  action text not null check (action in ('pause','activate','budget_up','budget_down')),
  budget_percent numeric(6,2) check (budget_percent is null or (budget_percent > 0 and budget_percent <= 100)),
  metric text not null check (metric in ('spend','cpc','ctr','cpv','cpi','cpa','roas','roi','profit','sales','ic')),
  operator text not null check (operator in ('>','>=','<','<=','=')),
  threshold numeric(14,4) not null,
  period text not null default 'hoje' check (period in ('hoje','ontem','7d','30d')),
  frequency_minutes integer not null default 60 check (frequency_minutes between 5 and 1440),
  active boolean not null default true,
  notify boolean not null default true,
  last_run_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tracking_rule_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  rule_id uuid references public.tracking_rules (id) on delete cascade,
  rule_name text not null default '',
  entity_id text not null default '',
  entity_name text not null default '',
  level text not null default 'campaign',
  action text not null default '',
  metric_value numeric(14,4),
  executed boolean not null default false,
  detail text check (detail is null or char_length(detail) <= 1000),
  created_at timestamptz not null default now()
);

create table if not exists public.tracking_expenses (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  description text not null check (char_length(trim(description)) between 1 and 200),
  category text not null default 'Outros' check (char_length(category) <= 80),
  amount numeric(12,2) not null check (amount >= 0),
  expense_date date not null default current_date,
  recurrence text not null default 'unica' check (recurrence in ('unica','mensal','anual')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Taxas: imposto Meta (%), taxas adicionais e custo por produto.
create table if not exists public.tracking_fees (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  kind text not null check (kind in ('meta_tax','fee','product_cost')),
  name text not null check (char_length(trim(name)) between 1 and 200),
  product text check (product is null or char_length(product) <= 200),
  percent numeric(8,4) check (percent is null or (percent >= 0 and percent <= 100)),
  amount numeric(12,2) check (amount is null or amount >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tracking_notifications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  channel text not null check (channel in ('app','email','whatsapp','push')),
  event text not null check (event in ('sale','pending','refund','chargeback','goal','rule','integration_error')),
  destination text check (destination is null or char_length(destination) <= 200),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, channel, event)
);

create table if not exists public.tracking_preferences (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  dashboard text not null default 'FATIAS DE BOLO 01',
  columns jsonb not null default '[]'::jsonb,
  daily_goal_revenue numeric(12,2) check (daily_goal_revenue is null or daily_goal_revenue >= 0),
  daily_goal_profit numeric(12,2) check (daily_goal_profit is null or daily_goal_profit >= 0),
  whatsapp_number text check (whatsapp_number is null or char_length(whatsapp_number) <= 40),
  updated_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['tracking_rules','tracking_expenses','tracking_fees','tracking_notifications','tracking_preferences']
  loop
    execute format('drop trigger if exists %I_updated_at on public.%I', t, t);
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;

create index if not exists tracking_rules_workspace_idx on public.tracking_rules (workspace_id, active);
create index if not exists tracking_rule_runs_workspace_idx on public.tracking_rule_runs (workspace_id, created_at desc);
create index if not exists tracking_expenses_workspace_idx on public.tracking_expenses (workspace_id, expense_date desc);

do $$
declare t text; p text;
begin
  foreach t in array array['tracking_rules','tracking_rule_runs','tracking_expenses','tracking_fees','tracking_notifications','tracking_preferences']
  loop
    execute format('alter table public.%I enable row level security', t);
    foreach p in array array['veem','criam','editam','excluem']
    loop
      execute format('drop policy if exists "%s: membros %s" on public.%I', t, p, t);
    end loop;
    execute format('create policy "%s: membros veem" on public.%I for select to authenticated using (public.is_workspace_member(workspace_id))', t, t);
    execute format('create policy "%s: membros criam" on public.%I for insert to authenticated with check (public.is_workspace_member(workspace_id))', t, t);
    execute format('create policy "%s: membros editam" on public.%I for update to authenticated using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id))', t, t);
    execute format('create policy "%s: membros excluem" on public.%I for delete to authenticated using (public.is_workspace_member(workspace_id))', t, t);
  end loop;
end $$;
