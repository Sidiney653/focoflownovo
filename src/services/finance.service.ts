import type { SupabaseClient } from "@supabase/supabase-js";

export type FinanceEntryType = "entrada" | "saida";
export type DebtStatus = "pendente" | "paga";

export interface FinanceEntry {
  id: string;
  workspace_id: string;
  type: FinanceEntryType;
  amount: number;
  entryDate: string; // YYYY-MM-DD
  category: string;
  description: string;
  clientId: string | null;
  clientName: string | null;
  debtId: string | null;
  createdAt: string;
}

export interface Client {
  id: string;
  workspace_id: string;
  name: string;
  contractValue: number; // valor mensal do contrato
  months: number; // duração do contrato em meses
  recurrence: string;
  startDate: string | null;
  createdAt: string;
}

/** Total do contrato: valor mensal × quantidade de meses. Calculado aqui, nunca digitado. */
export function contractTotal(client: Pick<Client, "contractValue" | "months">): number {
  return Math.round((client.contractValue * client.months + Number.EPSILON) * 100) / 100;
}

export interface Debt {
  id: string;
  workspace_id: string;
  name: string;
  amount: number;
  dueDate: string; // YYYY-MM-DD
  status: DebtStatus;
  recurrence: string;
  category: string;
  createdAt: string;
}

// Lançamentos vivem na tabela financial_transactions (migration 0003):
// type é income/expense — o app mostra income como "entrada" e expense
// como "saída"; transaction_date é a data; client_id e debt_id foram
// acrescentados na migration 0011.
const ENTRY_SELECT =
  "id, workspace_id, type, amount, transaction_date, category, description, client_id, debt_id, created_at, clients(name)";
const CLIENT_SELECT = "id, workspace_id, name, contract_value, months, recurrence, start_date, created_at";
// Dívidas vivem na tabela debts (migration 0003): description é o nome,
// total_amount é o valor; status open/overdue = pendente, paid = paga.
// recurrence e category foram acrescentados na migration 0011.
const DEBT_SELECT = "id, workspace_id, description, total_amount, due_date, status, recurrence, category, created_at";

type EntryRow = {
  id: string;
  workspace_id: string;
  type: "income" | "expense";
  amount: number | string;
  transaction_date: string;
  category: string;
  description: string;
  client_id: string | null;
  debt_id: string | null;
  created_at: string;
  clients: { name: string } | null;
};

type ClientRow = {
  id: string;
  workspace_id: string;
  name: string;
  contract_value: number | string;
  months: number;
  recurrence: string;
  start_date: string | null;
  created_at: string;
};

type DebtRow = {
  id: string;
  workspace_id: string;
  description: string;
  total_amount: number | string;
  due_date: string | null;
  status: "open" | "paid" | "overdue" | "renegotiated";
  recurrence: string;
  category: string;
  created_at: string;
};

export function mapEntryRow(row: EntryRow): FinanceEntry {
  return {
    id: row.id,
    workspace_id: row.workspace_id,
    type: row.type === "income" ? "entrada" : "saida",
    amount: Number(row.amount),
    entryDate: row.transaction_date,
    category: row.category,
    description: row.description ?? "",
    clientId: row.client_id,
    clientName: row.clients?.name ?? null,
    debtId: row.debt_id,
    createdAt: row.created_at,
  };
}

export function mapClientRow(row: ClientRow): Client {
  return {
    id: row.id,
    workspace_id: row.workspace_id,
    name: row.name,
    contractValue: Number(row.contract_value),
    months: row.months,
    recurrence: row.recurrence,
    startDate: row.start_date,
    createdAt: row.created_at,
  };
}

export function mapDebtRow(row: DebtRow): Debt {
  return {
    id: row.id,
    workspace_id: row.workspace_id,
    name: row.description,
    amount: Number(row.total_amount),
    dueDate: row.due_date ?? "",
    status: row.status === "paid" ? "paga" : "pendente",
    recurrence: row.recurrence ?? "única",
    category: row.category ?? "Dívidas",
    createdAt: row.created_at,
  };
}

/** Lançamentos do workspace, mais recentes primeiro (RLS aplica as regras de membro). */
export async function listFinanceEntries(supabase: SupabaseClient, workspaceId: string): Promise<FinanceEntry[]> {
  const { data, error } = await supabase
    .from("financial_transactions")
    .select(ENTRY_SELECT)
    .eq("workspace_id", workspaceId)
    .order("transaction_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return ((data ?? []) as unknown as EntryRow[]).map(mapEntryRow);
}

export async function listClients(supabase: SupabaseClient, workspaceId: string): Promise<Client[]> {
  const { data, error } = await supabase
    .from("clients")
    .select(CLIENT_SELECT)
    .eq("workspace_id", workspaceId)
    .order("name");
  if (error) throw error;
  return ((data ?? []) as unknown as ClientRow[]).map(mapClientRow);
}

export async function listDebts(supabase: SupabaseClient, workspaceId: string): Promise<Debt[]> {
  const { data, error } = await supabase
    .from("debts")
    .select(DEBT_SELECT)
    .eq("workspace_id", workspaceId)
    .order("due_date");
  if (error) throw error;
  return ((data ?? []) as unknown as DebtRow[]).map(mapDebtRow);
}

export async function getFinanceEntry(supabase: SupabaseClient, entryId: string): Promise<FinanceEntry | null> {
  const { data, error } = await supabase.from("financial_transactions").select(ENTRY_SELECT).eq("id", entryId).maybeSingle();
  if (error) throw error;
  return data ? mapEntryRow(data as unknown as EntryRow) : null;
}

export async function getClient(supabase: SupabaseClient, clientId: string): Promise<Client | null> {
  const { data, error } = await supabase.from("clients").select(CLIENT_SELECT).eq("id", clientId).maybeSingle();
  if (error) throw error;
  return data ? mapClientRow(data as unknown as ClientRow) : null;
}

export async function getDebt(supabase: SupabaseClient, debtId: string): Promise<Debt | null> {
  const { data, error } = await supabase.from("debts").select(DEBT_SELECT).eq("id", debtId).maybeSingle();
  if (error) throw error;
  return data ? mapDebtRow(data as unknown as DebtRow) : null;
}

export interface FinanceSummary {
  totalEntradas: number;
  totalSaidas: number;
  saldo: number;
  totalDebtsPendente: number;
  totalDebtsPaga: number;
}

/** Totais calculados a partir dos lançamentos e dívidas reais do workspace. */
export function summarizeFinance(entries: FinanceEntry[], debts: Debt[]): FinanceSummary {
  const totalEntradas = entries.filter((e) => e.type === "entrada").reduce((s, e) => s + e.amount, 0);
  const totalSaidas = entries.filter((e) => e.type === "saida").reduce((s, e) => s + e.amount, 0);
  return {
    totalEntradas,
    totalSaidas,
    saldo: totalEntradas - totalSaidas,
    totalDebtsPendente: debts.filter((d) => d.status === "pendente").reduce((s, d) => s + d.amount, 0),
    totalDebtsPaga: debts.filter((d) => d.status === "paga").reduce((s, d) => s + d.amount, 0),
  };
}
