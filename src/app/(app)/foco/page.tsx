import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { ModoFocoView } from "@/features/foco/components/modo-foco-view";
import { getSessionContext } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Modo Foco" };

export default async function ModoFocoPage() {
  const ctx = await getSessionContext();
  return (
    <div className="space-y-5">
      <PageHeader title="Modo Foco" description="Sessões de foco sem distrações: escolhe o tempo e começa." />
      <ModoFocoView workspaceId={ctx.workspace.id} userId={ctx.userId} />
    </div>
  );
}
