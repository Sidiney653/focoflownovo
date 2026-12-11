import type { Metadata } from "next";
import { CentralDoGestorView } from "@/features/central-do-gestor/components/central-do-gestor-view";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { listClients } from "@/services/finance.service";

export const metadata: Metadata = { title: "Central do Gestor" };

export default async function CentraldoGestorPage() {
  const ctx = await getSessionContext();
  const supabase = await createClient();
  const clients = await listClients(supabase, ctx.workspace.id);
  return <CentralDoGestorView clients={clients} />;
}
