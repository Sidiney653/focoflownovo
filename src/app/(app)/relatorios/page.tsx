import type { Metadata } from "next";
import { RelatoriosView } from "@/features/relatorios/components/relatorios-view";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { listClients, listDebts, listFinanceEntries } from "@/services/finance.service";

export const metadata: Metadata = { title: "Relatórios" };

export default async function RelatoriosPage() {
  const ctx = await getSessionContext();
  const supabase = await createClient();
  const [entries, clients, debts] = await Promise.all([
    listFinanceEntries(supabase, ctx.workspace.id),
    listClients(supabase, ctx.workspace.id),
    listDebts(supabase, ctx.workspace.id),
  ]);
  return <RelatoriosView entries={entries} clients={clients} debts={debts} />;
}
