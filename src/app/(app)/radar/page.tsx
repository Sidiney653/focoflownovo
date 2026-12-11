import type { Metadata } from "next";
import { RadarView } from "@/features/radar/components/radar-view";
import { getSessionContext } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { getRadarData } from "@/services/radar.service";

// Coleta e tradução de notícias podem levar alguns segundos
export const maxDuration = 60;

export const metadata: Metadata = { title: "Radar de Anúncios" };

export default async function RadarPage() {
  const ctx = await getSessionContext();
  const supabase = await createClient();
  const data = await getRadarData(supabase, ctx.workspace.id, ctx.userId);
  return (
    <RadarView
      items={data.items}
      sources={data.sources}
      lastRunAt={data.lastRunAt}
      isAdmin={can(ctx.role, "workspace.edit")}
      configured={!!process.env.SUPABASE_SERVICE_ROLE_KEY}
    />
  );
}
