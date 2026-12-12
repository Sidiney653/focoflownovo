import type { Metadata } from "next";
import { OfertasProntasView } from "@/features/ofertas-prontas/components/ofertas-prontas-view";
import { getSessionContext } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Ofertas Prontas" };

export default async function OfertasProntasPage() {
  const ctx = await getSessionContext();
  return <OfertasProntasView workspaceId={ctx.workspace.id} userId={ctx.userId} />;
}
