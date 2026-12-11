import type { Metadata } from "next";
import { PlanejamentoView } from "@/features/planejamento/components/planejamento-view";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { listPlans } from "@/services/plans.service";

export const metadata: Metadata = { title: "Planejamento" };

export default async function PlanejamentoPage() {
  const ctx = await getSessionContext();
  const supabase = await createClient();
  const plans = await listPlans(supabase, ctx.workspace.id);
  return <PlanejamentoView plans={plans} />;
}
