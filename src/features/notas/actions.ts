"use server";

import { revalidatePath } from "next/cache";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getNote } from "@/services/notes.service";
import type { ActionResult } from "@/types/actions";
import { toUserMessage } from "@/utils/errors";
import { noteFormSchema, noteIdSchema, type NoteFormValues } from "./schemas";

function revalidateNotes() {
  revalidatePath("/notas");
}

function invalid(message = "Dados inválidos."): ActionResult<never> {
  return { ok: false, error: message };
}

export async function createNoteAction(input: NoteFormValues): Promise<ActionResult> {
  const parsed = noteFormSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Verifique os campos.", fieldErrors: parsed.error.flatten().fieldErrors };

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const { error } = await supabase.from("notes").insert({
    workspace_id: ctx.workspace.id,
    user_id: ctx.userId,
    title: parsed.data.title,
    content: parsed.data.content ?? "",
  });
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateNotes();
  return { ok: true, data: undefined };
}

export async function updateNoteAction(input: NoteFormValues & { noteId: string }): Promise<ActionResult> {
  const parsed = noteFormSchema.safeParse(input);
  const idParsed = noteIdSchema.safeParse({ noteId: input.noteId });
  if (!parsed.success || !idParsed.success) return invalid();

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getNote(supabase, idParsed.data.noteId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Nota não encontrada.");

  const { error } = await supabase
    .from("notes")
    .update({ title: parsed.data.title, content: parsed.data.content ?? "" })
    .eq("id", idParsed.data.noteId);
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateNotes();
  return { ok: true, data: undefined };
}

export async function deleteNoteAction(noteId: string): Promise<ActionResult> {
  const parsed = noteIdSchema.safeParse({ noteId });
  if (!parsed.success) return invalid();

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getNote(supabase, parsed.data.noteId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Nota não encontrada.");

  const { error } = await supabase.from("notes").delete().eq("id", parsed.data.noteId);
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateNotes();
  return { ok: true, data: undefined };
}
