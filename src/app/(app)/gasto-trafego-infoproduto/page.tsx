import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { GastoTrafegoView } from "@/features/gasto-trafego/components/gasto-trafego-view";
import { getSessionContext } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Gasto em tráfego infoproduto" };

export default async function GastoTrafegoPage() {
  const ctx = await getSessionContext();
  return (
    <div className="space-y-5">
      <PageHeader
        title="Gasto em tráfego infoproduto"
        description="Relatórios das campanhas que o Muse manda: gasto, imposto do Meta, cliques, visitas, CTR, IC, compras e retorno. Filtra pela data para ver só os números daquele dia."
      />
      <GastoTrafegoView workspaceId={ctx.workspace.id} userId={ctx.userId} />
    </div>
  );
}
