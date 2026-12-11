"use server";

import { revalidatePath } from "next/cache";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getGoal } from "@/services/goals.service";
import type { ActionResult } from "@/types/actions";
import { toUserMessage } from "@/utils/errors";
import { goalFormSchema, goalIdSchema, goalProgressSchema, type GoalFormValues } from "./schemas";

function revalidateMetas() {
  revalidatePath("/metas");
  revalidatePath("/dashboard");
}

function invalid(message = "Dados inválidos."): ActionResult<never> {
  return { ok: false, error: message };
}

export async function createGoalAction(input: GoalFormValues): Promise<ActionResult> {
  const parsed = goalFormSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Verifique os campos.", fieldErrors: parsed.error.flatten().fieldErrors };

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const { error } = await supabase.from("goals").insert({
    workspace_id: ctx.workspace.id,
    user_id: ctx.userId,
    title: parsed.data.title,
    description: parsed.data.description || null,
    target_value: parsed.data.targetValue ?? null,
    current_value: 0,
    unit: parsed.data.unit || null,
    due_date: parsed.data.dueDate ?? null,
    category: parsed.data.category,
    status: parsed.data.status,
  });
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateMetas();
  return { ok: true, data: undefined };
}

export async function updateGoalAction(input: GoalFormValues & { goalId: string }): Promise<ActionResult> {
  const parsed = goalFormSchema.safeParse(input);
  const idParsed = goalIdSchema.safeParse({ goalId: input.goalId });
  if (!parsed.success || !idParsed.success) return invalid();

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getGoal(supabase, idParsed.data.goalId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Meta não encontrada.");

  const { error } = await supabase
    .from("goals")
    .update({
      title: parsed.data.title,
      description: parsed.data.description || null,
      target_value: parsed.data.targetValue ?? null,
      unit: parsed.data.unit || null,
      due_date: parsed.data.dueDate ?? null,
      category: parsed.data.category,
      status: parsed.data.status,
    })
    .eq("id", idParsed.data.goalId);
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateMetas();
  return { ok: true, data: undefined };
}

export async function updateGoalProgressAction(input: { goalId: string; currentValue: number }): Promise<ActionResult> {
  const parsed = goalProgressSchema.safeParse(input);
  if (!parsed.success) return invalid();

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getGoal(supabase, parsed.data.goalId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Meta não encontrada.");

  const done = current.targetValue !== null && parsed.data.currentValue >= current.targetValue;
  const { error } = await supabase
    .from("goals")
    .update({
      current_value: parsed.data.currentValue,
      status: done ? "completed" : current.status === "completed" ? "in_progress" : current.status,
    })
    .eq("id", parsed.data.goalId);
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateMetas();
  return { ok: true, data: undefined };
}

export async function deleteGoalAction(goalId: string): Promise<ActionResult> {
  const parsed = goalIdSchema.safeParse({ goalId });
  if (!parsed.success) return invalid();

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getGoal(supabase, parsed.data.goalId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Meta não encontrada.");

  const { error } = await supabase.from("goals").delete().eq("id", parsed.data.goalId);
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateMetas();
  return { ok: true, data: undefined };
}
