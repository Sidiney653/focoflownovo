import type { Metadata } from "next";
import { OfertasValidadasView } from "@/features/ofertas-validadas/components/ofertas-validadas-view";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { listOffers } from "@/services/offers.service";

export const metadata: Metadata = { title: "Ofertas Mineradas" };

export default async function OfertasValidadasPage() {
  const ctx = await getSessionContext();
  const supabase = await createClient();
  // Fonte da verdade: Supabase (tabela offers, RLS por workspace).
  // Por isso a mesma oferta aparece no celular e no notebook da mesma conta.
  const offers = await listOffers(supabase, ctx.workspace.id);
  return <OfertasValidadasView offers={offers} workspaceId={ctx.workspace.id} userId={ctx.userId} />;
}
