import type { Metadata } from "next";
import { NotasView } from "@/features/notas/components/notas-view";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { listNotes } from "@/services/notes.service";

export const metadata: Metadata = { title: "Notas" };

export default async function NotasPage() {
  const ctx = await getSessionContext();
  const supabase = await createClient();
  const notes = await listNotes(supabase, ctx.workspace.id);
  return <NotasView notes={notes} />;
}
