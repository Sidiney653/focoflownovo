import type { Metadata } from "next";
import { MetasView } from "@/features/metas/components/metas-view";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { listGoals } from "@/services/goals.service";

export const metadata: Metadata = { title: "Metas" };

export default async function MetasPage() {
  const ctx = await getSessionContext();
  const supabase = await createClient();
  const goals = await listGoals(supabase, ctx.workspace.id);
  return <MetasView goals={goals} />;
}
