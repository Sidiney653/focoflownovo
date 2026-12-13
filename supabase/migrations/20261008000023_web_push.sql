-- FocoFlow · 0023 · Web Push (alertas de venda/IC no celular)
-- push_subscriptions: aparelhos inscritos (um por navegador/celular).
-- push_config: chaves VAPID — SOMENTE service role (sem policy para
-- authenticated: a chave privada nunca sai do servidor). A linha é
-- criada pela rota POST /api/push/setup na primeira ativação.
-- Idempotente.

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  endpoint text not null unique check (char_length(endpoint) between 10 and 2000),
  p256dh text not null check (char_length(p256dh) between 10 and 500),
  auth text not null check (char_length(auth) between 5 and 200),
  user_agent text check (user_agent is null or char_length(user_agent) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_subscriptions_workspace_idx
  on public.push_subscriptions (workspace_id);

create table if not exists public.push_config (
  id integer primary key default 1 check (id = 1),
  vapid_public_key text not null,
  vapid_private_key text not null,
  created_at timestamptz not null default now()
);

do $$
begin
  drop trigger if exists push_subscriptions_updated_at on public.push_subscriptions;
  create trigger push_subscriptions_updated_at before update on public.push_subscriptions
    for each row execute function public.set_updated_at();
end $$;

alter table public.push_subscriptions enable row level security;
drop policy if exists "push_subscriptions: membros veem" on public.push_subscriptions;
create policy "push_subscriptions: membros veem" on public.push_subscriptions
  for select to authenticated using (public.is_workspace_member(workspace_id));
drop policy if exists "push_subscriptions: membros criam" on public.push_subscriptions;
create policy "push_subscriptions: membros criam" on public.push_subscriptions
  for insert to authenticated with check (public.is_workspace_member(workspace_id));
drop policy if exists "push_subscriptions: membros editam" on public.push_subscriptions;
create policy "push_subscriptions: membros editam" on public.push_subscriptions
  for update to authenticated using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));
drop policy if exists "push_subscriptions: membros excluem" on public.push_subscriptions;
create policy "push_subscriptions: membros excluem" on public.push_subscriptions
  for delete to authenticated using (public.is_workspace_member(workspace_id));

-- push_config: RLS ligado e NENHUMA policy — só a service role acessa.
alter table public.push_config enable row level security;
