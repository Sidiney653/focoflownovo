import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ActivityEntry, ChecklistItem, Task, TaskAttachment, TaskComment, TaskDetail, TaskHistoryEntry,
} from "@/types/domain";

/** Limite de segurança: filtros e paginação acontecem no cliente sobre este conjunto. */
export const TASKS_FETCH_LIMIT = 2000;

type TaskRow = Omit<Task, "collaborator_ids" | "checklist_total" | "checklist_done"> & {
  task_collaborators: { user_id: string }[] | null;
  task_checklists: { is_done: boolean }[] | null;
};

export function mapTaskRow(row: TaskRow): Task {
  const { task_collaborators, task_checklists, ...rest } = row;
  const checklist = task_checklists ?? [];
  return {
    ...rest,
    tags: rest.tags ?? [],
    collaborator_ids: (task_collaborators ?? []).map((c) => c.user_id),
    checklist_total: checklist.length,
    checklist_done: checklist.filter((c) => c.is_done).length,
  };
}

export const TASK_SELECT = "*, task_collaborators(user_id), task_checklists(is_done)";

/** Tarefas visíveis ao usuário (RLS aplica as regras por papel). */
export async function listTasks(supabase: SupabaseClient, workspaceId: string): Promise<Task[]> {
  const { data, error } = await supabase
    .from("tasks")
    .select(TASK_SELECT)
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(TASKS_FETCH_LIMIT);
  if (error) throw error;
  return ((data ?? []) as TaskRow[]).map(mapTaskRow);
}

export async function getTask(supabase: SupabaseClient, taskId: string): Promise<Task | null> {
  const { data, error } = await supabase.from("tasks").select(TASK_SELECT).eq("id", taskId).maybeSingle();
  if (error) throw error;
  return data ? mapTaskRow(data as TaskRow) : null;
}

const USER_REF = "id, full_name, email, avatar_url";

export async function getTaskDetail(supabase: SupabaseClient, taskId: string): Promise<TaskDetail> {
  const [checklist, comments, attachments, history] = await Promise.all([
    supabase.from("task_checklists").select("id, task_id, title, is_done, position").eq("task_id", taskId).order("position").order("created_at"),
    supabase.from("task_comments").select(`id, task_id, body, created_at, author:profiles(${USER_REF})`).eq("task_id", taskId).order("created_at"),
    supabase
      .from("task_attachments")
      .select(`id, task_id, file_name, file_path, mime_type, size_bytes, created_at, uploader:profiles(${USER_REF})`)
      .eq("task_id", taskId)
      .order("created_at", { ascending: false }),
    supabase
      .from("task_history")
      .select(`id, task_id, action, field, old_value, new_value, created_at, actor:profiles(${USER_REF})`)
      .eq("task_id", taskId)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);
  const firstError = checklist.error ?? comments.error ?? attachments.error ?? history.error;
  if (firstError) throw firstError;

  return {
    checklist: (checklist.data ?? []) as ChecklistItem[],
    comments: (comments.data ?? []) as unknown as TaskComment[],
    attachments: (attachments.data ?? []) as unknown as TaskAttachment[],
    history: (history.data ?? []) as unknown as TaskHistoryEntry[],
  };
}

export async function listRecentActivity(supabase: SupabaseClient, workspaceId: string, limit = 10): Promise<ActivityEntry[]> {
  const { data, error } = await supabase
    .from("task_history")
    .select(`id, action, field, old_value, new_value, created_at, actor:profiles(${USER_REF}), task:tasks(id, title)`)
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as unknown as ActivityEntry[];
}
