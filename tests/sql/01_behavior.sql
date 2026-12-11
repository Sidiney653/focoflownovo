-- Teste de comportamento: RLS, convites, triggers de histórico e notificações.
\set ON_ERROR_STOP 1
create or replace function pg_temp.act(_uid uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', coalesce(_uid::text, ''), false) $$;
create or replace function pg_temp.check(_ok boolean, _msg text) returns void language plpgsql as $$
begin if not _ok then raise exception 'FALHOU: %', _msg; end if; raise notice 'ok  %', _msg; end $$;
create or replace function pg_temp.expect_error(_sql text, _msg text) returns void language plpgsql as $$
begin execute _sql; raise exception 'FALHOU (devia dar erro): %', _msg;
exception when others then if sqlerrm like 'FALHOU%' then raise; end if; raise notice 'ok  % → "%"', _msg, sqlerrm; end $$;

-- Usuários
insert into auth.users (id, email, raw_user_meta_data) values
 ('a0000000-0000-0000-0000-000000000001', 'alice@ff.dev', '{"full_name":"Alice Admin"}'),
 ('d0000000-0000-0000-0000-000000000004', 'dave@outro.dev', '{"full_name":"Dave Externo"}'),
 ('c0000000-0000-0000-0000-000000000003', 'carol@ff.dev', '{"full_name":"Carol Gestora"}');
select pg_temp.check((select count(*) from workspaces) = 3, 'cada novo usuário recebe workspace pessoal');

create temp table ctx as select id as ws from workspaces where created_by = 'a0000000-0000-0000-0000-000000000001';
grant select on ctx to authenticated;

set role authenticated;
select pg_temp.act('a0000000-0000-0000-0000-000000000001');
select pg_temp.check(public.invite_member((select ws from ctx), 'BOB@ff.dev', 'Bob Membro', 'member', 'Designer') = 'invited', 'convite p/ e-mail sem conta');
select pg_temp.check(public.invite_member((select ws from ctx), 'carol@ff.dev', 'Carol', 'manager', 'Coordenadora') = 'added', 'usuário existente entra direto');
select pg_temp.check(public.invite_member((select ws from ctx), 'carol@ff.dev', 'Carol', 'manager') = 'already_member', 'membro repetido detectado');
reset role;

insert into auth.users (id, email, raw_user_meta_data) values ('b0000000-0000-0000-0000-000000000002', 'bob@ff.dev', '{"full_name":"Bob Membro"}');
select pg_temp.check((select role from workspace_members where user_id = 'b0000000-0000-0000-0000-000000000002') = 'member', 'convite aceito no cadastro');
select pg_temp.check((select count(*) from workspaces where created_by = 'b0000000-0000-0000-0000-000000000002') = 0, 'convidado não ganha workspace pessoal');

set role authenticated;
-- Membro não convida
select pg_temp.act('b0000000-0000-0000-0000-000000000002');
select pg_temp.expect_error($$select public.invite_member((select ws from ctx), 'x@ff.dev', 'X', 'member')$$, 'membro não pode convidar');

-- Admin cria tarefa para Bob com Carol colaboradora
select pg_temp.act('a0000000-0000-0000-0000-000000000001');
insert into tasks (id, workspace_id, title, assignee_id, priority, due_date, tags)
values ('11111111-1111-1111-1111-111111111111', (select ws from ctx), 'Criar apresentação', 'b0000000-0000-0000-0000-000000000002', 'high', current_date - 1, array[' Design ', 'design', 'cliente']);
insert into task_collaborators (task_id, user_id) values ('11111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000003');
insert into tasks (id, workspace_id, title) values ('22222222-2222-2222-2222-222222222222', (select ws from ctx), 'Tarefa privada da Alice');
select pg_temp.check((select tags from tasks where id = '11111111-1111-1111-1111-111111111111') = array['cliente','design'], 'tags normalizadas e sem duplicatas');
select pg_temp.expect_error($$insert into tasks (workspace_id, title, assignee_id) values ((select ws from ctx), 'X', 'd0000000-0000-0000-0000-000000000004')$$, 'responsável de fora da equipe é rejeitado');

-- Visibilidade do membro
select pg_temp.act('b0000000-0000-0000-0000-000000000002');
select pg_temp.check((select count(*) from tasks) = 1, 'membro vê só tarefas dele');
select pg_temp.expect_error($$insert into tasks (workspace_id, title, assignee_id) values ((select ws from ctx), 'X', 'a0000000-0000-0000-0000-000000000001')$$, 'membro não atribui a outra pessoa');
insert into tasks (workspace_id, title, assignee_id) values ((select ws from ctx), 'Minha tarefa', 'b0000000-0000-0000-0000-000000000002');
select pg_temp.check((select count(*) from notifications) = 1, 'Bob notificado da atribuição (e não da própria tarefa)');
update tasks set status = 'in_progress' where id = '11111111-1111-1111-1111-111111111111';
update tasks set status = 'done' where id = '11111111-1111-1111-1111-111111111111';
select pg_temp.check((select completed_at is not null from tasks where id = '11111111-1111-1111-1111-111111111111'), 'completed_at preenchido');

-- Colaboradora vê e comenta
select pg_temp.act('c0000000-0000-0000-0000-000000000003');
select pg_temp.check((select count(*) from tasks where id = '22222222-2222-2222-2222-222222222222') = 1, 'gestora vê todas do workspace');
insert into task_comments (task_id, body) values ('11111111-1111-1111-1111-111111111111', 'Ficou ótimo!');
select pg_temp.check((select count(*) from notifications where type = 'task_collaborator_added') = 1, 'Carol notificada como colaboradora');
select pg_temp.check((select count(*) from notifications where type = 'task_completed') = 1, 'Carol notificada da conclusão');

-- Admin troca responsável
select pg_temp.act('a0000000-0000-0000-0000-000000000001');
update tasks set assignee_id = 'c0000000-0000-0000-0000-000000000003' where id = '11111111-1111-1111-1111-111111111111';
select pg_temp.check((select count(*) from notifications where type in ('task_completed','task_comment')) = 2, 'Alice notificada de conclusão e comentário');

select pg_temp.act('b0000000-0000-0000-0000-000000000002');
select pg_temp.check((select count(*) from notifications where type = 'task_assignee_changed') = 1, 'ex-responsável notificado da troca');
select pg_temp.check((select count(*) from tasks where id = '11111111-1111-1111-1111-111111111111') = 0, 'ex-responsável perde acesso');

-- Externo isolado
select pg_temp.act('d0000000-0000-0000-0000-000000000004');
select pg_temp.check((select count(*) from tasks) = 0, 'externo não vê tarefas');
select pg_temp.check((select count(*) from workspace_members) = 1, 'externo só vê a própria equipe');
select pg_temp.check((select count(*) from profiles) = 1, 'externo só vê o próprio perfil');
select pg_temp.check((select count(*) from task_history) = 0, 'externo não vê histórico');

-- Prazos
select pg_temp.act('c0000000-0000-0000-0000-000000000003');
select pg_temp.check(public.sync_deadline_notifications() = 0, 'tarefa concluída não gera atraso');
select pg_temp.act('a0000000-0000-0000-0000-000000000001');
update tasks set status = 'pending' where id = '11111111-1111-1111-1111-111111111111';
select pg_temp.act('c0000000-0000-0000-0000-000000000003');
select pg_temp.check(public.sync_deadline_notifications() = 1, 'tarefa atrasada gera alerta');
select pg_temp.check(public.sync_deadline_notifications() = 0, 'alerta não duplica');
select pg_temp.expect_error($$select public.sync_all_deadline_notifications()$$, 'job global bloqueado para usuários');

-- Último admin e permissões de equipe
select pg_temp.act('a0000000-0000-0000-0000-000000000001');
select pg_temp.expect_error($$update workspace_members set role = 'member' where user_id = 'a0000000-0000-0000-0000-000000000001' and workspace_id = (select ws from ctx)$$, 'último admin protegido');
select pg_temp.act('c0000000-0000-0000-0000-000000000003');
update workspace_members set role = 'admin' where user_id = 'c0000000-0000-0000-0000-000000000003';
select pg_temp.check((select role from workspace_members where user_id = 'c0000000-0000-0000-0000-000000000003' and workspace_id = (select ws from ctx)) = 'manager', 'gestor não se promove a admin');

-- Storage
select pg_temp.act('b0000000-0000-0000-0000-000000000002');
select pg_temp.expect_error($$insert into storage.objects (bucket_id, name) values ('task-attachments', (select ws from ctx)::text || '/22222222-2222-2222-2222-222222222222/a.pdf')$$, 'upload sem acesso à tarefa bloqueado');
select pg_temp.act('a0000000-0000-0000-0000-000000000001');
insert into storage.objects (bucket_id, name) values ('task-attachments', (select ws from ctx)::text || '/22222222-2222-2222-2222-222222222222/a.pdf');
insert into task_attachments (task_id, file_name, file_path, size_bytes) values ('22222222-2222-2222-2222-222222222222', 'a.pdf', 'x/a.pdf', 10);

-- Histórico e exclusão em cascata
reset role;
select pg_temp.check((select count(*) from task_history where task_id = '11111111-1111-1111-1111-111111111111') >= 7, 'histórico registrado');
\echo '--- histórico da tarefa 1'
select h.action, p.full_name as ator, h.old_value, h.new_value from task_history h left join profiles p on p.id = h.actor_id where task_id = '11111111-1111-1111-1111-111111111111' order by h.created_at, h.id;
set role authenticated;
select pg_temp.act('a0000000-0000-0000-0000-000000000001');
delete from tasks where id = '11111111-1111-1111-1111-111111111111';
reset role;
select pg_temp.check((select count(*) from task_collaborators) = 0, 'exclusão em cascata sem erro de trigger');
\echo 'TODOS OS TESTES PASSARAM'
