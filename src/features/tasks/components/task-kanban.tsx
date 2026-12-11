"use client";

import { useState } from "react";
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, TouchSensor, closestCorners,
  useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent,
} from "@dnd-kit/core";
import { ListChecks, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AvatarStack } from "@/components/shared/user-avatar";
import { cn } from "@/lib/utils";
import type { Task, TaskStatus } from "@/types/domain";
import { KANBAN_COLUMNS, STATUS_META } from "../constants";
import { AssigneeChip, DueLabel, PriorityBadge } from "./task-badges";
import { useTasksContext } from "./tasks-context";

interface TaskKanbanProps {
  tasks: Task[];
  onOpen: (task: Task) => void;
  onMove: (task: Task, status: TaskStatus) => void;
  onCreate: (status: TaskStatus) => void;
}

function KanbanCard({ task, overlay }: { task: Task; overlay?: boolean }) {
  const { membersById } = useTasksContext();
  const collaborators = task.collaborator_ids.map((id) => membersById.get(id)).filter((m) => m !== undefined);
  return (
    <div className={cn("rounded-lg border bg-card p-3 shadow-sm shadow-black/20", overlay && "rotate-2 border-primary/50 shadow-xl")}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <PriorityBadge priority={task.priority} />
        {task.checklist_total > 0 && (
          <span className={cn("inline-flex items-center gap-1 text-xs", task.checklist_done === task.checklist_total ? "text-success" : "text-muted-foreground")}>
            <ListChecks className="h-3.5 w-3.5" />{task.checklist_done}/{task.checklist_total}
          </span>
        )}
      </div>
      <p className={cn("text-sm font-medium leading-snug", task.status === "done" && "text-muted-foreground line-through")}>{task.title}</p>
      {task.tags.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {task.tags.slice(0, 3).map((t) => <span key={t} className="text-[11px] text-muted-foreground">#{t}</span>)}
        </div>
      )}
      <div className="mt-3 flex items-center justify-between gap-2">
        <DueLabel date={task.due_date} time={task.due_time} done={task.status === "done"} />
        <div className="flex items-center gap-1">
          {collaborators.length > 0 && <AvatarStack people={collaborators.map((m) => ({ name: m.fullName, src: m.avatarUrl }))} max={2} />}
          {task.assignee_id && <AssigneeChip compact assigneeId={task.assignee_id} member={membersById.get(task.assignee_id)} />}
        </div>
      </div>
    </div>
  );
}

function DraggableCard({ task, onOpen }: { task: Task; onOpen: (t: Task) => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: task.id, data: { task } });
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onClick={() => onOpen(task)}
      onKeyDown={(e) => {
        listeners?.onKeyDown?.(e);
        if (e.key === "Enter") onOpen(task);
      }}
      aria-roledescription="Tarefa arrastável"
      className={cn("cursor-grab touch-manipulation rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing", isDragging && "opacity-30")}
    >
      <KanbanCard task={task} />
    </div>
  );
}

function Column({ status, tasks, onOpen, onCreate }: { status: TaskStatus; tasks: Task[]; onOpen: (t: Task) => void; onCreate: (s: TaskStatus) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const meta = STATUS_META[status];
  return (
    <section
      ref={setNodeRef}
      aria-label={meta.label}
      className={cn(
        "flex w-[290px] shrink-0 flex-col rounded-xl border bg-surface transition-colors md:w-auto md:min-w-0",
        isOver && "border-primary/60 bg-primary/5",
      )}
    >
      <header className="flex items-center gap-2 px-3 py-3">
        <span className={cn("h-2 w-2 rounded-full", meta.dot)} />
        <h3 className="text-sm font-semibold">{meta.label}</h3>
        <span className="rounded-md bg-secondary px-1.5 text-xs font-semibold tabular-nums text-muted-foreground">{tasks.length}</span>
        <Button variant="ghost" size="icon" className="ml-auto h-7 w-7" onClick={() => onCreate(status)} aria-label={`Nova tarefa em ${meta.label}`}>
          <Plus />
        </Button>
      </header>
      <div className="flex min-h-[120px] flex-1 flex-col gap-2 px-2 pb-3">
        {tasks.map((t) => <DraggableCard key={t.id} task={t} onOpen={onOpen} />)}
        {tasks.length === 0 && (
          <p className="rounded-lg border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">Arraste tarefas para cá</p>
        )}
      </div>
    </section>
  );
}

export function TaskKanban({ tasks, onOpen, onMove, onCreate }: TaskKanbanProps) {
  const [active, setActive] = useState<Task | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor),
  );

  function handleStart(e: DragStartEvent) {
    setActive((e.active.data.current?.task as Task | undefined) ?? null);
  }

  function handleEnd(e: DragEndEvent) {
    setActive(null);
    const task = e.active.data.current?.task as Task | undefined;
    const target = e.over?.id as TaskStatus | undefined;
    if (task && target && target !== task.status) onMove(task, target);
  }

  const visible = tasks.filter((t) => t.status !== "cancelled");

  return (
    <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={handleStart} onDragEnd={handleEnd} onDragCancel={() => setActive(null)}>
      <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-2 scrollbar-thin sm:mx-0 sm:px-0 md:grid md:grid-cols-4 md:overflow-visible">
        {KANBAN_COLUMNS.map((status) => (
          <Column key={status} status={status} tasks={visible.filter((t) => t.status === status)} onOpen={onOpen} onCreate={onCreate} />
        ))}
      </div>
      <DragOverlay dropAnimation={null}>{active ? <KanbanCard task={active} overlay /> : null}</DragOverlay>
    </DndContext>
  );
}
