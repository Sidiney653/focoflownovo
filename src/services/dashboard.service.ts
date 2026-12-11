import type { SupabaseClient } from "@supabase/supabase-js";
import { toDateKey } from "@/utils/date";

/** Contadores de metas e hábitos do usuário (tabelas já existem no banco). */
export async function getPersonalCounters(supabase: SupabaseClient, workspaceId: string, userId: string) {
  // Janela de 2 dias evita erro de fuso: o cliente escolhe o "hoje" local
  const now = new Date();
  const from = toDateKey(new Date(now.getTime() - 86400000));
  const to = toDateKey(new Date(now.getTime() + 86400000));

  const [goals, habits, logs] = await Promise.all([
    supabase.from("goals").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).eq("user_id", userId).eq("status", "in_progress"),
    supabase.from("habits").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).eq("user_id", userId).eq("is_archived", false),
    supabase.from("habit_logs").select("log_date, habit:habits!inner(workspace_id, is_archived)").eq("user_id", userId).eq("habit.workspace_id", workspaceId).eq("habit.is_archived", false).gte("log_date", from).lte("log_date", to),
  ]);

  return {
    goalsInProgress: goals.count ?? 0,
    activeHabits: habits.count ?? 0,
    habitLogDates: ((logs.data ?? []) as { log_date: string }[]).map((l) => l.log_date),
  };
}
