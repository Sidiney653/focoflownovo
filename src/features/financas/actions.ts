"use server";

import { revalidatePath } from "next/cache";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getClient, getFinanceEntry } from "@/services/finance.service";
import type { ActionResult } from "@/types/actions";
import { toUserMessage } from "@/utils/errors";
import {
  clientFormSchema, clientIdSchema, financeEntryFormSchema, financeEntryIdSchema,
  type ClientFormValues, type FinanceEntryFormValues,
} from "./schemas";

function revalidateFinance() {
  revalidatePath("/financas");
  revalidatePath("/relatorios");
  revalidatePath("/dashboard");
  revalidatePath("/central-do-gestor");
}

function invalid(message = "Dados inválidos."): ActionResult<never> {
  return { ok: false, error: message };
}

// ---------------------------------------------------------------------------
// Lançamentos (entradas e saídas)
// ---------------------------------------------------------------------------

export async function createFinanceEntryAction(input: FinanceEntryFormValues): Promise<ActionResult> {
  const parsed = financeEntryFormSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Verifique os campos.", fieldErrors: parsed.error.flatten().fieldErrors };

  const ctx = await getSessionContext();
  const supabase = await createClient();
  if (parsed.data.clientId) {
    const client = await getClient(supabase, parsed.data.clientId);
    if (!client || client.workspace_id !== ctx.workspace.id) return invalid("Cliente não encontrado.");
  }
  const { error } = await supabase.from("financial_transactions").insert({
    workspace_id: ctx.workspace.id,
    user_id: ctx.userId,
    type: parsed.data.type === "entrada" ? "income" : "expense",
    amount: parsed.data.amount,
    transaction_date: parsed.data.entryDate,
    category: parsed.data.category,
    description: parsed.data.description ?? "",
    client_id: parsed.data.clientId ?? null,
    debt_id: null,
  });
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateFinance();
  return { ok: true, data: undefined };
}

export async function updateFinanceEntryAction(input: FinanceEntryFormValues & { entryId: string }): Promise<ActionResult> {
  const parsed = financeEntryFormSchema.safeParse(input);
  const idParsed = financeEntryIdSchema.safeParse({ entryId: input.entryId });
  if (!parsed.success || !idParsed.success) return invalid();

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getFinanceEntry(supabase, idParsed.data.entryId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Lançamento não encontrado.");
  if (current.debtId) return invalid("Este lançamento veio de uma dívida. Edite a dívida na aba Dívidas.");
  if (parsed.data.clientId) {
    const client = await getClient(supabase, parsed.data.clientId);
    if (!client || client.workspace_id !== ctx.workspace.id) return invalid("Cliente não encontrado.");
  }
  const { error } = await supabase
    .from("financial_transactions")
    .update({
      type: parsed.data.type === "entrada" ? "income" : "expense",
      amount: parsed.data.amount,
      transaction_date: parsed.data.entryDate,
      category: parsed.data.category,
      description: parsed.data.description ?? "",
      client_id: parsed.data.clientId ?? null,
    })
    .eq("id", idParsed.data.entryId);
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateFinance();
  return { ok: true, data: undefined };
}

export async function deleteFinanceEntryAction(entryId: string): Promise<ActionResult> {
  const parsed = financeEntryIdSchema.safeParse({ entryId });
  if (!parsed.success) return invalid();

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getFinanceEntry(supabase, parsed.data.entryId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Lançamento não encontrado.");
  // Lançamentos gerados por dívida só somem junto com a dívida (aba Dívidas).
  if (current.debtId) return invalid("Este lançamento veio de uma dívida. Exclua ou edite a dívida na aba Dívidas.");

  const { error } = await supabase.from("financial_transactions").delete().eq("id", parsed.data.entryId);
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateFinance();
  return { ok: true, data: undefined };
}

// ---------------------------------------------------------------------------
// Clientes e contratos
// ---------------------------------------------------------------------------

export async function createClientAction(input: ClientFormValues): Promise<ActionResult> {
  const parsed = clientFormSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Verifique os campos.", fieldErrors: parsed.error.flatten().fieldErrors };

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const { error } = await supabase.from("clients").insert({
    workspace_id: ctx.workspace.id,
    created_by: ctx.userId,
    name: parsed.data.name,
    contract_value: parsed.data.contractValue,
    months: parsed.data.months,
    recurrence: parsed.data.recurrence || "mensal",
    start_date: parsed.data.startDate || null,
  });
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateFinance();
  return { ok: true, data: undefined };
}

export async function updateClientAction(input: ClientFormValues & { clientId: string }): Promise<ActionResult> {
  const parsed = clientFormSchema.safeParse(input);
  const idParsed = clientIdSchema.safeParse({ clientId: input.clientId });
  if (!parsed.success || !idParsed.success) return invalid();

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getClient(supabase, idParsed.data.clientId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Cliente não encontrado.");

  const { error } = await supabase
    .from("clients")
    .update({
      name: parsed.data.name,
      contract_value: parsed.data.contractValue,
      months: parsed.data.months,
      recurrence: parsed.data.recurrence || "mensal",
      start_date: parsed.data.startDate || null,
    })
    .eq("id", idParsed.data.clientId);
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateFinance();
  return { ok: true, data: undefined };
}

export async function deleteClientAction(clientId: string): Promise<ActionResult> {
  const parsed = clientIdSchema.safeParse({ clientId });
  if (!parsed.success) return invalid();

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getClient(supabase, parsed.data.clientId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Cliente não encontrado.");

  const { error } = await supabase.from("clients").delete().eq("id", parsed.data.clientId);
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateFinance();
  return { ok: true, data: undefined };
}
