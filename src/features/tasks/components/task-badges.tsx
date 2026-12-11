import { CalendarClock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { UserAvatar } from "@/components/shared/user-avatar";
import { cn } from "@/lib/utils";
import type { TaskPriority, TaskStatus, TeamMember } from "@/types/domain";
import { formatDateKey, formatTime, todayKey } from "@/utils/date";
import { PRIORITY_META, STATUS_META } from "../constants";

export function StatusBadge({ status }: { status: TaskStatus }) {
  const meta = STATUS_META[status];
  return (
    <Badge variant={meta.badge}>
      <span className={cn("h-1.5 w-1.5 rounded-full", meta.dot)} />
      {meta.label}
    </Badge>
  );
}

export function PriorityBadge({ priority, className }: { priority: TaskPriority; className?: string }) {
  const meta = PRIORITY_META[priority];
  return <span className={cn("inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold", meta.className, className)}>{meta.label}</span>;
}

export function DueLabel({ date, time, done }: { date: string | null; time: string | null; done?: boolean }) {
  if (!date) return <span className="text-xs text-muted-foreground/70">Sem prazo</span>;
  const today = todayKey();
  const overdue = !done && date < today;
  const isToday = date === today;
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs", overdue ? "font-semibold text-destructive" : isToday ? "font-semibold text-primary" : "text-muted-foreground")}>
      <CalendarClock className="h-3.5 w-3.5" />
      {isToday ? "Hoje" : formatDateKey(date)}
      {time && ` · ${formatTime(time)}`}
      {overdue && " · atrasada"}
    </span>
  );
}

export function AssigneeChip({ member, assigneeId, compact }: { member?: TeamMember; assigneeId: string | null; compact?: boolean }) {
  if (!assigneeId) return compact ? null : <span className="text-xs text-muted-foreground/70">Sem responsável</span>;
  const name = member?.fullName ?? "Ex-membro";
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <UserAvatar name={name} src={member?.avatarUrl} size="xs" />
      {!compact && <span className="truncate text-sm">{name}</span>}
    </span>
  );
}
