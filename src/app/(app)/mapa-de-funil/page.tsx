import type { Metadata } from "next";
import { MapaDeFunilView } from "@/features/mapa-de-funil/components/mapa-de-funil-view";
import { getSessionContext } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Mapa de Funil" };

export default async function MapaDeFunilPage() {
  const ctx = await getSessionContext();
  return <MapaDeFunilView workspaceId={ctx.workspace.id} userId={ctx.userId} />;
}
