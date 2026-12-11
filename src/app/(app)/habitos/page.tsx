import type { Metadata } from "next";
import { HabitosView } from "@/features/habitos/components/habitos-view";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { listHabitLogs, listHabits, toISODate } from "@/services/habits.service";

export const metadata: Metadata = { title: "Hábitos" };

export default async function HábitosPage() {
  const ctx = await getSessionContext();
  const supabase = await createClient();
  const habits = await listHabits(supabase, ctx.workspace.id);
  const today = toISODate(new Date());
  const from = new Date();
  from.setDate(from.getDate() - 60);
  const logs = await listHabitLogs(supabase, habits.map((h) => h.id), toISODate(from), today);
  const logsByHabit: Record<string, string[]> = {};
  for (const log of logs) {
    (logsByHabit[log.habitId] ??= []).push(log.logDate);
  }
  return <HabitosView habits={habits} logsByHabit={logsByHabit} today={today} />;
}
