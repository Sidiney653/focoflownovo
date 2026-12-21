import type { Metadata } from "next";
import { DashboardView } from "@/features/dashboard/components/dashboard-view";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getPersonalCounters } from "@/services/dashboard.service";
import { listRecentActivity, listTasks } from "@/services/tasks.service";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const ctx = await getSessionContext();
  const supabase = await createClient();
  const [tasks, activity, counters] = await Promise.all([
    listTasks(supabase, ctx.workspace.id),
    listRecentActivity(supabase, ctx.workspace.id, 10),
    getPersonalCounters(supabase, ctx.workspace.id, ctx.userId),
  ]);

  return (
    <DashboardView
      name={ctx.profile.full_name || ctx.profile.email}
      userId={ctx.userId}
      tasks={tasks}
      activity={activity}
      counters={counters}
    />
  );
}
