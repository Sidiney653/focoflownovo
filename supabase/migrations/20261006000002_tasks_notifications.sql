-- =====================================================================
-- FocoFlow · 0002 · Tarefas, histórico e notificações
-- =====================================================================

create type public.task_status as enum ('pending', 'in_progress', 'in_review', 'done', 'cancelled');
create type public.task_priority as enum ('low', 'medium', 'high', 'urgent');
create type public.notification_type as enum (
  'task_assigned',
  'task_collaborator_added',
  'task_due_soon',
  'task_overdue',
  'task_comment',
  'task_assignee_changed',
  'task_completed'
);

-- ---------------------------------------------------------------------
-- tasks
-- ---------------------------------------------------------------------
create table public.tasks (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  title         text not null check (char_length(trim(title)) between 1 and 200),
  description   text check (char_length(description) <= 10000),
  status        public.task_status not null default 'pending',
  priority      public.task_priority not null default 'medium',
  start_date    date,
  due_date      date,
  due_time      time,
  assignee_id   uuid references public.profiles (id) on delete set null,
  created_by    uuid references public.profiles (id) on delete set null default auth.uid(),
  project       text check (char_length(project) <= 80),
  category      text check (char_length(category) <= 80),
  tags          text[] not null default '{}',
  notes         text check (char_length(notes) <= 10000),
  completed_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint tasks_dates_order check (start_date is null or due_date is null or start_date <= due_date),
  constraint tasks_tags_limit check (cardinality(tags) <= 20)
);

create index tasks_ws_status_idx on public.tasks (workspace_id, status);
create index tasks_ws_due_idx on public.tasks (workspace_id, due_date);
create index tasks_assignee_idx on public.tasks (assignee_id);
create index tasks_created_by_idx on public.tasks (created_by);
create index tasks_tags_idx on public.tasks using gin (tags);
create index tasks_title_trgm_idx on public.tasks using gin (title gin_trgm_ops);

create trigger tasks_updated_at before update on public.tasks
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- task_collaborators (N:N) — um responsável, vários colaboradores
-- ---------------------------------------------------------------------
create table public.task_collaborators (
  task_id     uuid not null references public.tasks (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  added_by    uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  primary key (task_id, user_id)
);
create index task_collaborators_user_idx on public.task_collaborators (user_id);

-- ---------------------------------------------------------------------
-- task_checklists
-- ---------------------------------------------------------------------
create table public.task_checklists (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.tasks (id) on delete cascade,
  title       text not null check (char_length(trim(title)) between 1 and 200),
  is_done     boolean not null default false,
  position    integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index task_checklists_task_idx on public.task_checklists (task_id, position);
create trigger task_checklists_updated_at before update on public.task_checklists
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- task_comments
-- ---------------------------------------------------------------------
create table public.task_comments (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.tasks (id) on delete cascade,
  author_id   uuid references public.profiles (id) on delete set null default auth.uid(),
  body        text not null check (char_length(trim(body)) between 1 and 5000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index task_comments_task_idx on public.task_comments (task_id, created_at);
create trigger task_comments_updated_at before update on public.task_comments
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- task_attachments (arquivo físico no bucket "task-attachments")
-- caminho: {workspace_id}/{task_id}/{uuid}-{nome}
-- ---------------------------------------------------------------------
create table public.task_attachments (
  id           uuid primary key default gen_random_uuid(),
  task_id      uuid not null references public.tasks (id) on delete cascade,
  uploaded_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  file_name    text not null check (char_length(file_name) <= 255),
  file_path    text not null unique,
  mime_type    text,
  size_bytes   bigint not null check (size_bytes >= 0),
  created_at   timestamptz not null default now()
);
create index task_attachments_task_idx on public.task_attachments (task_id);

-- ---------------------------------------------------------------------
-- task_history (somente escrita por triggers)
-- ---------------------------------------------------------------------
create table public.task_history (
  id            uuid primary key default gen_random_uuid(),
  task_id       uuid not null references public.tasks (id) on delete cascade,
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  actor_id      uuid references public.profiles (id) on delete set null,
  action        text not null,
  field         text,
  old_value     text,
  new_value     text,
  created_at    timestamptz not null default now()
);
create index task_history_task_idx on public.task_history (task_id, created_at desc);
create index task_history_ws_idx on public.task_history (workspace_id, created_at desc);

-- ---------------------------------------------------------------------
-- notifications
-- ---------------------------------------------------------------------
create table public.notifications (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  actor_id      uuid references public.profiles (id) on delete set null,
  type          public.notification_type not null,
  title         text not null,
  body          text,
  task_id       uuid references public.tasks (id) on delete cascade,
  read_at       timestamptz,
  created_at    timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;
create index notifications_task_type_idx on public.notifications (task_id, type);

-- =====================================================================
-- Autorização de tarefa
-- Admin/Gestor: todas do workspace. Membro: criadas por ele, onde é
-- responsável ou colaborador.
-- =====================================================================
create or replace function public.can_access_task(_task uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.tasks t
    where t.id = _task
      and public.is_workspace_member(t.workspace_id)
      and (
        public.is_workspace_manager(t.workspace_id)
        or t.assignee_id = auth.uid()
        or t.created_by = auth.uid()
        or exists (select 1 from public.task_collaborators c where c.task_id = t.id and c.user_id = auth.uid())
      )
  );
$$;

-- Destinatários interessados numa tarefa (criador, responsável, colaboradores)
create or replace function public.task_stakeholders(_task uuid)
returns setof uuid
language sql stable security definer set search_path = public
as $$
  select distinct u from (
    select created_by as u from public.tasks where id = _task
    union all
    select assignee_id from public.tasks where id = _task
    union all
    select user_id from public.task_collaborators where task_id = _task
  ) s where u is not null;
$$;

-- Cria uma notificação (ignora o próprio autor do evento)
create or replace function public.notify_user(
  _workspace uuid, _user uuid, _actor uuid, _type public.notification_type,
  _title text, _body text, _task uuid
)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if _user is null or _user is not distinct from _actor then
    return;
  end if;
  if not exists (
    select 1 from public.workspace_members
    where workspace_id = _workspace and user_id = _user and status = 'active'
  ) then
    return;
  end if;
  insert into public.notifications (workspace_id, user_id, actor_id, type, title, body, task_id)
  values (_workspace, _user, _actor, _type, _title, _body, _task);
end;
$$;

create or replace function public.log_task_event(
  _task uuid, _workspace uuid, _actor uuid, _action text,
  _field text default null, _old text default null, _new text default null
)
returns void
language sql security definer set search_path = public
as $$
  insert into public.task_history (task_id, workspace_id, actor_id, action, field, old_value, new_value)
  values (_task, _workspace, _actor, _action, _field, _old, _new);
$$;

-- =====================================================================
-- Triggers de tarefas
-- =====================================================================

-- Validações antes de inserir/alterar
create or replace function public.tasks_before_write()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.workspace_id <> old.workspace_id then
    raise exception 'Não é permitido mover a tarefa para outro workspace.' using errcode = 'P0001';
  end if;

  new.tags := coalesce(
    (select array_agg(distinct lower(trim(t))) from unnest(new.tags) t where trim(t) <> ''),
    '{}'
  );

  if new.assignee_id is not null and not exists (
    select 1 from public.workspace_members
    where workspace_id = new.workspace_id and user_id = new.assignee_id and status = 'active'
  ) and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id) then
    raise exception 'O responsável precisa ser um membro ativo da equipe.' using errcode = 'P0001';
  end if;

  -- Membros só podem atribuir tarefas a si mesmos
  if auth.uid() is not null
     and new.assignee_id is not null
     and new.assignee_id <> auth.uid()
     and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id)
     and not public.is_workspace_manager(new.workspace_id) then
    raise exception 'Apenas administradores e gestores podem atribuir tarefas a outras pessoas.'
      using errcode = '42501';
  end if;

  if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') then
    new.completed_at := now();
  elsif new.status <> 'done' then
    new.completed_at := null;
  end if;

  return new;
end;
$$;

create trigger tasks_before_write before insert or update on public.tasks
  for each row execute function public.tasks_before_write();

-- Histórico + notificações após inserir
create or replace function public.tasks_after_insert()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_actor uuid := coalesce(auth.uid(), new.created_by);
begin
  perform public.log_task_event(new.id, new.workspace_id, v_actor, 'created');
  perform public.notify_user(
    new.workspace_id, new.assignee_id, v_actor, 'task_assigned',
    coalesce(public.profile_name(v_actor), 'Alguém') || ' atribuiu uma tarefa a você',
    new.title, new.id
  );
  return new;
end;
$$;

create trigger tasks_after_insert after insert on public.tasks
  for each row execute function public.tasks_after_insert();

-- Histórico + notificações após alterar
create or replace function public.tasks_after_update()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_actor_name text := coalesce(public.profile_name(auth.uid()), 'Sistema');
  v_user uuid;
begin
  if new.title is distinct from old.title then
    perform public.log_task_event(new.id, new.workspace_id, v_actor, 'title_changed', 'title', old.title, new.title);
  end if;

  if new.status is distinct from old.status then
    perform public.log_task_event(new.id, new.workspace_id, v_actor, 'status_changed', 'status', old.status::text, new.status::text);
    if new.status = 'done' then
      for v_user in select public.task_stakeholders(new.id) loop
        perform public.notify_user(new.workspace_id, v_user, v_actor, 'task_completed',
          v_actor_name || ' concluiu uma tarefa', new.title, new.id);
      end loop;
    end if;
  end if;

  if new.priority is distinct from old.priority then
    perform public.log_task_event(new.id, new.workspace_id, v_actor, 'priority_changed', 'priority', old.priority::text, new.priority::text);
  end if;

  if new.assignee_id is distinct from old.assignee_id then
    perform public.log_task_event(new.id, new.workspace_id, v_actor, 'assignee_changed', 'assignee',
      public.profile_name(old.assignee_id), public.profile_name(new.assignee_id));

    perform public.notify_user(new.workspace_id, new.assignee_id, v_actor, 'task_assigned',
      v_actor_name || ' atribuiu uma tarefa a você', new.title, new.id);
    perform public.notify_user(new.workspace_id, old.assignee_id, v_actor, 'task_assignee_changed',
      v_actor_name || ' alterou o responsável de uma tarefa sua', new.title, new.id);
    if new.created_by is distinct from old.assignee_id and new.created_by is distinct from new.assignee_id then
      perform public.notify_user(new.workspace_id, new.created_by, v_actor, 'task_assignee_changed',
        v_actor_name || ' alterou o responsável da tarefa', new.title, new.id);
    end if;
  end if;

  if new.due_date is distinct from old.due_date or new.due_time is distinct from old.due_time then
    perform public.log_task_event(new.id, new.workspace_id, v_actor, 'due_date_changed', 'due_date',
      nullif(concat_ws(' ', old.due_date::text, to_char(old.due_time, 'HH24:MI')), ''),
      nullif(concat_ws(' ', new.due_date::text, to_char(new.due_time, 'HH24:MI')), ''));
    -- Prazo mudou: permite novos alertas de prazo
    delete from public.notifications
      where task_id = new.id and type in ('task_due_soon', 'task_overdue');
  end if;

  if (new.description, new.notes, new.tags, new.project, new.category, new.start_date)
     is distinct from (old.description, old.notes, old.tags, old.project, old.category, old.start_date) then
    perform public.log_task_event(new.id, new.workspace_id, v_actor, 'details_updated');
  end if;

  return new;
end;
$$;

create trigger tasks_after_update after update on public.tasks
  for each row execute function public.tasks_after_update();

-- Colaboradores
create or replace function public.task_collaborators_before_insert()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare v_ws uuid;
begin
  select workspace_id into v_ws from public.tasks where id = new.task_id;
  if not exists (
    select 1 from public.workspace_members
    where workspace_id = v_ws and user_id = new.user_id and status = 'active'
  ) then
    raise exception 'O colaborador precisa ser um membro ativo da equipe.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger task_collaborators_before_insert before insert on public.task_collaborators
  for each row execute function public.task_collaborators_before_insert();

create or replace function public.task_collaborators_after_change()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_task public.tasks;
  v_actor uuid := auth.uid();
begin
  select * into v_task from public.tasks where id = coalesce(new.task_id, old.task_id);
  if v_task.id is null then
    return null; -- tarefa removida (cascata)
  end if;

  if tg_op = 'INSERT' then
    perform public.log_task_event(v_task.id, v_task.workspace_id, v_actor, 'collaborator_added', 'collaborators',
      null, public.profile_name(new.user_id));
    perform public.notify_user(v_task.workspace_id, new.user_id, v_actor, 'task_collaborator_added',
      coalesce(public.profile_name(v_actor), 'Alguém') || ' adicionou você como colaborador',
      v_task.title, v_task.id);
  else
    perform public.log_task_event(v_task.id, v_task.workspace_id, v_actor, 'collaborator_removed', 'collaborators',
      public.profile_name(old.user_id), null);
  end if;
  return null;
end;
$$;

create trigger task_collaborators_after_change after insert or delete on public.task_collaborators
  for each row execute function public.task_collaborators_after_change();

-- Comentários
create or replace function public.task_comments_after_insert()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_task public.tasks;
  v_user uuid;
begin
  select * into v_task from public.tasks where id = new.task_id;
  perform public.log_task_event(v_task.id, v_task.workspace_id, new.author_id, 'comment_added');
  for v_user in select public.task_stakeholders(v_task.id) loop
    perform public.notify_user(v_task.workspace_id, v_user, new.author_id, 'task_comment',
      coalesce(public.profile_name(new.author_id), 'Alguém') || ' comentou em uma tarefa',
      left(new.body, 140), v_task.id);
  end loop;
  return null;
end;
$$;

create trigger task_comments_after_insert after insert on public.task_comments
  for each row execute function public.task_comments_after_insert();

-- Anexos
create or replace function public.task_attachments_after_change()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare v_ws uuid;
begin
  select workspace_id into v_ws from public.tasks where id = coalesce(new.task_id, old.task_id);
  if v_ws is null then
    return null;
  end if;
  if tg_op = 'INSERT' then
    perform public.log_task_event(new.task_id, v_ws, auth.uid(), 'attachment_added', 'attachments', null, new.file_name);
  else
    perform public.log_task_event(old.task_id, v_ws, auth.uid(), 'attachment_removed', 'attachments', old.file_name, null);
  end if;
  return null;
end;
$$;

create trigger task_attachments_after_change after insert or delete on public.task_attachments
  for each row execute function public.task_attachments_after_change();

-- Checklist (registra item concluído/reaberto)
create or replace function public.task_checklists_after_update()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare v_ws uuid;
begin
  if new.is_done is distinct from old.is_done then
    select workspace_id into v_ws from public.tasks where id = new.task_id;
    perform public.log_task_event(new.task_id, v_ws, auth.uid(),
      case when new.is_done then 'checklist_item_done' else 'checklist_item_reopened' end,
      'checklist', null, new.title);
  end if;
  return null;
end;
$$;

create trigger task_checklists_after_update after update on public.task_checklists
  for each row execute function public.task_checklists_after_update();

-- =====================================================================
-- Alertas de prazo (prazo próximo / atrasada) — gerados sob demanda
-- para o usuário logado. Opcional: agende sync_all_deadline_notifications
-- com pg_cron (ver docs/SETUP.md).
-- =====================================================================
create or replace function public.generate_deadline_notifications(_user uuid)
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  v_count integer := 0;
  v_rows integer;
begin
  insert into public.notifications (workspace_id, user_id, type, title, body, task_id)
  select t.workspace_id, _user, 'task_due_soon', 'Prazo próximo: entrega até amanhã', t.title, t.id
  from public.tasks t
  join public.workspace_members m on m.workspace_id = t.workspace_id and m.user_id = _user and m.status = 'active'
  where t.status not in ('done', 'cancelled')
    and t.due_date between current_date and current_date + 1
    and (t.assignee_id = _user or exists (select 1 from public.task_collaborators c where c.task_id = t.id and c.user_id = _user))
    and not exists (select 1 from public.notifications n where n.task_id = t.id and n.user_id = _user and n.type = 'task_due_soon');
  get diagnostics v_rows = row_count;
  v_count := v_count + v_rows;

  insert into public.notifications (workspace_id, user_id, type, title, body, task_id)
  select t.workspace_id, _user, 'task_overdue', 'Tarefa atrasada', t.title, t.id
  from public.tasks t
  join public.workspace_members m on m.workspace_id = t.workspace_id and m.user_id = _user and m.status = 'active'
  where t.status not in ('done', 'cancelled')
    and t.due_date < current_date
    and (t.assignee_id = _user or exists (select 1 from public.task_collaborators c where c.task_id = t.id and c.user_id = _user))
    and not exists (select 1 from public.notifications n where n.task_id = t.id and n.user_id = _user and n.type = 'task_overdue');
  get diagnostics v_rows = row_count;
  return v_count + v_rows;
end;
$$;

-- Chamável pelo cliente: só gera para o próprio usuário
create or replace function public.sync_deadline_notifications()
returns integer
language sql security definer set search_path = public
as $$
  select case when auth.uid() is null then 0 else public.generate_deadline_notifications(auth.uid()) end;
$$;

-- Para pg_cron (roda como postgres): todos os usuários ativos
create or replace function public.sync_all_deadline_notifications()
returns integer
language plpgsql security definer set search_path = public
as $$
declare v_total integer := 0; v_user uuid;
begin
  for v_user in select distinct user_id from public.workspace_members where status = 'active' loop
    v_total := v_total + public.generate_deadline_notifications(v_user);
  end loop;
  return v_total;
end;
$$;

-- =====================================================================
-- RLS
-- =====================================================================
alter table public.tasks enable row level security;
alter table public.task_collaborators enable row level security;
alter table public.task_checklists enable row level security;
alter table public.task_comments enable row level security;
alter table public.task_attachments enable row level security;
alter table public.task_history enable row level security;
alter table public.notifications enable row level security;

-- tasks
create policy "tasks: visualizar com permissão" on public.tasks
  for select to authenticated using (public.can_access_task(id));

create policy "tasks: membros criam no próprio workspace" on public.tasks
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id) and created_by = auth.uid());

create policy "tasks: editar com permissão" on public.tasks
  for update to authenticated
  using (public.can_access_task(id))
  with check (public.is_workspace_member(workspace_id));

create policy "tasks: excluir (gestão ou criador)" on public.tasks
  for delete to authenticated
  using (public.is_workspace_manager(workspace_id) or created_by = auth.uid());

-- subrecursos herdam a permissão da tarefa
create policy "collaborators: ver" on public.task_collaborators
  for select to authenticated using (public.can_access_task(task_id));
create policy "collaborators: adicionar" on public.task_collaborators
  for insert to authenticated with check (public.can_access_task(task_id));
create policy "collaborators: remover" on public.task_collaborators
  for delete to authenticated using (public.can_access_task(task_id));

create policy "checklist: ver" on public.task_checklists
  for select to authenticated using (public.can_access_task(task_id));
create policy "checklist: criar" on public.task_checklists
  for insert to authenticated with check (public.can_access_task(task_id));
create policy "checklist: editar" on public.task_checklists
  for update to authenticated using (public.can_access_task(task_id)) with check (public.can_access_task(task_id));
create policy "checklist: excluir" on public.task_checklists
  for delete to authenticated using (public.can_access_task(task_id));

create policy "comments: ver" on public.task_comments
  for select to authenticated using (public.can_access_task(task_id));
create policy "comments: criar como si mesmo" on public.task_comments
  for insert to authenticated with check (public.can_access_task(task_id) and author_id = auth.uid());
create policy "comments: autor edita" on public.task_comments
  for update to authenticated using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy "comments: autor ou gestão exclui" on public.task_comments
  for delete to authenticated
  using (
    author_id = auth.uid()
    or exists (select 1 from public.tasks t where t.id = task_id and public.is_workspace_manager(t.workspace_id))
  );

create policy "attachments: ver" on public.task_attachments
  for select to authenticated using (public.can_access_task(task_id));
create policy "attachments: enviar" on public.task_attachments
  for insert to authenticated with check (public.can_access_task(task_id) and uploaded_by = auth.uid());
create policy "attachments: excluir" on public.task_attachments
  for delete to authenticated using (public.can_access_task(task_id));

create policy "history: ver" on public.task_history
  for select to authenticated using (public.can_access_task(task_id));

create policy "notifications: ver as próprias" on public.notifications
  for select to authenticated using (user_id = auth.uid());
create policy "notifications: marcar as próprias" on public.notifications
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "notifications: excluir as próprias" on public.notifications
  for delete to authenticated using (user_id = auth.uid());

-- Funções internas
revoke execute on function public.notify_user(uuid, uuid, uuid, public.notification_type, text, text, uuid) from public, anon, authenticated;
revoke execute on function public.log_task_event(uuid, uuid, uuid, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.generate_deadline_notifications(uuid) from public, anon, authenticated;
revoke execute on function public.sync_all_deadline_notifications() from public, anon, authenticated;
revoke execute on function public.sync_deadline_notifications() from public, anon;
grant execute on function public.sync_deadline_notifications() to authenticated;
