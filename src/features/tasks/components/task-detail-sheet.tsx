"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { History, ListChecks, MessageSquare, Paperclip, PenLine, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { AvatarStack } from "@/components/shared/user-avatar";
import { can } from "@/lib/permissions";
import type { ChecklistItem, Task, TaskDetail, TaskStatus } from "@/types/domain";
import { formatDateTime } from "@/utils/date";
import { deleteTaskAction, getTaskDetailAction, updateTaskAction, updateTaskStatusAction } from "../actions";
import { STATUS_META, TASK_STATUSES } from "../constants";
import type { TaskFormValues } from "../schemas";
import { AttachmentsPanel } from "./attachments-panel";
import { ChecklistPanel } from "./checklist-panel";
import { CommentsPanel } from "./comments-panel";
import { HistoryPanel } from "./history-panel";
import { AssigneeChip, DueLabel, PriorityBadge } from "./task-badges";
import { TaskForm } from "./task-form";
import { useTasksContext } from "./tasks-context";

export function taskToForm(t: Task): TaskFormValues {
  return {
    title: t.title,
    description: t.description ?? "",
    status: t.status,
    priority: t.priority,
    startDate: t.start_date ?? "",
    dueDate: t.due_date ?? "",
    dueTime: t.due_time ? t.due_time.slice(0, 5) : "",
    assigneeId: t.assignee_id,
    collaboratorIds: t.collaborator_ids,
    project: t.project ?? "",
    category: t.category ?? "",
    tags: t.tags,
    notes: t.notes ?? "",
  };
}

interface TaskDetailSheetProps {
  task: Task | null;
  onClose: () => void;
  onTaskChange: (task: Task) => void;
  onTaskDeleted: (taskId: string) => void;
}

export function TaskDetailSheet({ task, onClose, onTaskChange, onTaskDeleted }: TaskDetailSheetProps) {
  const { workspaceId, currentUserId, role, membersById } = useTasksContext();
  const [detail, setDetail] = useState<TaskDetail | null>(null);
  const [tab, setTab] = useState("details");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const taskId = task?.id;

  const loadDetail = useCallback(async () => {
    if (!taskId) return;
    const res = await getTaskDetailAction(taskId);
    if (res.ok) setDetail(res.data);
    else toast.error(res.error);
  }, [taskId]);

  useEffect(() => {
    setDetail(null);
    setTab("details");
    if (taskId) loadDetail();
  }, [taskId, loadDetail]);

  // Só reinicia o formulário quando campos editáveis mudam (não ao marcar checklist).
  const formKey = task ? JSON.stringify(taskToForm(task)) : null;
  const formDefaults = useMemo(() => (formKey ? (JSON.parse(formKey) as TaskFormValues) : null), [formKey]);

  if (!task || !formDefaults) {
    return (
      <Sheet open={false} onOpenChange={onClose}>
        <SheetContent />
      </Sheet>
    );
  }

  const canDelete = can(role, "tasks.deleteAny") || task.created_by === currentUserId;
  const collaborators = task.collaborator_ids.map((id) => membersById.get(id)).filter((m) => m !== undefined);

  async function handleSave(values: TaskFormValues) {
    if (!task) return false;
    const res = await updateTaskAction(task.id, values);
    if (!res.ok) {
      toast.error(res.error);
      return false;
    }
    toast.success("Alterações salvas.");
    if (res.message) {
      toast.info(res.message);
      onTaskDeleted(task.id);
      return true;
    }
    onTaskChange(res.data);
    loadDetail();
    return true;
  }

  async function changeStatus(status: TaskStatus) {
    if (!task || status === task.status) return;
    const previous = task;
    onTaskChange({ ...task, status, completed_at: status === "done" ? new Date().toISOString() : null });
    const res = await updateTaskStatusAction(task.id, status);
    if (!res.ok) {
      onTaskChange(previous);
      toast.error(res.error);
      return;
    }
    toast.success(`Status: ${STATUS_META[status].label}.`);
    loadDetail();
  }

  function updateChecklist(items: ChecklistItem[]) {
    if (!task) return;
    setDetail((d) => (d ? { ...d, checklist: items } : d));
    onTaskChange({ ...task, checklist_total: items.length, checklist_done: items.filter((i) => i.is_done).length });
  }

  const counts = {
    checklist: detail ? `${detail.checklist.filter((i) => i.is_done).length}/${detail.checklist.length}` : "",
    comments: detail?.comments.length ?? "",
    attachments: detail?.attachments.length ?? "",
  };

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="gap-0 p-0 sm:max-w-2xl">
        <div className="border-b px-5 pb-4 pt-5 sm:px-6">
          <div className="flex flex-wrap items-center gap-2 pr-8">
            <Select value={task.status} onValueChange={(v) => changeStatus(v as TaskStatus)}>
              <SelectTrigger className="h-8 w-auto gap-2 text-xs font-semibold" aria-label="Alterar status">
                <span className={`h-2 w-2 rounded-full ${STATUS_META[task.status].dot}`} />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TASK_STATUSES.map((s) => <SelectItem key={s} value={s}>{STATUS_META[s].label}</SelectItem>)}
              </SelectContent>
            </Select>
            <PriorityBadge priority={task.priority} />
            <DueLabel date={task.due_date} time={task.due_time} done={task.status === "done"} />
          </div>
          <SheetTitle className="mt-3 text-xl font-bold leading-snug">{task.title}</SheetTitle>
          <SheetDescription className="mt-1 text-xs">
            Criada em {formatDateTime(task.created_at)}
            {task.created_by && membersById.get(task.created_by) ? ` por ${membersById.get(task.created_by)?.fullName}` : ""}
          </SheetDescription>
          <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Responsável</span>
              <AssigneeChip assigneeId={task.assignee_id} member={task.assignee_id ? membersById.get(task.assignee_id) : undefined} />
            </div>
            {collaborators.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">Colaboradores</span>
                <AvatarStack people={collaborators.map((m) => ({ name: m.fullName, src: m.avatarUrl }))} max={5} />
              </div>
            )}
          </div>
        </div>

        <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
          <div className="overflow-x-auto border-b px-5 py-2 scrollbar-thin sm:px-6">
            <TabsList className="border-0 bg-transparent p-0">
              <TabsTrigger value="details"><PenLine /> Detalhes</TabsTrigger>
              <TabsTrigger value="checklist"><ListChecks /> Checklist {counts.checklist && <span className="text-xs opacity-70">{counts.checklist}</span>}</TabsTrigger>
              <TabsTrigger value="comments"><MessageSquare /> Comentários {counts.comments !== "" && <span className="text-xs opacity-70">{counts.comments}</span>}</TabsTrigger>
              <TabsTrigger value="attachments"><Paperclip /> Anexos {counts.attachments !== "" && <span className="text-xs opacity-70">{counts.attachments}</span>}</TabsTrigger>
              <TabsTrigger value="history"><History /> Histórico</TabsTrigger>
            </TabsList>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6 scrollbar-thin sm:px-6">
            <TabsContent value="details" forceMount className="data-[state=inactive]:hidden">
              <TaskForm
                defaultValues={formDefaults}
                syncDefaults
                submitLabel="Salvar alterações"
                onSubmit={handleSave}
                extraActions={
                  canDelete ? (
                    <Button type="button" variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setConfirmDelete(true)}>
                      <Trash2 /> Excluir tarefa
                    </Button>
                  ) : undefined
                }
              />
            </TabsContent>
            {!detail ? (
              tab !== "details" && (
                <div className="mt-4 space-y-3">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-2/3" />
                </div>
              )
            ) : (
              <>
                <TabsContent value="checklist">
                  <ChecklistPanel taskId={task.id} items={detail.checklist} onChange={updateChecklist} />
                </TabsContent>
                <TabsContent value="comments">
                  <CommentsPanel taskId={task.id} comments={detail.comments} onRefresh={loadDetail} />
                </TabsContent>
                <TabsContent value="attachments">
                  <AttachmentsPanel taskId={task.id} workspaceId={workspaceId} attachments={detail.attachments} onRefresh={loadDetail} />
                </TabsContent>
                <TabsContent value="history">
                  <HistoryPanel history={detail.history} />
                </TabsContent>
              </>
            )}
          </div>
        </Tabs>

        <ConfirmDialog
          open={confirmDelete}
          onOpenChange={setConfirmDelete}
          title="Excluir tarefa?"
          description={`"${task.title}" será excluída junto com checklist, comentários, anexos e histórico. Esta ação não pode ser desfeita.`}
          confirmLabel="Excluir tarefa"
          onConfirm={async () => {
            const res = await deleteTaskAction(task.id);
            if (!res.ok) {
              toast.error(res.error);
              return false;
            }
            toast.success("Tarefa excluída.");
            onTaskDeleted(task.id);
          }}
        />
      </SheetContent>
    </Sheet>
  );
}
