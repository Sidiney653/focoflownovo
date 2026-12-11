import type { SupabaseClient } from "@supabase/supabase-js";

// Tabela public.notes (migration 0003): id, workspace_id, user_id,
// folder_id, title, content, tags, is_pinned, created_at, updated_at.
// O RLS dela é de dados pessoais (dono vê as suas; admins veem todas).

export interface Note {
  id: string;
  workspace_id: string;
  userId: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

const NOTE_SELECT = "id, workspace_id, user_id, title, content, created_at, updated_at";

type NoteRow = {
  id: string;
  workspace_id: string;
  user_id: string;
  title: string;
  content: string;
  created_at: string;
  updated_at: string;
};

export function mapNoteRow(row: NoteRow): Note {
  return {
    id: row.id,
    workspace_id: row.workspace_id,
    userId: row.user_id,
    title: row.title,
    content: row.content ?? "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Notas do workspace (RLS aplica as regras de membro/dono). Fonte da verdade: Supabase. */
export async function listNotes(supabase: SupabaseClient, workspaceId: string): Promise<Note[]> {
  const { data, error } = await supabase
    .from("notes")
    .select(NOTE_SELECT)
    .eq("workspace_id", workspaceId)
    .order("updated_at", { ascending: false });
  if (error) throw error;
  return ((data ?? []) as unknown as NoteRow[]).map(mapNoteRow);
}

export async function getNote(supabase: SupabaseClient, noteId: string): Promise<Note | null> {
  const { data, error } = await supabase.from("notes").select(NOTE_SELECT).eq("id", noteId).maybeSingle();
  if (error) throw error;
  return data ? mapNoteRow(data as unknown as NoteRow) : null;
}
