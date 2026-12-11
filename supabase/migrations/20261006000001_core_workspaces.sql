-- =====================================================================
-- FocoFlow · 0001 · Núcleo: perfis, workspaces, membros, convites, RBAC
-- =====================================================================
-- Conceito: "teams" da especificação = "workspaces" aqui. Cada workspace é
-- uma equipe; workspace_members é a tabela "team_members".

create extension if not exists pgcrypto;
create extension if not exists citext;
create extension if not exists pg_trgm;

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------
create type public.workspace_role as enum ('admin', 'manager', 'member');
create type public.member_status as enum ('active', 'inactive');
create type public.invitation_status as enum ('pending', 'accepted', 'revoked');

-- ---------------------------------------------------------------------
-- Utilitário: updated_at
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- profiles (1:1 com auth.users)
-- ---------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null default '' check (char_length(full_name) <= 120),
  email       citext not null unique,
  avatar_url  text,
  job_title   text check (char_length(job_title) <= 80),
  phone       text check (char_length(phone) <= 30),
  status      public.member_status not null default 'active',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- workspaces (= teams)
-- ---------------------------------------------------------------------
create table public.workspaces (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 2 and 80),
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger workspaces_updated_at before update on public.workspaces
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- workspace_members (= team_members)
-- Cargo e telefone podem variar por equipe, por isso ficam aqui também.
-- ---------------------------------------------------------------------
create table public.workspace_members (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  role          public.workspace_role not null default 'member',
  job_title     text check (char_length(job_title) <= 80),
  phone         text check (char_length(phone) <= 30),
  status        public.member_status not null default 'active',
  joined_at     date not null default current_date,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (workspace_id, user_id)
);

create index workspace_members_user_idx on public.workspace_members (user_id);
create index workspace_members_ws_role_idx on public.workspace_members (workspace_id, role);

create trigger workspace_members_updated_at before update on public.workspace_members
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- workspace_invitations: convites para e-mails que ainda não têm conta.
-- Ao se cadastrar com o e-mail convidado, o usuário entra automaticamente.
-- ---------------------------------------------------------------------
create table public.workspace_invitations (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  email         citext not null,
  full_name     text check (char_length(full_name) <= 120),
  role          public.workspace_role not null default 'member',
  job_title     text check (char_length(job_title) <= 80),
  phone         text check (char_length(phone) <= 30),
  invited_by    uuid references public.profiles (id) on delete set null,
  status        public.invitation_status not null default 'pending',
  accepted_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create unique index workspace_invitations_pending_uidx
  on public.workspace_invitations (workspace_id, email) where status = 'pending';
create index workspace_invitations_email_idx on public.workspace_invitations (email) where status = 'pending';

create trigger workspace_invitations_updated_at before update on public.workspace_invitations
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Funções de autorização (SECURITY DEFINER para evitar recursão de RLS)
-- Ponto único para evoluir para permissões personalizadas no futuro.
-- ---------------------------------------------------------------------
create or replace function public.is_workspace_member(_workspace uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.workspace_members
    where workspace_id = _workspace and user_id = auth.uid() and status = 'active'
  );
$$;

create or replace function public.workspace_role_of(_workspace uuid)
returns public.workspace_role
language sql stable security definer set search_path = public
as $$
  select role from public.workspace_members
  where workspace_id = _workspace and user_id = auth.uid() and status = 'active';
$$;

create or replace function public.has_workspace_role(_workspace uuid, _roles public.workspace_role[])
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(public.workspace_role_of(_workspace) = any (_roles), false);
$$;

create or replace function public.is_workspace_manager(_workspace uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.has_workspace_role(_workspace, array['admin', 'manager']::public.workspace_role[]);
$$;

create or replace function public.is_workspace_admin(_workspace uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.has_workspace_role(_workspace, array['admin']::public.workspace_role[]);
$$;

create or replace function public.shares_workspace_with(_user uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1
    from public.workspace_members a
    join public.workspace_members b on a.workspace_id = b.workspace_id
    where a.user_id = auth.uid() and a.status = 'active' and b.user_id = _user
  );
$$;

create or replace function public.profile_name(_user uuid)
returns text
language sql stable security definer set search_path = public
as $$
  select coalesce(nullif(full_name, ''), email::text) from public.profiles where id = _user;
$$;

-- ---------------------------------------------------------------------
-- Ao criar workspace → criador vira administrador
-- ---------------------------------------------------------------------
create or replace function public.handle_new_workspace()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.created_by is not null then
    insert into public.workspace_members (workspace_id, user_id, role)
    values (new.id, new.created_by, 'admin')
    on conflict (workspace_id, user_id) do nothing;
  end if;
  return new;
end;
$$;

create trigger on_workspace_created after insert on public.workspaces
  for each row execute function public.handle_new_workspace();

-- ---------------------------------------------------------------------
-- Impede que o workspace fique sem administrador ativo
-- ---------------------------------------------------------------------
create or replace function public.guard_last_admin()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  -- Exclusões em cascata (workspace ou usuário removido) são permitidas
  if not exists (select 1 from public.workspaces where id = old.workspace_id)
     or not exists (select 1 from public.profiles where id = old.user_id) then
    return coalesce(new, old);
  end if;

  if old.role = 'admin' and old.status = 'active'
     and (tg_op = 'DELETE' or new.role <> 'admin' or new.status <> 'active') then
    if not exists (
      select 1 from public.workspace_members
      where workspace_id = old.workspace_id and role = 'admin' and status = 'active' and id <> old.id
    ) then
      raise exception 'O workspace precisa de pelo menos um administrador ativo.'
        using errcode = 'P0001';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

create trigger workspace_members_guard_last_admin
  before update or delete on public.workspace_members
  for each row execute function public.guard_last_admin();

-- ---------------------------------------------------------------------
-- Novo usuário (auth) → cria perfil, aceita convites pendentes.
-- Sem convite → cria workspace pessoal onde ele é administrador.
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_name text := coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1));
  v_inv record;
  v_joined int := 0;
begin
  insert into public.profiles (id, full_name, email)
  values (new.id, v_name, new.email)
  on conflict (id) do nothing;

  for v_inv in
    select * from public.workspace_invitations
    where email = new.email::citext and status = 'pending'
  loop
    insert into public.workspace_members (workspace_id, user_id, role, job_title, phone)
    values (v_inv.workspace_id, new.id, v_inv.role, v_inv.job_title, v_inv.phone)
    on conflict (workspace_id, user_id) do nothing;

    update public.workspace_invitations
      set status = 'accepted', accepted_at = now()
      where id = v_inv.id;

    v_joined := v_joined + 1;
  end loop;

  if v_joined = 0 then
    insert into public.workspaces (name, created_by) values ('Workspace de ' || v_name, new.id);
  end if;

  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Mantém e-mail do perfil sincronizado quando alterado no Auth
create or replace function public.handle_user_email_change()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.email is distinct from old.email then
    update public.profiles set email = new.email where id = new.id;
  end if;
  return new;
end;
$$;

create trigger on_auth_user_email_changed after update of email on auth.users
  for each row execute function public.handle_user_email_change();

-- ---------------------------------------------------------------------
-- RPC: adicionar membro (usuário existente) ou registrar convite.
-- Retorna 'added' | 'invited' | 'already_member'
-- ---------------------------------------------------------------------
create or replace function public.invite_member(
  _workspace uuid,
  _email text,
  _full_name text,
  _role public.workspace_role,
  _job_title text default null,
  _phone text default null
)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  v_user uuid;
  v_status public.member_status;
begin
  if not public.is_workspace_admin(_workspace) then
    raise exception 'Apenas administradores podem adicionar membros.' using errcode = '42501';
  end if;

  select id into v_user from public.profiles where email = lower(trim(_email))::citext;

  if v_user is not null then
    select status into v_status from public.workspace_members
      where workspace_id = _workspace and user_id = v_user;

    if v_status = 'active' then
      return 'already_member';
    elsif v_status = 'inactive' then
      update public.workspace_members
        set status = 'active', role = _role,
            job_title = coalesce(_job_title, job_title), phone = coalesce(_phone, phone)
        where workspace_id = _workspace and user_id = v_user;
      return 'added';
    end if;

    insert into public.workspace_members (workspace_id, user_id, role, job_title, phone)
    values (_workspace, v_user, _role, _job_title, _phone);
    return 'added';
  end if;

  insert into public.workspace_invitations (workspace_id, email, full_name, role, job_title, phone, invited_by)
  values (_workspace, lower(trim(_email)), _full_name, _role, _job_title, _phone, auth.uid())
  on conflict (workspace_id, email) where status = 'pending'
  do update set full_name = excluded.full_name, role = excluded.role,
                job_title = excluded.job_title, phone = excluded.phone, invited_by = excluded.invited_by;
  return 'invited';
end;
$$;

-- RPC: criar novo workspace (evita a corrida RLS do INSERT ... RETURNING)
create or replace function public.create_workspace(_name text)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Não autenticado.' using errcode = '42501';
  end if;
  insert into public.workspaces (name, created_by) values (trim(_name), auth.uid()) returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_invitations enable row level security;

-- profiles
create policy "profiles: ver o próprio e colegas de workspace" on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.shares_workspace_with(id));

create policy "profiles: editar o próprio" on public.profiles
  for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- workspaces
create policy "workspaces: membros visualizam" on public.workspaces
  for select to authenticated using (public.is_workspace_member(id));

create policy "workspaces: admin edita" on public.workspaces
  for update to authenticated
  using (public.is_workspace_admin(id)) with check (public.is_workspace_admin(id));

create policy "workspaces: admin exclui" on public.workspaces
  for delete to authenticated using (public.is_workspace_admin(id));

-- workspace_members
create policy "members: membros visualizam a equipe" on public.workspace_members
  for select to authenticated using (public.is_workspace_member(workspace_id));

create policy "members: admin adiciona" on public.workspace_members
  for insert to authenticated with check (public.is_workspace_admin(workspace_id));

create policy "members: admin edita" on public.workspace_members
  for update to authenticated
  using (public.is_workspace_admin(workspace_id)) with check (public.is_workspace_admin(workspace_id));

create policy "members: admin remove" on public.workspace_members
  for delete to authenticated using (public.is_workspace_admin(workspace_id));

-- workspace_invitations
create policy "invitations: admin e gestor visualizam" on public.workspace_invitations
  for select to authenticated using (public.is_workspace_manager(workspace_id));

create policy "invitations: admin atualiza" on public.workspace_invitations
  for update to authenticated
  using (public.is_workspace_admin(workspace_id)) with check (public.is_workspace_admin(workspace_id));

create policy "invitations: admin exclui" on public.workspace_invitations
  for delete to authenticated using (public.is_workspace_admin(workspace_id));

-- Funções internas não devem ser chamadas via API
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.handle_new_workspace() from public, anon, authenticated;
revoke execute on function public.guard_last_admin() from public, anon, authenticated;
revoke execute on function public.handle_user_email_change() from public, anon, authenticated;
revoke execute on function public.invite_member(uuid, text, text, public.workspace_role, text, text) from public, anon;
revoke execute on function public.create_workspace(text) from public, anon;
grant execute on function public.invite_member(uuid, text, text, public.workspace_role, text, text) to authenticated;
grant execute on function public.create_workspace(text) to authenticated;
