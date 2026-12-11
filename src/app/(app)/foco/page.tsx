import type { Metadata } from "next";
import { Timer } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { getSessionContext } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Modo Foco" };

export default async function ModoFocoPage() {
  await getSessionContext();
  return (
    <div className="space-y-5">
      <PageHeader title="Modo Foco" description="Sessões de foco sem distrações." />
      <EmptyState
        icon={Timer}
        title="Modo Foco em breve"
        description="Este módulo ainda está em construção. Em breve ele estará disponível aqui."
      />
    </div>
  );
}
