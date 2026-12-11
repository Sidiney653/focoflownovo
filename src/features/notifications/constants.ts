import { AlarmClock, Radar, AtSign, CheckCircle2, Clock, MessageSquare, UserCheck, UserRoundCog, type LucideIcon } from "lucide-react";
import type { NotificationType } from "@/types/domain";

export const NOTIFICATION_ICON: Record<NotificationType, { icon: LucideIcon; className: string }> = {
  task_assigned: { icon: UserCheck, className: "text-primary bg-primary/10" },
  task_collaborator_added: { icon: AtSign, className: "text-sky-400 bg-sky-500/10" },
  task_due_soon: { icon: Clock, className: "text-warning bg-warning/10" },
  task_overdue: { icon: AlarmClock, className: "text-destructive bg-destructive/10" },
  task_comment: { icon: MessageSquare, className: "text-violet-400 bg-violet-500/10" },
  task_assignee_changed: { icon: UserRoundCog, className: "text-muted-foreground bg-secondary" },
  task_completed: { icon: CheckCircle2, className: "text-success bg-success/10" },
  radar_digest: { icon: Radar, className: "text-primary bg-primary/10" },
};
