-- 0028: cadastra pixels reais do Sidiney no Traqueamento (idempotente).
-- FATIAS 1719147119065154 (nunca em domínio cápsula) e CAPSULA 962658423276065.
-- IDs de configuração fixos para o script instalado nas páginas apontar aqui.
do $$
declare ws uuid; dono uuid;
begin
  select id into ws from public.workspaces order by created_at asc limit 1;
  select user_id into dono from public.workspace_members
    where workspace_id = ws and status = 'active' order by created_at asc limit 1;
  if ws is null then raise exception 'workspace não encontrado'; end if;

  insert into public.tracking_pixels (id, workspace_id, created_by, name, active, subpixels, rules)
  values
    ('a3dbea97-6e74-4020-8216-594b773de7e3', ws, dono, 'PIXEL FATIAS DE BOLO', true,
     '[{"pixel_id":"1719147119065154","apelido":"Fatias"}]'::jsonb,
     '{"viewContent":true,"addToCart":false,"initiateCheckout":true,"lead":"none","purchase":"approved","purchasePayments":[],"mainProductsOnly":false,"valueMode":"total","products":[],"ipMode":"click"}'::jsonb),
    ('ce7d86aa-8986-41cd-810b-f4f4b64a3188', ws, dono, 'PIXEL CAPSULA', true,
     '[{"pixel_id":"962658423276065","apelido":"Cápsulas"}]'::jsonb,
     '{"viewContent":true,"addToCart":false,"initiateCheckout":true,"lead":"none","purchase":"approved","purchasePayments":[],"mainProductsOnly":false,"valueMode":"total","products":[],"ipMode":"click"}'::jsonb)
  on conflict (id) do update set
    workspace_id = excluded.workspace_id, name = excluded.name, active = true,
    subpixels = excluded.subpixels, rules = excluded.rules, updated_at = now();

  -- Contas Meta reais no dashboard
  insert into public.tracking_ad_accounts (workspace_id, account_id, name, active)
  select ws, v.account_id, v.name, true from (values
    ('1666047994959738','BOLO FATIAS'), ('1933373371372136','KIDS ATIVIDADES')
  ) as v(account_id, name)
  where not exists (select 1 from public.tracking_ad_accounts a
    where a.workspace_id = ws and a.account_id = v.account_id);
end $$;

-- Eventos do pixel: membro lê no dashboard; escrita é via service role (endpoint).
alter table public.tracking_pixel_events enable row level security;
drop policy if exists "tracking_pixel_events: membros veem" on public.tracking_pixel_events;
create policy "tracking_pixel_events: membros veem" on public.tracking_pixel_events
  for select to authenticated using (public.is_workspace_member(workspace_id));
grant select on public.tracking_pixel_events to authenticated;
grant select, insert, update, delete on public.tracking_pixels to authenticated;
