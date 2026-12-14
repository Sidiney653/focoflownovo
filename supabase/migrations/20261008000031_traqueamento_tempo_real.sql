-- FocoFlow · 0031 · Eventos em tempo real no Traqueamento
-- Publica tracking_pixel_events (e garante hotmart_events) no
-- Supabase Realtime: aba Eventos e Resumo atualizam sozinhos.
-- RLS de leitura por membro já existe nas duas tabelas (0021/0024/0028).
alter table public.tracking_pixel_events enable row level security;
drop policy if exists "tracking_pixel_events: membros veem" on public.tracking_pixel_events;
create policy "tracking_pixel_events: membros veem" on public.tracking_pixel_events
  for select to authenticated using (public.is_workspace_member(workspace_id));
grant select on public.tracking_pixel_events to authenticated;

alter table public.hotmart_events enable row level security;
drop policy if exists "hotmart_events: membros veem" on public.hotmart_events;
create policy "hotmart_events: membros veem" on public.hotmart_events
  for select to authenticated using (public.is_workspace_member(workspace_id));
grant select on public.hotmart_events to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.tracking_pixel_events;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.hotmart_events;
    exception when duplicate_object then null;
    end;
  end if;
end $$;
