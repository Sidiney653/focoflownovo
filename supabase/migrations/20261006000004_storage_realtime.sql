-- =====================================================================
-- FocoFlow · 0004 · Storage e Realtime
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit)
values
  ('task-attachments', 'task-attachments', false, 52428800), -- 50 MB
  ('avatars', 'avatars', true, 5242880)                      -- 5 MB
on conflict (id) do nothing;

-- Converte o 2º segmento do caminho em uuid com segurança
create or replace function public.storage_task_id(_name text)
returns uuid
language plpgsql immutable
as $$
begin
  return ((storage.foldername(_name))[2])::uuid;
exception when others then
  return null;
end;
$$;

-- Anexos: caminho {workspace_id}/{task_id}/{arquivo}
create policy "task-attachments: ler com acesso à tarefa" on storage.objects
  for select to authenticated
  using (bucket_id = 'task-attachments' and public.can_access_task(public.storage_task_id(name)));

create policy "task-attachments: enviar com acesso à tarefa" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'task-attachments' and public.can_access_task(public.storage_task_id(name)));

create policy "task-attachments: excluir com acesso à tarefa" on storage.objects
  for delete to authenticated
  using (bucket_id = 'task-attachments' and public.can_access_task(public.storage_task_id(name)));

-- Avatares: caminho {user_id}/{arquivo}; leitura pública
create policy "avatars: leitura pública" on storage.objects
  for select using (bucket_id = 'avatars');

create policy "avatars: dono envia" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "avatars: dono atualiza" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "avatars: dono exclui" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- Realtime para o sino de notificações
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
