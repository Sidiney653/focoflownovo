"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, CheckSquare, Columns3, List, Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState } from "@/components/shared/empty-state";
import { cn } from "@/lib/utils";
import { can } from "@/lib/permissions";
import type { Task, TaskStatus, TeamMember, WorkspaceRole } from "@/types/domain";
import { getTaskAction, updateTaskStatusAction } from "../actions";
import { STATUS_META } from "../constants";
import { EMPTY_TASK_FORM, type TaskFormValues } from "../schemas";
import {
  applyTaskView, countActiveFilters, distinctValues, EMPTY_FILTERS, matchesShortcut, SHORTCUTS,
  type TaskFilters, type TaskShortcut, type TaskSort,
} from "../utils/filters";
import { TaskCalendar } from "./task-calendar";
import { TaskDetailSheet } from "./task-detail-sheet";
import { TaskFiltersPopover } from "./task-filters";
import { CreateTaskDialog } from "./task-form-dialog";
import { TaskKanban } from "./task-kanban";
import { TaskList } from "./task-list";
import { TasksContext, type TasksContextValue } from "./tasks-context";

export type TaskViewMode = "lista" | "kanban" | "calendario";

interface TasksViewProps {
  initialTasks: Task[];
  members: TeamMember[];
  workspaceId: string;
  currentUserId: string;
  role: WorkspaceRole;
  initialView: TaskViewMode;
  initialShortcut: TaskShortcut;
  openTaskId: string | null;
}

function updateUrl(params: Record<string, string | null>) {
  const url = new URL(window.location.href);
  for (const [k, v] of Object.entries(params)) {
    if (v === null) url.searchParams.delete(k);
    else url.searchParams.set(k, v);
  }
  window.history.replaceState(null, "", url.toString());
}

export function TasksView({ initialTasks, members, workspaceId, currentUserId, role, initialView, initialShortcut, openTaskId }: TasksViewProps) {
  const [tasks, setTasks] = useState(initialTasks);
  const [view, setView] = useState<TaskViewMode>(initialView);
  const [shortcut, setShortcut] = useState<TaskShortcut>(initialShortcut);
  const [filters, setFilters] = useState<TaskFilters>(EMPTY_FILTERS);
  const [sort, setSort] = useState<TaskSort>("smart");
  const [selectedId, setSelectedId] = useState<string | null>(openTaskId);
  const [create, setCreate] = useState<{ open: boolean; defaults: TaskFormValues }>({ open: false, defaults: EMPTY_TASK_FORM });

  // Dados do servidor são a fonte da verdade após revalidação
  useEffect(() => setTasks(initialTasks), [initialTasks]);

  // Abre tarefa vinda de notificação/busca, mesmo que não esteja carregada
  useEffect(() => {
    if (!openTaskId) return;
    setSelectedId(openTaskId);
    if (!initialTasks.some((t) => t.id === openTaskId)) {
      getTaskAction(openTaskId).then((res) => {
        if (res.ok) setTasks((prev) => (prev.some((t) => t.id === res.data.id) ? prev : [res.data, ...prev]));
        else {
          toast.error(res.error);
          setSelectedId(null);
          updateUrl({ tarefa: null });
        }
      });
    }
  }, [openTaskId, initialTasks]);

  const membersById = useMemo(() => new Map(members.map((m) => [m.userId, m])), [members]);
  const context = useMemo<TasksContextValue>(
    () => ({ workspaceId, currentUserId, role, members, membersById, suggestions: distinctValues(tasks) }),
    [workspaceId, currentUserId, role, members, membersById, tasks],
  );

  const visible = useMemo(() => applyTaskView(tasks, { shortcut, filters, sort, userId: currentUserId }), [tasks, shortcut, filters, sort, currentUserId]);
  const shortcutCounts = useMemo(() => {
    const now = new Date();
    return Object.fromEntries(SHORTCUTS.map((s) => [s.value, tasks.filter((t) => matchesShortcut(t, s.value, currentUserId, now)).length]));
  }, [tasks, currentUserId]);

  const selected = selectedId ? tasks.find((t) => t.id === selectedId) ?? null : null;

  const replaceTask = useCallback((task: Task) => setTasks((prev) => prev.map((t) => (t.id === task.id ? task : t))), []);

  function changeView(v: string) {
    setView(v as TaskViewMode);
    updateUrl({ view: v });
  }

  function changeShortcut(s: TaskShortcut) {
    setShortcut(s);
    updateUrl({ atalho: s === "all" ? null : s });
  }

  function openTask(task: Task) {
    setSelectedId(task.id);
    updateUrl({ tarefa: task.id });
  }

  function closeTask() {
    setSelectedId(null);
    updateUrl({ tarefa: null });
  }

  function openCreate(patch: Partial<TaskFormValues> = {}) {
    // Atalho "Minhas tarefas": já sugere o próprio usuário como responsável
    const assigneeId = shortcut === "mine" ? currentUserId : patch.assigneeId ?? null;
    setCreate({ open: true, defaults: { ...EMPTY_TASK_FORM, assigneeId, ...patch } });
  }

  async function setStatus(task: Task, status: TaskStatus) {
    const previous = task;
    replaceTask({ ...task, status, completed_at: status === "done" ? new Date().toISOString() : null });
    const res = await updateTaskStatusAction(task.id, status);
    if (!res.ok) {
      replaceTask(previous);
      toast.error(res.error);
    } else {
      toast.success(`"${task.title}" → ${STATUS_META[status].label}`);
    }
  }

  const hasActiveFilters = countActiveFilters(filters) > 0 || filters.search.trim() !== "";

  return (
    <TasksContext.Provider value={context}>
      <div className="flex flex-col gap-4">
        {/* Atalhos */}
        <div className="-mx-4 overflow-x-auto px-4 scrollbar-thin sm:mx-0 sm:px-0">
          <div className="flex w-max gap-1.5" role="tablist" aria-label="Atalhos de tarefas">
            {SHORTCUTS.map((s) => (
              <button
                key={s.value}
                role="tab"
                aria-selected={shortcut === s.value}
                onClick={() => changeShortcut(s.value)}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors",
                  shortcut === s.value ? "border-primary/50 bg-primary/10 text-foreground" : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                )}
              >
                {s.label}
                <span className={cn("text-xs tabular-nums", shortcut === s.value ? "text-primary" : "opacity-60", s.value === "overdue" && shortcutCounts.overdue > 0 && "text-destructive")}>
                  {shortcutCounts[s.value]}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Barra de ferramentas */}
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={filters.search}
              onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
              placeholder="Buscar por título ou descrição"
              className="pl-9"
              aria-label="Buscar tarefas"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <TaskFiltersPopover value={filters} onChange={setFilters} />
            {view === "lista" && (
              <Select value={sort} onValueChange={(v) => setSort(v as TaskSort)}>
                <SelectTrigger className="w-[150px]" aria-label="Ordenar"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="smart">Abertas primeiro</SelectItem>
                  <SelectItem value="due">Prazo</SelectItem>
                  <SelectItem value="priority">Prioridade</SelectItem>
                  <SelectItem value="recent">Mais recentes</SelectItem>
                </SelectContent>
              </Select>
            )}
            <Tabs value={view} onValueChange={changeView}>
              <TabsList>
                <TabsTrigger value="lista" aria-label="Lista"><List /><span className="hidden sm:inline">Lista</span></TabsTrigger>
                <TabsTrigger value="kanban" aria-label="Kanban"><Columns3 /><span className="hidden sm:inline">Kanban</span></TabsTrigger>
                <TabsTrigger value="calendario" aria-label="Calendário"><CalendarDays /><span className="hidden sm:inline">Calendário</span></TabsTrigger>
              </TabsList>
            </Tabs>
            <Button onClick={() => openCreate()} className="ml-auto lg:ml-0">
              <Plus /> Nova tarefa
            </Button>
          </div>
        </div>

        {hasActiveFilters && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            {visible.length} resultado(s)
            <Button variant="ghost" size="sm" onClick={() => setFilters(EMPTY_FILTERS)}><X /> Limpar filtros</Button>
          </div>
        )}

        {/* Conteúdo */}
        {tasks.length === 0 ? (
          <EmptyState
            icon={CheckSquare}
            title="Nenhuma tarefa por aqui"
            description={can(role, "tasks.viewAll") ? "Crie a primeira tarefa e atribua a alguém da equipe." : "Crie uma tarefa ou aguarde alguém atribuir uma a você."}
            action={<Button onClick={() => openCreate()}><Plus /> Criar tarefa</Button>}
          />
        ) : view === "kanban" ? (
          <TaskKanban tasks={visible} onOpen={openTask} onMove={setStatus} onCreate={(status) => openCreate({ status })} />
        ) : view === "calendario" ? (
          <TaskCalendar tasks={visible} onOpen={openTask} onCreateOn={(dueDate) => openCreate({ dueDate })} />
        ) : visible.length === 0 ? (
          <EmptyState icon={Search} title="Nenhuma tarefa encontrada" description="Tente outro atalho ou ajuste os filtros." />
        ) : (
          <TaskList tasks={visible} onOpen={openTask} onToggleDone={(t) => setStatus(t, t.status === "done" ? "pending" : "done")} />
        )}
      </div>

      <CreateTaskDialog
        open={create.open}
        onOpenChange={(open) => setCreate((c) => ({ ...c, open }))}
        defaults={create.defaults}
        onCreated={(task) => setTasks((prev) => [task, ...prev.filter((t) => t.id !== task.id)])}
      />
      <TaskDetailSheet
        task={selected}
        onClose={closeTask}
        onTaskChange={replaceTask}
        onTaskDeleted={(id) => {
          setTasks((prev) => prev.filter((t) => t.id !== id));
          closeTask();
        }}
      />
    </TasksContext.Provider>
  );
}
