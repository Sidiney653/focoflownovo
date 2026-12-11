import type { SupabaseClient } from "@supabase/supabase-js";

// Metas: tabela public.goals (migration 0003) — target_value é a meta,
// current_value é o progresso atual, due_date o prazo, status o enum
// goal_status (not_started/in_progress/completed/cancelled).

export type GoalStatus = "not_started" | "in_progress" | "completed" | "cancelled";
export type GoalCategory = "personal" | "professional" | "financial";

export interface Goal {
  id: string;
  workspace_id: string;
  title: string;
  description: string | null;
  targetValue: number | null;
  currentValue: number;
  unit: string | null;
  dueDate: string | null; // YYYY-MM-DD
  category: GoalCategory;
  status: GoalStatus;
  createdAt: string;
}

const GOAL_SELECT = "id, workspace_id, title, description, target_value, current_value, unit, due_date, category, status, created_at";

type GoalRow = {
  id: string;
  workspace_id: string;
  title: string;
  description: string | null;
  target_value: number | string | null;
  current_value: number | string;
  unit: string | null;
  due_date: string | null;
  category: GoalCategory;
  status: GoalStatus;
  created_at: string;
};

export function mapGoalRow(row: GoalRow): Goal {
  return {
    id: row.id,
    workspace_id: row.workspace_id,
    title: row.title,
    description: row.description,
    targetValue: row.target_value === null ? null : Number(row.target_value),
    currentValue: Number(row.current_value),
    unit: row.unit,
    dueDate: row.due_date,
    category: row.category,
    status: row.status,
    createdAt: row.created_at,
  };
}

/** Progresso em % (0–100) quando há meta; sem meta, null. */
export function goalProgress(goal: Pick<Goal, "targetValue" | "currentValue">): number | null {
  if (goal.targetValue === null || goal.targetValue <= 0) return null;
  return Math.min(100, Math.round((goal.currentValue / goal.targetValue) * 100));
}

export async function listGoals(supabase: SupabaseClient, workspaceId: string): Promise<Goal[]> {
  const { data, error } = await supabase
    .from("goals")
    .select(GOAL_SELECT)
    .eq("workspace_id", workspaceId)
    .order("due_date", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return ((data ?? []) as unknown as GoalRow[]).map(mapGoalRow);
}

export async function getGoal(supabase: SupabaseClient, goalId: string): Promise<Goal | null> {
  const { data, error } = await supabase.from("goals").select(GOAL_SELECT).eq("id", goalId).maybeSingle();
  if (error) throw error;
  return data ? mapGoalRow(data as unknown as GoalRow) : null;
}
