-- Testes do Radar (rodar após 01_behavior.sql)
\set ON_ERROR_STOP 1
create or replace function pg_temp.act(_uid uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', coalesce(_uid::text, ''), false) $$;
create or replace function pg_temp.check(_ok boolean, _msg text) returns void language plpgsql as $$
begin if not _ok then raise exception 'FALHOU: %', _msg; end if; raise notice 'ok  %', _msg; end $$;
create or replace function pg_temp.expect_error(_sql text, _msg text) returns void language plpgsql as $$
begin execute _sql; raise exception 'FALHOU (devia dar erro): %', _msg;
exception when others then if sqlerrm like 'FALHOU%' then raise; end if; raise notice 'ok  % → "%"', _msg, sqlerrm; end $$;

create temp table rctx as select id as ws from workspaces where created_by = 'a0000000-0000-0000-0000-000000000001';
grant select on rctx to authenticated;
select pg_temp.check((select count(*) from radar_sources where workspace_id = (select ws from rctx)) = 21, 'workspace existente recebeu as 21 fontes (Meta, Google, YouTube, WhatsApp, resposta direta)');
insert into auth.users (id, email, raw_user_meta_data) values ('e0000000-0000-0000-0000-000000000005', 'eva@novo.dev', '{"full_name":"Eva"}');
select pg_temp.check((select count(*) from radar_sources s join workspaces w on w.id = s.workspace_id where w.created_by = 'e0000000-0000-0000-0000-000000000005') = 21, 'workspace novo recebe as 21 fontes automaticamente');

-- servidor (service role / postgres) insere notícias
insert into radar_items (workspace_id, source_id, guid, title, link, published_at, topics)
select (select ws from rctx), id, 'g1', 'Meta lança novo Advantage+', 'https://ex.com/1', now(), array['ia'] from radar_sources where workspace_id = (select ws from rctx) limit 1;
insert into notifications (workspace_id, user_id, type, title) values ((select ws from rctx), 'a0000000-0000-0000-0000-000000000001', 'radar_digest', 'Radar: 1 novidade');
select pg_temp.check(true, 'tipo de notificação radar_digest disponível');
select pg_temp.check((select count(*) from radar_sources where workspace_id = (select ws from rctx) and name ilike '%YouTube%') >= 3, 'fontes de YouTube presentes');
select pg_temp.check((select count(*) from radar_sources where workspace_id = (select ws from rctx) and name ilike '%Google Ads%') >= 3, 'fontes de Google Ads presentes');

set role authenticated;
select pg_temp.act('b0000000-0000-0000-0000-000000000002');
select pg_temp.check((select count(*) from radar_items) = 1, 'membro lê as notícias do workspace');
select pg_temp.expect_error($$insert into radar_items (workspace_id, source_id, guid, title, link, published_at) select workspace_id, source_id, 'x', 'Fake', 'https://x', now() from radar_items limit 1$$, 'usuário não consegue inserir notícia falsa');
select pg_temp.expect_error($$insert into radar_sources (workspace_id, name, url) values ((select ws from rctx), 'Minha fonte', 'https://x.com/feed')$$, 'membro não cria fontes');
insert into radar_item_states (item_id, read_at) select id, now() from radar_items;
select pg_temp.check((select count(*) from radar_item_states) = 1, 'membro marca como lida');
select pg_temp.act('a0000000-0000-0000-0000-000000000001');
insert into radar_sources (workspace_id, name, url) values ((select ws from rctx), 'Minha fonte', 'https://x.com/feed');
select pg_temp.check((select count(*) from radar_item_states) = 0, 'estado de leitura é individual');
select pg_temp.expect_error($$insert into radar_sources (workspace_id, name, url) values ((select ws from rctx), 'Ruim', 'ftp://x')$$, 'URL inválida rejeitada');
select pg_temp.act('d0000000-0000-0000-0000-000000000004');
select pg_temp.check((select count(*) from radar_items) = 0, 'outro workspace não vê as notícias');
reset role;
\echo 'RADAR: TODOS OS TESTES PASSARAM'
