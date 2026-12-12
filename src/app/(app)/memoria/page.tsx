import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { MemoriaView } from "@/features/memoria/components/memoria-view";
import { getSessionContext } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Memória" };

export default async function MemoriaPage() {
  const ctx = await getSessionContext();
  return (
    <div className="space-y-5">
      <PageHeader title="Memória" description="Guarda aqui o que você não quer esquecer e acha depois na busca. Salvo no Supabase, igual no celular e no notebook." />
      <MemoriaView workspaceId={ctx.workspace.id} userId={ctx.userId} />
    </div>
  );
}
