import { History } from "lucide-react";
import { UserAvatar } from "@/components/shared/user-avatar";
import type { TaskHistoryEntry, TaskPriority, TaskStatus } from "@/types/domain";
import { formatDateTime } from "@/utils/date";
import { HISTORY_LABEL, PRIORITY_META, STATUS_META } from "../constants";

function displayValue(field: string | null, value: string | null) {
  if (value === null) return field === "assignee" ? "Sem responsável" : "—";
  if (field === "status") return STATUS_META[value as TaskStatus]?.label ?? value;
  if (field === "priority") return PRIORITY_META[value as TaskPriority]?.label ?? value;
  return value;
}

export function describeHistory(h: Pick<TaskHistoryEntry, "action" | "field" | "old_value" | "new_value">) {
  const label = HISTORY_LABEL[h.action] ?? h.action;
  const showsTransition = ["status_changed", "priority_changed", "assignee_changed", "due_date_changed", "title_changed"].includes(h.action);
  if (showsTransition) return { label, detail: `${displayValue(h.field, h.old_value)} → ${displayValue(h.field, h.new_value)}` };
  if (h.new_value || h.old_value) return { label, detail: h.new_value ?? h.old_value ?? "" };
  return { label, detail: null };
}

export function HistoryPanel({ history }: { history: TaskHistoryEntry[] }) {
  if (history.length === 0) {
    return (
      <div className="flex flex-col items-center py-6 text-center text-sm text-muted-foreground">
        <History className="mb-2 h-8 w-8 opacity-50" />
        Nenhuma alteração registrada.
      </div>
    );
  }
  return (
    <ol className="relative flex flex-col gap-4 before:absolute before:bottom-2 before:left-[15px] before:top-2 before:w-px before:bg-border">
      {history.map((h) => {
        const name = h.actor?.full_name || h.actor?.email || "Sistema";
        const { label, detail } = describeHistory(h);
        return (
          <li key={h.id} className="relative flex gap-3">
            <UserAvatar name={name} src={h.actor?.avatar_url} size="sm" className="ring-4 ring-card" />
            <div className="min-w-0 pt-0.5 text-sm">
              <p>
                <span className="font-semibold">{name}</span> <span className="text-muted-foreground">{label}</span>
              </p>
              {detail && <p className="mt-0.5 break-words font-medium">{detail}</p>}
              <time className="text-xs text-muted-foreground" dateTime={h.created_at}>{formatDateTime(h.created_at)}</time>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
