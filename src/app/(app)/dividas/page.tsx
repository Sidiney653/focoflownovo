import type { Metadata } from "next";
import { DividasView } from "@/features/dividas/components/dividas-view";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { listDebts } from "@/services/finance.service";

export const metadata: Metadata = { title: "Dívidas" };

export default async function DividasPage() {
  const ctx = await getSessionContext();
  const supabase = await createClient();
  const debts = await listDebts(supabase, ctx.workspace.id);
  return <DividasView debts={debts} />;
}
