"use server";

import { revalidatePath } from "next/cache";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getHabit } from "@/services/habits.service";
import type { ActionResult } from "@/types/actions";
import { toUserMessage } from "@/utils/errors";
import { habitFormSchema, habitIdSchema, habitToggleSchema, type HabitFormValues } from "./schemas";

function revalidateHabitos() {
  revalidatePath("/habitos");
  revalidatePath("/dashboard");
}

function invalid(message = "Dados inválidos."): ActionResult<never> {
  return { ok: false, error: message };
}

export async function createHabitAction(input: HabitFormValues): Promise<ActionResult> {
  const parsed = habitFormSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Verifique os campos.", fieldErrors: parsed.error.flatten().fieldErrors };

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const { error } = await supabase.from("habits").insert({
    workspace_id: ctx.workspace.id,
    user_id: ctx.userId,
    name: parsed.data.name,
    description: parsed.data.description || null,
  });
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateHabitos();
  return { ok: true, data: undefined };
}

export async function updateHabitAction(input: HabitFormValues & { habitId: string }): Promise<ActionResult> {
  const parsed = habitFormSchema.safeParse(input);
  const idParsed = habitIdSchema.safeParse({ habitId: input.habitId });
  if (!parsed.success || !idParsed.success) return invalid();
  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getHabit(supabase, idParsed.data.habitId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Hábito não encontrado.");
  const { error } = await supabase.from("habits").update({
    name: parsed.data.name,
    description: parsed.data.description || null,
  }).eq("id", idParsed.data.habitId);
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateHabitos();
  return { ok: true, data: undefined };
}

export async function deleteHabitAction(habitId: string): Promise<ActionResult> {
  const parsed = habitIdSchema.safeParse({ habitId });
  if (!parsed.success) return invalid();

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getHabit(supabase, parsed.data.habitId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Hábito não encontrado.");

  const { error } = await supabase.from("habits").delete().eq("id", parsed.data.habitId);
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateHabitos();
  return { ok: true, data: undefined };
}

/** Marca/desmarca o hábito como feito num dia (um log por hábito por dia). */
export async function toggleHabitDoneAction(input: { habitId: string; date: string; done: boolean }): Promise<ActionResult> {
  const parsed = habitToggleSchema.safeParse(input);
  if (!parsed.success) return invalid();

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getHabit(supabase, parsed.data.habitId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Hábito não encontrado.");

  if (parsed.data.done) {
    const { error } = await supabase.from("habit_logs").upsert(
      { habit_id: parsed.data.habitId, user_id: ctx.userId, log_date: parsed.data.date },
      { onConflict: "habit_id,log_date" },
    );
    if (error) return { ok: false, error: toUserMessage(error) };
  } else {
    const { error } = await supabase
      .from("habit_logs")
      .delete()
      .eq("habit_id", parsed.data.habitId)
      .eq("log_date", parsed.data.date);
    if (error) return { ok: false, error: toUserMessage(error) };
  }
  revalidateHabitos();
  return { ok: true, data: undefined };
}
