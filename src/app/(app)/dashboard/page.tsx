import type { Metadata } from "next";
import { DashboardView } from "@/features/dashboard/components/dashboard-view";
import { RadarDashboardCard } from "@/features/radar/components/radar-dashboard-card";
import { getRadarData } from "@/services/radar.service";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getPersonalCounters } from "@/services/dashboard.service";
import { listRecentActivity, listTasks } from "@/services/tasks.service";

// Coleta e tradução de notícias podem levar alguns segundos
export const maxDuration = 60;

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const ctx = await getSessionContext();
  const supabase = await createClient();
  const [tasks, activity, counters, radar] = await Promise.all([
    listTasks(supabase, ctx.workspace.id),
    listRecentActivity(supabase, ctx.workspace.id, 10),
    getPersonalCounters(supabase, ctx.workspace.id, ctx.userId),
    // Notícias de Meta Ads/low ticket/resposta direta dos últimos 2 dias (o card mostra as últimas 24h no fuso do navegador)
    getRadarData(supabase, ctx.workspace.id, ctx.userId, 2).catch(() => ({ items: [], sources: [], lastRunAt: null })),
  ]);

  return (
    <DashboardView
      name={ctx.profile.full_name || ctx.profile.email}
      userId={ctx.userId}
      tasks={tasks}
      activity={activity}
      counters={counters}
      radar={
        <RadarDashboardCard
          items={radar.items}
          sources={radar.sources.map((s) => ({ id: s.id, name: s.name }))}
          configured={!!process.env.SUPABASE_SERVICE_ROLE_KEY}
        />
      }
    />
  );
}
