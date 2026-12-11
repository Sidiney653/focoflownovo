import type { Metadata } from "next";
import { Brain } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { getSessionContext } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Memória" };

export default async function MemóriaPage() {
  await getSessionContext();
  return (
    <div className="space-y-5">
      <PageHeader title="Memória" description="Suas memórias e registros importantes." />
      <EmptyState
        icon={Brain}
        title="Memória em breve"
        description="Este módulo ainda está em construção. Em breve ele estará disponível aqui."
      />
    </div>
  );
}
