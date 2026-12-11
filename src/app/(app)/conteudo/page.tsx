import type { Metadata } from "next";
import { ConteudoView } from "@/features/conteudo/components/conteudo-view";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { listContentItems, listContentTypes } from "@/services/content.service";

export const metadata: Metadata = { title: "Criação de Conteúdo" };

export default async function CriacaodeConteúdoPage() {
  const ctx = await getSessionContext();
  const supabase = await createClient();
  const [types, items] = await Promise.all([
    listContentTypes(supabase, ctx.workspace.id),
    listContentItems(supabase, ctx.workspace.id),
  ]);
  return <ConteudoView types={types} items={items} />;
}
