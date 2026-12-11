import type { TaskPriority, TaskStatus } from "@/types/domain";

export const TASK_STATUSES: TaskStatus[] = ["pending", "in_progress", "in_review", "done", "cancelled"];
export const KANBAN_COLUMNS: TaskStatus[] = ["pending", "in_progress", "in_review", "done"];
export const TASK_PRIORITIES: TaskPriority[] = ["low", "medium", "high", "urgent"];

export const STATUS_META: Record<TaskStatus, { label: string; dot: string; badge: "secondary" | "info" | "violet" | "success" | "outline" }> = {
  pending: { label: "Pendente", dot: "bg-muted-foreground", badge: "secondary" },
  in_progress: { label: "Em andamento", dot: "bg-sky-400", badge: "info" },
  in_review: { label: "Em revisão", dot: "bg-violet-400", badge: "violet" },
  done: { label: "Concluída", dot: "bg-success", badge: "success" },
  cancelled: { label: "Cancelada", dot: "bg-muted-foreground/50", badge: "outline" },
};

export const PRIORITY_META: Record<TaskPriority, { label: string; rank: number; className: string }> = {
  low: { label: "Baixa", rank: 0, className: "text-muted-foreground bg-secondary" },
  medium: { label: "Média", rank: 1, className: "text-sky-400 bg-sky-500/10" },
  high: { label: "Alta", rank: 2, className: "text-warning bg-warning/10" },
  urgent: { label: "Urgente", rank: 3, className: "text-destructive bg-destructive/10" },
};

export const HISTORY_LABEL: Record<string, string> = {
  created: "criou a tarefa",
  title_changed: "alterou o título",
  status_changed: "alterou o status",
  priority_changed: "alterou a prioridade",
  assignee_changed: "alterou o responsável",
  due_date_changed: "alterou o prazo",
  details_updated: "editou os detalhes",
  collaborator_added: "adicionou um colaborador",
  collaborator_removed: "removeu um colaborador",
  comment_added: "comentou",
  attachment_added: "anexou um arquivo",
  attachment_removed: "removeu um anexo",
  checklist_item_done: "concluiu um item do checklist",
  checklist_item_reopened: "reabriu um item do checklist",
};

export const MAX_ATTACHMENT_BYTES = 50 * 1024 * 1024;
export const ATTACHMENTS_BUCKET = "task-attachments";
