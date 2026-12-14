-- FocoFlow · 0032 · Cache persistente do Meta Ads (último dado bom)
-- O cache em memória é por instância da Vercel: instância nova, sem
-- último dado bom, zerava gasto/cliques/visitas quando o Meta limitava
-- as consultas (#80004). Esta tabela guarda o último resultado bom de
-- cada consulta (nível + período + contas) compartilhado entre todas
-- as instâncias, mais o cooldown do backoff. Acesso só via service
-- role no servidor (RLS ligada, sem policy para authenticated).
create table if not exists public.tracking_meta_cache (
  cache_key text primary key,
  rows jsonb,
  fetched_at timestamptz,
  cooldown_until timestamptz,
  cooldown_strikes integer not null default 0,
  last_error text,
  updated_at timestamptz not null default now()
);

alter table public.tracking_meta_cache enable row level security;
revoke all on public.tracking_meta_cache from anon, authenticated;
grant all on public.tracking_meta_cache to service_role;
