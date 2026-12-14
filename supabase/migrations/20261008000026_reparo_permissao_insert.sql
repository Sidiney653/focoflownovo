-- 0026: reparo de permissão de inserção (Sidiney, 2026-12-14)
-- Sintoma: logado no FocoFlow, qualquer "adicionar" (Tarefas, Notas,
-- Finanças, Metas...) retorna "Você não tem permissão para esta ação"
-- (42501 / RLS), embora a leitura e a sessão funcionem.
-- Causa provável no banco ao vivo: grant de INSERT ausente para o papel
-- authenticated e/ou policy de INSERT ausente/divergente nas tabelas
-- criadas via SQL Editor (o código e as migrations 0001-0025 estão
-- coerentes: sessão resolve workspace pela membership ativa e insere
-- com workspace_id + created_by/user_id do próprio usuário).
-- Este reparo é idempotente e não apaga dados:
--   1. dono do workspace sempre membro admin ativo (backfill);
--   2. grants de leitura/escrita para authenticated (exceto segredos);
--   3. policies de INSERT recriadas nas tabelas principais do usuário;
--   4. qualquer outra tabela com workspace_id sem policy de INSERT
--      ganha uma de membro do workspace (exceto tabelas de sistema).

-- 1) Backfill: criador do workspace = admin ativo
insert into public.workspace_members (workspace_id, user_id, role, status)
select w.id, w.created_by, 'admin', 'active'
from public.workspaces w
where w.created_by is not null
on conflict (workspace_id, user_id)
do update set role = 'admin', status = 'active';

-- 2) Grants (RLS continua decidindo linha a linha)
do $$
declare
  t record;
begin
  for t in
    select tablename from pg_tables
    where schemaname = 'public'
      and tablename not in (
        'muse_import_config', 'tracking_pixel_secrets',
        'tracking_webhook_secrets', 'tracking_api_credentials',
        'push_config', 'hotmart_events'
      )
  loop
    execute format(
      'grant select, insert, update, delete on public.%I to authenticated',
      t.tablename
    );
  end loop;
end $$;

grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.is_workspace_member(uuid) to authenticated;
grant execute on function public.is_workspace_manager(uuid) to authenticated;
grant execute on function public.is_workspace_admin(uuid) to authenticated;
grant execute on function public.can_access_task(uuid) to authenticated;

-- 3) Policies de INSERT das tabelas principais: recriar do zero
do $$
declare
  t text;
  p record;
begin
  foreach t in array array[
    'tasks', 'notes', 'note_folders', 'financial_transactions', 'debts',
    'clients', 'goals', 'habits', 'habit_logs', 'plans', 'content_items',
    'content_types', 'offers', 'traffic_reports', 'hotmart_sales',
    'funnel_maps', 'ready_offers', 'memory_items', 'focus_sessions',
    'memories', 'task_checklists', 'task_comments', 'task_collaborators'
  ]
  loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;
    execute format('alter table public.%I enable row level security', t);
    for p in
      select policyname from pg_policies
      where schemaname = 'public' and tablename = t and cmd = 'INSERT'
    loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    if t in ('task_checklists', 'task_comments', 'task_collaborators') then
      execute format(
        'create policy %I on public.%I for insert to authenticated '
        'with check (public.can_access_task(task_id))',
        t || ': membros criam (reparo 0026)', t
      );
    elsif t = 'habit_logs' then
      execute format(
        'create policy %I on public.%I for insert to authenticated '
        'with check (user_id = auth.uid())',
        t || ': membros criam (reparo 0026)', t
      );
    else
      execute format(
        'create policy %I on public.%I for insert to authenticated '
        'with check (public.is_workspace_member(workspace_id))',
        t || ': membros criam (reparo 0026)', t
      );
    end if;
  end loop;
end $$;

-- 4) Demais tabelas com workspace_id sem nenhuma policy de INSERT
do $$
declare
  t record;
begin
  for t in
    select c.table_name
    from information_schema.columns c
    where c.table_schema = 'public' and c.column_name = 'workspace_id'
      and c.table_name not in (
        'muse_import_config', 'tracking_pixel_secrets',
        'tracking_webhook_secrets', 'tracking_api_credentials',
        'push_config', 'hotmart_events', 'excluded_offers',
        'radar_refresh', 'offer_observations', 'notifications',
        'task_history', 'tracking_pixel_events', 'tracking_rule_runs'
      )
      and not exists (
        select 1 from pg_policies p
        where p.schemaname = 'public' and p.tablename = c.table_name
          and p.cmd = 'INSERT'
      )
  loop
    execute format('alter table public.%I enable row level security', t.table_name);
    execute format(
      'create policy %I on public.%I for insert to authenticated '
      'with check (public.is_workspace_member(workspace_id))',
      t.table_name || ': membros criam (reparo 0026)', t.table_name
    );
  end loop;
end $$;
