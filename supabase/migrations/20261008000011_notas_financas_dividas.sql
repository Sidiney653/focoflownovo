-- =====================================================================
-- FocoFlow · 0011 · Notas, Finanças (clientes + entradas/saídas)
-- e Dívidas
-- ATENÇÃO: as tabelas public.notes, public.financial_transactions e
-- public.debts JÁ EXISTEM desde a migration 0003 (módulos
-- secundários), com RLS por workspace. Esta migration NÃO as recria:
-- ela só acrescenta as colunas que faltam e cria a tabela nova
-- public.clients. Recriá-las quebraria a migration (relação e tipo
-- já existem).
-- Tudo vinculado ao workspace e com RLS, como as demais tabelas: a
-- fonte da verdade é o Supabase, então os dados sincronizam entre
-- celular e notebook na mesma conta.
-- Ligação Dívidas → Finanças: ao criar uma dívida, a action cria
-- também um lançamento de SAÍDA em financial_transactions com
-- debt_id apontando para a dívida (categoria "Dívidas", data =
-- vencimento). Ao editar a dívida, o lançamento vinculado é
-- atualizado junto; ao excluir a dívida, o lançamento é excluído em
-- cascata. Assim os totais de Finanças e de Relatórios já incluem as
-- dívidas, sem digitação duplicada. Marcar a dívida como paga não
-- apaga o lançamento: a saída já aconteceu (ou está prevista) no
-- vencimento.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Clientes (tabela nova): contrato com valor mensal e duração em meses.
-- O total do contrato (valor × meses) é calculado na aplicação
-- (service) a partir destes dois campos — nunca digitado à mão.
-- ---------------------------------------------------------------------
create table public.clients (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references public.workspaces (id) on delete cascade,
  created_by      uuid references public.profiles (id) on delete set null,
  name            text not null check (char_length(trim(name)) between 1 and 120),
  contract_value  numeric(12, 2) not null check (contract_value >= 0),
  months          integer not null check (months >= 1 and months <= 120),
  recurrence      text not null default 'mensal' check (char_length(recurrence) <= 40),
  start_date      date,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create trigger clients_updated_at before update on public.clients
  for each row execute function public.set_updated_at();
create index clients_workspace_idx on public.clients (workspace_id, name);

alter table public.clients enable row level security;

create policy "clients: membros veem" on public.clients
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "clients: membros criam" on public.clients
  for insert to authenticated with check (public.is_workspace_member(workspace_id));
create policy "clients: membros editam" on public.clients
  for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));
create policy "clients: membros excluem" on public.clients
  for delete to authenticated using (public.is_workspace_member(workspace_id));

-- ---------------------------------------------------------------------
-- Dívidas (tabela da 0003): acrescenta recorrência e categoria.
-- Colunas existentes que o app usa: description (= nome da dívida),
-- total_amount (= valor), due_date, status (open/paid/overdue/
-- renegotiated; o app mostra open e overdue como "pendente" e paid
-- como "paga").
-- ---------------------------------------------------------------------
alter table public.debts
  add column if not exists recurrence text not null default 'única' check (char_length(recurrence) <= 40),
  add column if not exists category text not null default 'Dívidas' check (char_length(category) <= 60);

-- ---------------------------------------------------------------------
-- Lançamentos financeiros (tabela financial_transactions da 0003):
-- acrescenta os vínculos com cliente e com dívida.
-- Colunas existentes que o app usa: type (income/expense — o app
-- mostra income como "entrada" e expense como "saída"), amount,
-- transaction_date (= data), category, description.
-- Excluir a dívida apaga o lançamento vinculado (on delete cascade);
-- excluir o cliente só desvincula o lançamento.
-- ---------------------------------------------------------------------
alter table public.financial_transactions
  add column if not exists client_id uuid references public.clients (id) on delete set null,
  add column if not exists debt_id uuid references public.debts (id) on delete cascade;

create index if not exists financial_tx_debt_idx on public.financial_transactions (debt_id) where debt_id is not null;
create index if not exists financial_tx_client_idx on public.financial_transactions (client_id) where client_id is not null;
