-- FocoFlow · 0024 · Integrações ilimitadas estilo Utmify
-- SOMENTE Meta/Facebook (tráfego) + plataformas de venda.
-- Sem Google, sem Kwai, sem TikTok, sem Taboola.
-- Webhooks, credenciais de API, pixels Meta, números WhatsApp,
-- parâmetros personalizados e contas de anúncio: quantos quiser.
-- Segredos ficam em tabelas SEM policies (só service role lê/escreve);
-- a API devolve sempre mascarado. Idempotente.

alter table public.hotmart_events add column if not exists platform text not null default 'hotmart';
alter table public.hotmart_events add column if not exists webhook_id uuid;
alter table public.hotmart_events add column if not exists src text;

create table if not exists public.tracking_ad_accounts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  account_id text not null check (account_id ~ '^[0-9]{5,30}$'),
  name text not null default '',
  status text not null default 'Ativa',
  active boolean not null default true,
  product text check (product is null or char_length(product) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, account_id)
);

create table if not exists public.tracking_webhooks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  name text not null check (char_length(trim(name)) between 1 and 160),
  platform text not null check (char_length(platform) between 1 and 60),
  active boolean not null default true,
  ignore_recurrence boolean not null default false,
  last_event_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.tracking_webhook_secrets (
  webhook_id uuid primary key references public.tracking_webhooks (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  secrets jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.tracking_api_credentials (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  name text not null check (char_length(trim(name)) between 1 and 160),
  token_hash text not null,
  token_prefix text not null default '',
  active boolean not null default true,
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tracking_pixels (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  name text not null check (char_length(trim(name)) between 1 and 160),
  type text not null default 'meta' check (type = 'meta'),
  active boolean not null default true,
  subpixels jsonb not null default '[]'::jsonb,
  rules jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.tracking_pixel_secrets (
  pixel_config_id uuid primary key references public.tracking_pixels (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  secrets jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.tracking_pixel_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  pixel_config_id uuid references public.tracking_pixels (id) on delete set null,
  pixel_id text,
  event_name text not null,
  event_id text,
  status text not null default 'received' check (status in ('received','sent','error','skipped')),
  detail text check (detail is null or char_length(detail) <= 1000),
  url text check (url is null or char_length(url) <= 1000),
  value numeric(14,2),
  currency text check (currency is null or char_length(currency) = 3),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.tracking_whatsapp_numbers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 160),
  number text not null check (char_length(number) between 8 and 30),
  pixel_config_id uuid references public.tracking_pixels (id) on delete set null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tracking_custom_params (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (name ~ '^[a-zA-Z0-9_]{1,60}$'),
  created_at timestamptz not null default now(),
  unique (workspace_id, name)
);

create table if not exists public.tracking_scheduled_reports (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 160),
  channel text not null default 'email' check (channel in ('email','whatsapp','app')),
  destination text check (destination is null or char_length(destination) <= 200),
  frequency text not null default 'diario' check (frequency in ('diario','semanal','mensal')),
  send_time text not null default '08:00',
  metrics jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  last_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Regras: condições múltiplas E/OU + ação duplicar + contas.
alter table public.tracking_rules add column if not exists conditions jsonb not null default '[]'::jsonb;
alter table public.tracking_rules add column if not exists logic text not null default 'E';
alter table public.tracking_rules add column if not exists account_ids jsonb not null default '[]'::jsonb;
alter table public.tracking_rules drop constraint if exists tracking_rules_action_check;
alter table public.tracking_rules add constraint tracking_rules_action_check
  check (action in ('pause','activate','budget_up','budget_down','duplicate'));
alter table public.tracking_rules drop constraint if exists tracking_rules_metric_check;
alter table public.tracking_rules add constraint tracking_rules_metric_check
  check (metric in ('spend','cpc','ctr','cpv','cpi','cpa','roas','roi','profit','sales','ic','impressions','clicks','page_views','revenue','margin'));

-- Taxas: impostos sobre faturamento e metas além das taxas/custos.
alter table public.tracking_fees drop constraint if exists tracking_fees_kind_check;
alter table public.tracking_fees add constraint tracking_fees_kind_check
  check (kind in ('meta_tax','fee','product_cost','tax','goal'));

do $$
declare t text;
begin
  foreach t in array array['tracking_ad_accounts','tracking_webhooks','tracking_api_credentials','tracking_pixels','tracking_whatsapp_numbers','tracking_scheduled_reports']
  loop
    execute format('drop trigger if exists %I_updated_at on public.%I', t, t);
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;

create index if not exists tracking_pixel_events_ws_idx on public.tracking_pixel_events (workspace_id, created_at desc);
create index if not exists tracking_webhooks_ws_idx on public.tracking_webhooks (workspace_id, platform);
create index if not exists tracking_pixels_ws_idx on public.tracking_pixels (workspace_id, active);

-- RLS membro nas tabelas de configuração (sem segredos).
do $$
declare t text; p text;
begin
  foreach t in array array['tracking_ad_accounts','tracking_webhooks','tracking_pixels','tracking_whatsapp_numbers','tracking_custom_params','tracking_scheduled_reports']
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

-- Pixel events: membro só lê; escrita é service role (loader/webhook).
alter table public.tracking_pixel_events enable row level security;
drop policy if exists "tracking_pixel_events: membros veem" on public.tracking_pixel_events;
create policy "tracking_pixel_events: membros veem" on public.tracking_pixel_events
  for select to authenticated using (public.is_workspace_member(workspace_id));

-- Segredos e credenciais: RLS ligado SEM policies = só service role.
alter table public.tracking_webhook_secrets enable row level security;
alter table public.tracking_pixel_secrets enable row level security;
alter table public.tracking_api_credentials enable row level security;
