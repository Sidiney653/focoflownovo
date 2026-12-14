-- 0029: vínculo explícito dashboard -> contas/campanhas Meta (idempotente).
alter table public.tracking_ad_accounts add column if not exists dashboard text;
create table if not exists public.tracking_dashboard_campaigns (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  dashboard text not null,
  account_id text not null,
  campaign_id text not null,
  campaign_name text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, dashboard, campaign_id)
);
alter table public.tracking_dashboard_campaigns enable row level security;
drop policy if exists "tracking_dashboard_campaigns: membros veem" on public.tracking_dashboard_campaigns;
create policy "tracking_dashboard_campaigns: membros veem" on public.tracking_dashboard_campaigns
  for select to authenticated using (public.is_workspace_member(workspace_id));
drop policy if exists "tracking_dashboard_campaigns: membros editam" on public.tracking_dashboard_campaigns;
create policy "tracking_dashboard_campaigns: membros editam" on public.tracking_dashboard_campaigns
  for all to authenticated using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));
grant select, insert, update, delete on public.tracking_dashboard_campaigns to authenticated;

do $$
declare ws uuid;
begin
  select id into ws from public.workspaces order by created_at asc limit 1;
  if ws is null then raise exception 'workspace não encontrado'; end if;
  insert into public.tracking_ad_accounts (workspace_id, account_id, name, active, dashboard, product)
  values
    (ws,'1666047994959738','CA 02 - BOLO FATIAS',true,'FATIAS DE BOLO 01','Rebanadas de Pastel PRO'),
    (ws,'1933373371372136','CA 03 - KIDS ATIVIDADES - BR',true,'Principal','Mundo de las Cápsulas')
  on conflict (workspace_id, account_id) do update set
    name=excluded.name, active=true, dashboard=excluded.dashboard, product=excluded.product, updated_at=now();

  insert into public.tracking_dashboard_campaigns (workspace_id,dashboard,account_id,campaign_id,campaign_name,active)
  values
    (ws,'FATIAS DE BOLO 01','1666047994959738','120252802939100786','Campanha  01 Fatias de bolo',true),
    (ws,'FATIAS DE BOLO 01','1666047994959738','120253005783700786','Campanha 09 Fatias de bolo - 13/12',true),
    (ws,'FATIAS DE BOLO 01','1666047994959738','120253005783680786','Campanha 10 Fatias de bolo - 13/12',true),
    (ws,'FATIAS DE BOLO 01','1666047994959738','120253005783770786','Campanha 11 Fatias de bolo - 13/12',true),
    (ws,'Principal','1666047994959738','120252802939100786','Campanha  01 Fatias de bolo',true),
    (ws,'Principal','1666047994959738','120253005783700786','Campanha 09 Fatias de bolo - 13/12',true),
    (ws,'Principal','1666047994959738','120253005783680786','Campanha 10 Fatias de bolo - 13/12',true),
    (ws,'Principal','1666047994959738','120253005783770786','Campanha 11 Fatias de bolo - 13/12',true),
    (ws,'Principal','1933373371372136','52847001105054','Campanha Capsula cha 01 - 10/12',true),
    (ws,'Principal','1933373371372136','52847003486454','Campanha Capsula cha 02 - 10/12',true),
    (ws,'Principal','1933373371372136','52847003751054','Campanha Capsula cha 03 - 10/12',true)
  on conflict (workspace_id,dashboard,campaign_id) do update set
    account_id=excluded.account_id, campaign_name=excluded.campaign_name, active=true, updated_at=now();
end $$;
