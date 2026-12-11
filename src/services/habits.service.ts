import type { SupabaseClient } from "@supabase/supabase-js";

// Hábitos: tabelas public.habits e public.habit_logs (migration 0003).
// Um log por hábito por dia (unique habit_id + log_date): marcar o
// hábito como feito no dia cria o log; desmarcar apaga o log.

export interface Habit {
  id: string;
  workspace_id: string;
  name: string;
  description: string | null;
  color: string;
  targetDaysPerWeek: number;
  isArchived: boolean;
  createdAt: string;
}

export interface HabitLog {
  habitId: string;
  logDate: string; // YYYY-MM-DD
}

const HABIT_SELECT = "id, workspace_id, name, description, color, target_days_per_week, is_archived, created_at";
const LOG_SELECT = "habit_id, log_date";

type HabitRow = {
  id: string;
  workspace_id: string;
  name: string;
  description: string | null;
  color: string;
  target_days_per_week: number;
  is_archived: boolean;
  created_at: string;
};

type LogRow = { habit_id: string; log_date: string };

export function mapHabitRow(row: HabitRow): Habit {
  return {
    id: row.id,
    workspace_id: row.workspace_id,
    name: row.name,
    description: row.description,
    color: row.color ?? "#FF7A2F",
    targetDaysPerWeek: row.target_days_per_week ?? 7,
    isArchived: row.is_archived,
    createdAt: row.created_at,
  };
}

export function mapHabitLogRow(row: LogRow): HabitLog {
  return { habitId: row.habit_id, logDate: row.log_date };
}

export async function listHabits(supabase: SupabaseClient, workspaceId: string): Promise<Habit[]> {
  const { data, error } = await supabase
    .from("habits")
    .select(HABIT_SELECT)
    .eq("workspace_id", workspaceId)
    .eq("is_archived", false)
    .order("created_at");
  if (error) throw error;
  return ((data ?? []) as unknown as HabitRow[]).map(mapHabitRow);
}

export async function getHabit(supabase: SupabaseClient, habitId: string): Promise<Habit | null> {
  const { data, error } = await supabase.from("habits").select(HABIT_SELECT).eq("id", habitId).maybeSingle();
  if (error) throw error;
  return data ? mapHabitRow(data as unknown as HabitRow) : null;
}

/** Logs de um período (para o checklist de hoje e o histórico). */
export async function listHabitLogs(
  supabase: SupabaseClient,
  habitIds: string[],
  from: string,
  to: string,
): Promise<HabitLog[]> {
  if (habitIds.length === 0) return [];
  const { data, error } = await supabase
    .from("habit_logs")
    .select(LOG_SELECT)
    .in("habit_id", habitIds)
    .gte("log_date", from)
    .lte("log_date", to);
  if (error) throw error;
  return ((data ?? []) as unknown as LogRow[]).map(mapHabitLogRow);
}

/** Sequência atual de dias seguidos com o hábito feito (terminando hoje ou ontem). */
export function currentStreak(doneDates: Set<string>, today: Date): number {
  let streak = 0;
  const d = new Date(today);
  // Se hoje ainda não foi feito, a sequência pode terminar ontem.
  if (!doneDates.has(toISODate(d))) d.setDate(d.getDate() - 1);
  while (doneDates.has(toISODate(d))) {
    streak += 1;
    d.setDate(d.getDate() - 1);
  }
  return streak;
}

export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
