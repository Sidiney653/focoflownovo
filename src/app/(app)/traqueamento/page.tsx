import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { TraqueamentoView } from "@/features/traqueamento/components/traqueamento-view";
import { getSessionContext } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Traqueamento" };

export default async function TraqueamentoPage() {
  const ctx = await getSessionContext();
  return (
    <div className="space-y-5">
      <PageHeader
        title="Traqueamento"
        description="Sua plataforma de traqueamento: IC e vendas da Hotmart em tempo real via webhook, por produto e por campanha, com lucro cruzando o gasto do Meta."
      />
      <TraqueamentoView workspaceId={ctx.workspace.id} />
    </div>
  );
}
