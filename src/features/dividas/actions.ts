"use server";

import { revalidatePath } from "next/cache";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getDebt } from "@/services/finance.service";
import type { ActionResult } from "@/types/actions";
import { toUserMessage } from "@/utils/errors";
import { debtFormSchema, debtIdSchema, type DebtFormValues } from "./schemas";

function revalidateDebts() {
  revalidatePath("/dividas");
  revalidatePath("/financas");
  revalidatePath("/relatorios");
  revalidatePath("/dashboard");
}

function invalid(message = "Dados inválidos."): ActionResult<never> {
  return { ok: false, error: message };
}

/**
 * Ligação Dívidas → Finanças: criar a dívida cria também um lançamento
 * de SAÍDA em financial_transactions com debt_id = id da dívida, categoria
 * "Dívidas" (ou a categoria informada), descrição = nome da dívida e
 * data = vencimento. É esse lançamento que faz a dívida aparecer nos
 * totais de Finanças e nos gráficos de Relatórios.
 */
export async function createDebtAction(input: DebtFormValues): Promise<ActionResult> {
  const parsed = debtFormSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Verifique os campos.", fieldErrors: parsed.error.flatten().fieldErrors };

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("debts")
    .insert({
      workspace_id: ctx.workspace.id,
      user_id: ctx.userId,
      description: parsed.data.name,
      total_amount: parsed.data.amount,
      due_date: parsed.data.dueDate,
      status: "open",
      recurrence: parsed.data.recurrence || "única",
      category: parsed.data.category || "Dívidas",
    })
    .select("id")
    .single();
  if (error) return { ok: false, error: toUserMessage(error) };

  const { error: entryError } = await supabase.from("financial_transactions").insert({
    workspace_id: ctx.workspace.id,
    user_id: ctx.userId,
    type: "expense",
    amount: parsed.data.amount,
    transaction_date: parsed.data.dueDate,
    category: parsed.data.category || "Dívidas",
    description: parsed.data.name,
    client_id: null,
    debt_id: data.id,
  });
  if (entryError) {
    revalidateDebts();
    return { ok: false, error: `Dívida salva, mas o lançamento em Finanças não foi criado: ${toUserMessage(entryError)}` };
  }
  revalidateDebts();
  return { ok: true, data: undefined };
}

export async function updateDebtAction(input: DebtFormValues & { debtId: string }): Promise<ActionResult> {
  const parsed = debtFormSchema.safeParse(input);
  const idParsed = debtIdSchema.safeParse({ debtId: input.debtId });
  if (!parsed.success || !idParsed.success) return invalid();

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getDebt(supabase, idParsed.data.debtId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Dívida não encontrada.");

  const { error } = await supabase
    .from("debts")
    .update({
      description: parsed.data.name,
      total_amount: parsed.data.amount,
      due_date: parsed.data.dueDate,
      recurrence: parsed.data.recurrence || "única",
      category: parsed.data.category || "Dívidas",
    })
    .eq("id", idParsed.data.debtId);
  if (error) return { ok: false, error: toUserMessage(error) };

  // Mantém o lançamento vinculado igual à dívida (valor, data, nome, categoria).
  const { error: entryError } = await supabase
    .from("financial_transactions")
    .update({
      amount: parsed.data.amount,
      transaction_date: parsed.data.dueDate,
      category: parsed.data.category || "Dívidas",
      description: parsed.data.name,
    })
    .eq("debt_id", idParsed.data.debtId);
  if (entryError) {
    revalidateDebts();
    return { ok: false, error: `Dívida atualizada, mas o lançamento em Finanças não foi atualizado: ${toUserMessage(entryError)}` };
  }
  revalidateDebts();
  return { ok: true, data: undefined };
}

export async function toggleDebtPaidAction(debtId: string): Promise<ActionResult> {
  const parsed = debtIdSchema.safeParse({ debtId });
  if (!parsed.success) return invalid();

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getDebt(supabase, parsed.data.debtId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Dívida não encontrada.");

  const { error } = await supabase
    .from("debts")
    .update({ status: current.status === "paga" ? "open" : "paid" })
    .eq("id", parsed.data.debtId);
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateDebts();
  return { ok: true, data: undefined };
}

export async function deleteDebtAction(debtId: string): Promise<ActionResult> {
  const parsed = debtIdSchema.safeParse({ debtId });
  if (!parsed.success) return invalid();

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getDebt(supabase, parsed.data.debtId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Dívida não encontrada.");

  // O lançamento vinculado em Finanças é excluído em cascata (debt_id on delete cascade).
  const { error } = await supabase.from("debts").delete().eq("id", parsed.data.debtId);
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateDebts();
  return { ok: true, data: undefined };
}
