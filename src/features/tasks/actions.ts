"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { getTask, getTaskDetail } from "@/services/tasks.service";
import type { ActionResult } from "@/types/actions";
import type { ChecklistItem, Task, TaskDetail, TaskStatus } from "@/types/domain";
import { toUserMessage } from "@/utils/errors";
import { ATTACHMENTS_BUCKET, MAX_ATTACHMENT_BYTES } from "./constants";
import { checklistTitleSchema, commentSchema, taskFormSchema, toTaskRow, type TaskFormValues } from "./schemas";

const uuid = z.string().uuid();
const statusSchema = z.enum(["pending", "in_progress", "in_review", "done", "cancelled"]);

function revalidateTaskViews() {
  revalidatePath("/tarefas");
  revalidatePath("/dashboard");
}

function invalid(message = "Dados inválidos."): ActionResult<never> {
  return { ok: false, error: message };
}

/** Membros só podem atribuir a si mesmos (o banco também garante). */
function assigneeAllowed(values: TaskFormValues, role: Parameters<typeof can>[0], userId: string) {
  return can(role, "tasks.assignOthers") || values.assigneeId === null || values.assigneeId === userId;
}

// ---------------------------------------------------------------------------
// Tarefas
// ---------------------------------------------------------------------------

export async function createTaskAction(input: TaskFormValues): Promise<ActionResult<Task>> {
  const parsed = taskFormSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Verifique os campos.", fieldErrors: parsed.error.flatten().fieldErrors };

  const ctx = await getSessionContext();
  if (!assigneeAllowed(parsed.data, ctx.role, ctx.userId)) {
    return invalid("Apenas administradores e gestores podem atribuir tarefas a outras pessoas.");
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tasks")
    .insert({ ...toTaskRow(parsed.data), workspace_id: ctx.workspace.id, created_by: ctx.userId })
    .select("id")
    .single();
  if (error) return { ok: false, error: toUserMessage(error) };

  const collaborators = parsed.data.collaboratorIds.filter((id) => id !== parsed.data.assigneeId);
  if (collaborators.length > 0) {
    const { error: collabError } = await supabase
      .from("task_collaborators")
      .insert(collaborators.map((user_id) => ({ task_id: data.id, user_id })));
    if (collabError) {
      revalidateTaskViews();
      return { ok: false, error: `Tarefa criada, mas os colaboradores não foram salvos: ${toUserMessage(collabError)}` };
    }
  }

  const task = await getTask(supabase, data.id);
  revalidateTaskViews();
  if (!task) return invalid("Tarefa criada, mas não foi possível carregá-la.");
  return { ok: true, data: task };
}

export async function updateTaskAction(taskId: string, input: TaskFormValues): Promise<ActionResult<Task>> {
  if (!uuid.safeParse(taskId).success) return invalid("Tarefa inválida.");
  const parsed = taskFormSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Verifique os campos.", fieldErrors: parsed.error.flatten().fieldErrors };

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getTask(supabase, taskId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Tarefa não encontrada.");

  if (parsed.data.assigneeId !== current.assignee_id && !assigneeAllowed(parsed.data, ctx.role, ctx.userId)) {
    return invalid("Apenas administradores e gestores podem atribuir tarefas a outras pessoas.");
  }

  const { error } = await supabase.from("tasks").update(toTaskRow(parsed.data)).eq("id", taskId);
  if (error) return { ok: false, error: toUserMessage(error) };

  // Sincroniza colaboradores (responsável nunca é colaborador ao mesmo tempo)
  const desired = new Set(parsed.data.collaboratorIds.filter((id) => id !== parsed.data.assigneeId));
  const existing = new Set(current.collaborator_ids);
  const toAdd = [...desired].filter((id) => !existing.has(id));
  const toRemove = [...existing].filter((id) => !desired.has(id));

  if (toRemove.length) {
    const { error: e } = await supabase.from("task_collaborators").delete().eq("task_id", taskId).in("user_id", toRemove);
    if (e) return { ok: false, error: toUserMessage(e) };
  }
  if (toAdd.length) {
    const { error: e } = await supabase.from("task_collaborators").insert(toAdd.map((user_id) => ({ task_id: taskId, user_id })));
    if (e) return { ok: false, error: toUserMessage(e) };
  }

  const task = await getTask(supabase, taskId);
  revalidateTaskViews();
  if (!task) return { ok: true, data: { ...current, ...toTaskRow(parsed.data) }, message: "Você não tem mais acesso a esta tarefa." };
  return { ok: true, data: task };
}

export async function updateTaskStatusAction(taskId: string, status: TaskStatus): Promise<ActionResult> {
  if (!uuid.safeParse(taskId).success || !statusSchema.safeParse(status).success) return invalid();
  const ctx = await getSessionContext();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tasks")
    .update({ status })
    .eq("id", taskId)
    .eq("workspace_id", ctx.workspace.id)
    .select("id");
  if (error) return { ok: false, error: toUserMessage(error) };
  if (!data?.length) return invalid("Você não tem permissão para alterar esta tarefa.");
  revalidateTaskViews();
  return { ok: true, data: undefined };
}

export async function deleteTaskAction(taskId: string): Promise<ActionResult> {
  if (!uuid.safeParse(taskId).success) return invalid("Tarefa inválida.");
  const ctx = await getSessionContext();
  const supabase = await createClient();

  const { data: files } = await supabase.from("task_attachments").select("file_path").eq("task_id", taskId);

  const { data, error } = await supabase.from("tasks").delete().eq("id", taskId).eq("workspace_id", ctx.workspace.id).select("id");
  if (error) return { ok: false, error: toUserMessage(error) };
  if (!data?.length) return invalid("Apenas gestores ou quem criou a tarefa podem excluí-la.");

  // Remove arquivos físicos. Falha aqui não bloqueia a exclusão da tarefa.
  if (files?.length) await supabase.storage.from(ATTACHMENTS_BUCKET).remove(files.map((f) => f.file_path));

  revalidateTaskViews();
  return { ok: true, data: undefined };
}

export async function getTaskDetailAction(taskId: string): Promise<ActionResult<TaskDetail>> {
  if (!uuid.safeParse(taskId).success) return invalid("Tarefa inválida.");
  await getSessionContext();
  const supabase = await createClient();
  try {
    return { ok: true, data: await getTaskDetail(supabase, taskId) };
  } catch (e) {
    return { ok: false, error: toUserMessage(e) };
  }
}

/** Busca uma tarefa específica (usada ao abrir via link/notificação). */
export async function getTaskAction(taskId: string): Promise<ActionResult<Task>> {
  if (!uuid.safeParse(taskId).success) return invalid("Tarefa inválida.");
  await getSessionContext();
  const supabase = await createClient();
  const task = await getTask(supabase, taskId);
  return task ? { ok: true, data: task } : invalid("Tarefa não encontrada ou sem permissão.");
}

// ---------------------------------------------------------------------------
// Checklist
// ---------------------------------------------------------------------------

export async function addChecklistItemAction(taskId: string, title: string): Promise<ActionResult<ChecklistItem>> {
  const parsedTitle = checklistTitleSchema.safeParse(title);
  if (!uuid.safeParse(taskId).success || !parsedTitle.success) return invalid(parsedTitle.error?.issues[0]?.message);
  await getSessionContext();
  const supabase = await createClient();

  const { data: last } = await supabase
    .from("task_checklists")
    .select("position")
    .eq("task_id", taskId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data, error } = await supabase
    .from("task_checklists")
    .insert({ task_id: taskId, title: parsedTitle.data, position: (last?.position ?? -1) + 1 })
    .select("id, task_id, title, is_done, position")
    .single();
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateTaskViews();
  return { ok: true, data: data as ChecklistItem };
}

export async function updateChecklistItemAction(
  itemId: string,
  patch: { title?: string; is_done?: boolean },
): Promise<ActionResult> {
  if (!uuid.safeParse(itemId).success) return invalid();
  const update: { title?: string; is_done?: boolean } = {};
  if (patch.title !== undefined) {
    const t = checklistTitleSchema.safeParse(patch.title);
    if (!t.success) return invalid(t.error.issues[0]?.message);
    update.title = t.data;
  }
  if (patch.is_done !== undefined) update.is_done = patch.is_done;

  await getSessionContext();
  const supabase = await createClient();
  const { data, error } = await supabase.from("task_checklists").update(update).eq("id", itemId).select("id");
  if (error) return { ok: false, error: toUserMessage(error) };
  if (!data?.length) return invalid("Item não encontrado.");
  revalidateTaskViews();
  return { ok: true, data: undefined };
}

export async function deleteChecklistItemAction(itemId: string): Promise<ActionResult> {
  if (!uuid.safeParse(itemId).success) return invalid();
  await getSessionContext();
  const supabase = await createClient();
  const { error } = await supabase.from("task_checklists").delete().eq("id", itemId);
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateTaskViews();
  return { ok: true, data: undefined };
}

// ---------------------------------------------------------------------------
// Comentários
// ---------------------------------------------------------------------------

export async function addCommentAction(taskId: string, body: string): Promise<ActionResult> {
  const parsed = commentSchema.safeParse(body);
  if (!uuid.safeParse(taskId).success || !parsed.success) return invalid(parsed.error?.issues[0]?.message);
  const ctx = await getSessionContext();
  const supabase = await createClient();
  const { error } = await supabase.from("task_comments").insert({ task_id: taskId, body: parsed.data, author_id: ctx.userId });
  if (error) return { ok: false, error: toUserMessage(error) };
  return { ok: true, data: undefined };
}

export async function deleteCommentAction(commentId: string): Promise<ActionResult> {
  if (!uuid.safeParse(commentId).success) return invalid();
  await getSessionContext();
  const supabase = await createClient();
  const { data, error } = await supabase.from("task_comments").delete().eq("id", commentId).select("id");
  if (error) return { ok: false, error: toUserMessage(error) };
  if (!data?.length) return invalid("Você só pode excluir os próprios comentários.");
  return { ok: true, data: undefined };
}

// ---------------------------------------------------------------------------
// Anexos (o upload do arquivo acontece direto do navegador para o Storage,
// protegido por RLS; aqui apenas registramos/removemos os metadados)
// ---------------------------------------------------------------------------

const attachmentSchema = z.object({
  fileName: z.string().min(1).max(255),
  filePath: z.string().min(1).max(1024),
  mimeType: z.string().max(255).nullable(),
  sizeBytes: z.number().int().min(0).max(MAX_ATTACHMENT_BYTES),
});

export async function registerAttachmentAction(
  taskId: string,
  input: z.infer<typeof attachmentSchema>,
): Promise<ActionResult> {
  const parsed = attachmentSchema.safeParse(input);
  if (!uuid.safeParse(taskId).success || !parsed.success) return invalid("Arquivo inválido.");
  const ctx = await getSessionContext();
  if (!parsed.data.filePath.startsWith(`${ctx.workspace.id}/${taskId}/`)) return invalid("Caminho de arquivo inválido.");

  const supabase = await createClient();
  const { error } = await supabase.from("task_attachments").insert({
    task_id: taskId,
    uploaded_by: ctx.userId,
    file_name: parsed.data.fileName,
    file_path: parsed.data.filePath,
    mime_type: parsed.data.mimeType,
    size_bytes: parsed.data.sizeBytes,
  });
  if (error) {
    await supabase.storage.from(ATTACHMENTS_BUCKET).remove([parsed.data.filePath]);
    return { ok: false, error: toUserMessage(error) };
  }
  return { ok: true, data: undefined };
}

export async function deleteAttachmentAction(attachmentId: string): Promise<ActionResult> {
  if (!uuid.safeParse(attachmentId).success) return invalid();
  await getSessionContext();
  const supabase = await createClient();
  const { data, error } = await supabase.from("task_attachments").delete().eq("id", attachmentId).select("file_path");
  if (error) return { ok: false, error: toUserMessage(error) };
  if (!data?.length) return invalid("Anexo não encontrado.");
  await supabase.storage.from(ATTACHMENTS_BUCKET).remove(data.map((d) => d.file_path as string));
  return { ok: true, data: undefined };
}
