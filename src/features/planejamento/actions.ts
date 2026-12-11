"use server";

import { revalidatePath } from "next/cache";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getPlan } from "@/services/plans.service";
import type { ActionResult } from "@/types/actions";
import { toUserMessage } from "@/utils/errors";
import { planFormSchema, planIdSchema, type PlanFormValues } from "./schemas";

function revalidatePlanejamento() {
  revalidatePath("/planejamento");
}

function invalid(message = "Dados inválidos."): ActionResult<never> {
  return { ok: false, error: message };
}

export async function createPlanAction(input: PlanFormValues): Promise<ActionResult> {
  const parsed = planFormSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Verifique os campos.", fieldErrors: parsed.error.flatten().fieldErrors };

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const { error } = await supabase.from("plans").insert({
    workspace_id: ctx.workspace.id,
    user_id: ctx.userId,
    title: parsed.data.title,
    description: parsed.data.description || null,
    start_date: parsed.data.startDate,
    end_date: parsed.data.endDate,
    status: parsed.data.status,
  });
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidatePlanejamento();
  return { ok: true, data: undefined };
}

export async function updatePlanAction(input: PlanFormValues & { planId: string }): Promise<ActionResult> {
  const parsed = planFormSchema.safeParse(input);
  const idParsed = planIdSchema.safeParse({ planId: input.planId });
  if (!parsed.success || !idParsed.success) return invalid();

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getPlan(supabase, idParsed.data.planId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Planejamento não encontrado.");

  const { error } = await supabase
    .from("plans")
    .update({
      title: parsed.data.title,
      description: parsed.data.description || null,
      start_date: parsed.data.startDate,
      end_date: parsed.data.endDate,
      status: parsed.data.status,
    })
    .eq("id", idParsed.data.planId);
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidatePlanejamento();
  return { ok: true, data: undefined };
}

export async function deletePlanAction(planId: string): Promise<ActionResult> {
  const parsed = planIdSchema.safeParse({ planId });
  if (!parsed.success) return invalid();

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getPlan(supabase, parsed.data.planId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Planejamento não encontrado.");

  const { error } = await supabase.from("plans").delete().eq("id", parsed.data.planId);
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidatePlanejamento();
  return { ok: true, data: undefined };
}
