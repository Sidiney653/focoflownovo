// Tipos de domínio do FocoFlow (espelham o schema em supabase/migrations).
// Para tipos gerados automaticamente use: npm run db:types

export type WorkspaceRole = "admin" | "manager" | "member";
export type MemberStatus = "active" | "inactive";
export type InvitationStatus = "pending" | "accepted" | "revoked";

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  avatar_url: string | null;
  job_title: string | null;
  phone: string | null;
  status: MemberStatus;
  theme?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Workspace {
  id: string;
  name: string;
}

export interface WorkspaceMembership {
  workspace: Workspace;
  role: WorkspaceRole;
}

/** Membro da equipe já combinado com o perfil. */
export interface TeamMember {
  membershipId: string;
  userId: string;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  jobTitle: string | null;
  phone: string | null;
  role: WorkspaceRole;
  status: MemberStatus;
  joinedAt: string;
}

export interface Invitation {
  id: string;
  email: string;
  full_name: string | null;
  role: WorkspaceRole;
  job_title: string | null;
  phone: string | null;
  created_at: string;
}

export type TaskStatus = "pending" | "in_progress" | "in_review" | "done" | "cancelled";
export type TaskPriority = "low" | "medium" | "high" | "urgent";

export interface Task {
  id: string;
  workspace_id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  start_date: string | null;
  due_date: string | null;
  due_time: string | null;
  assignee_id: string | null;
  created_by: string | null;
  project: string | null;
  category: string | null;
  tags: string[];
  notes: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  collaborator_ids: string[];
  checklist_total: number;
  checklist_done: number;
}

export interface UserRef {
  id: string;
  full_name: string;
  email: string;
  avatar_url: string | null;
}

export interface ChecklistItem {
  id: string;
  task_id: string;
  title: string;
  is_done: boolean;
  position: number;
}

export interface TaskComment {
  id: string;
  task_id: string;
  body: string;
  created_at: string;
  author: UserRef | null;
}

export interface TaskAttachment {
  id: string;
  task_id: string;
  file_name: string;
  file_path: string;
  mime_type: string | null;
  size_bytes: number;
  created_at: string;
  uploader: UserRef | null;
}

export interface TaskHistoryEntry {
  id: string;
  task_id: string;
  action: string;
  field: string | null;
  old_value: string | null;
  new_value: string | null;
  created_at: string;
  actor: UserRef | null;
}

export interface TaskDetail {
  checklist: ChecklistItem[];
  comments: TaskComment[];
  attachments: TaskAttachment[];
  history: TaskHistoryEntry[];
}

export type NotificationType =
  | "task_assigned"
  | "task_collaborator_added"
  | "task_due_soon"
  | "task_overdue"
  | "task_comment"
  | "task_assignee_changed"
  | "task_completed"
  | "radar_digest";

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  task_id: string | null;
  read_at: string | null;
  created_at: string;
}

export interface ActivityEntry {
  id: string;
  action: string;
  field: string | null;
  old_value: string | null;
  new_value: string | null;
  created_at: string;
  actor: UserRef | null;
  task: { id: string; title: string } | null;
}
