import type { Metadata } from "next";
import { HabitosView } from "@/features/habitos/components/habitos-view";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { listHabitLogs, listHabits } from "@/services/habits.service";

export const metadata: Metadata = { title: "Hábitos" };

export default async function HábitosPage() {
  const ctx = await getSessionContext();
  const supabase = await createClient();
  const habits = await listHabits(supabase, ctx.workspace.id);
  // "Hoje" no fuso do Sidiney (servidor roda em UTC: sem isso, à noite
  // o hábito marcava no dia seguinte).
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const from = new Date(`${today}T12:00:00Z`);
  from.setUTCDate(from.getUTCDate() - 60);
  const logs = await listHabitLogs(supabase, habits.map((h) => h.id), from.toISOString().slice(0, 10), today);
  const logsByHabit: Record<string, string[]> = {};
  for (const log of logs) {
    (logsByHabit[log.habitId] ??= []).push(log.logDate);
  }
  return <HabitosView habits={habits} logsByHabit={logsByHabit} today={today} />;
}
