"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, ListChecks } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { AvatarStack } from "@/components/shared/user-avatar";
import { cn } from "@/lib/utils";
import type { Task } from "@/types/domain";
import { AssigneeChip, DueLabel, PriorityBadge, StatusBadge } from "./task-badges";
import { useTasksContext } from "./tasks-context";

const PAGE_SIZE = 25;

interface TaskListProps {
  tasks: Task[];
  onOpen: (task: Task) => void;
  onToggleDone: (task: Task) => void;
}

export function TaskList({ tasks, onOpen, onToggleDone }: TaskListProps) {
  const { membersById } = useTasksContext();
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(tasks.length / PAGE_SIZE));

  useEffect(() => {
    if (page > pages - 1) setPage(0);
  }, [page, pages]);

  const visible = tasks.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);

  return (
    <div className="flex flex-col gap-3">
      <Card className="divide-y overflow-hidden">
        {visible.map((t) => {
          const done = t.status === "done";
          const collaborators = t.collaborator_ids.map((id) => membersById.get(id)).filter((m) => m !== undefined);
          return (
            <div
              key={t.id}
              role="button"
              tabIndex={0}
              onClick={() => onOpen(t)}
              onKeyDown={(e) => e.key === "Enter" && onOpen(t)}
              className="grid cursor-pointer grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 px-4 py-3 transition-colors hover:bg-secondary/40 focus-visible:bg-secondary/40 focus-visible:outline-none md:grid-cols-[auto_minmax(0,1fr)_170px_120px_90px_130px]"
            >
              <Checkbox
                checked={done}
                onClick={(e) => e.stopPropagation()}
                onCheckedChange={() => onToggleDone(t)}
                aria-label={done ? "Reabrir tarefa" : "Concluir tarefa"}
                className="rounded-full"
              />
              <div className="min-w-0">
                <p className={cn("truncate font-medium", done && "text-muted-foreground line-through", t.status === "cancelled" && "text-muted-foreground")}>{t.title}</p>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  {t.project && <span>{t.project}</span>}
                  {t.checklist_total > 0 && (
                    <span className="inline-flex items-center gap-1"><ListChecks className="h-3.5 w-3.5" />{t.checklist_done}/{t.checklist_total}</span>
                  )}
                  {t.tags.slice(0, 3).map((tag) => <span key={tag}>#{tag}</span>)}
                  <span className="md:hidden"><DueLabel date={t.due_date} time={t.due_time} done={done} /></span>
                </div>
              </div>
              {/* Mobile: linha de metadados */}
              <div className="col-start-2 flex flex-wrap items-center gap-2 md:hidden">
                <StatusBadge status={t.status} />
                <PriorityBadge priority={t.priority} />
                <AssigneeChip assigneeId={t.assignee_id} member={t.assignee_id ? membersById.get(t.assignee_id) : undefined} />
              </div>
              {/* Desktop: colunas */}
              <div className="hidden min-w-0 items-center gap-2 md:flex">
                <AssigneeChip assigneeId={t.assignee_id} member={t.assignee_id ? membersById.get(t.assignee_id) : undefined} />
                {collaborators.length > 0 && <AvatarStack people={collaborators.map((m) => ({ name: m.fullName, src: m.avatarUrl }))} max={2} />}
              </div>
              <div className="hidden md:block"><StatusBadge status={t.status} /></div>
              <div className="hidden md:block"><PriorityBadge priority={t.priority} /></div>
              <div className="hidden md:block"><DueLabel date={t.due_date} time={t.due_time} done={done} /></div>
            </div>
          );
        })}
      </Card>
      {pages > 1 && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, tasks.length)} de {tasks.length}
          </span>
          <div className="flex gap-1">
            <Button variant="outline" size="icon" onClick={() => setPage((p) => p - 1)} disabled={page === 0} aria-label="Página anterior"><ChevronLeft /></Button>
            <Button variant="outline" size="icon" onClick={() => setPage((p) => p + 1)} disabled={page >= pages - 1} aria-label="Próxima página"><ChevronRight /></Button>
          </div>
        </div>
      )}
    </div>
  );
}
