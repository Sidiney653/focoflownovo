import { addDays, endOfWeek, startOfWeek } from "date-fns";
import type { Task, TaskPriority, TaskStatus } from "@/types/domain";
import { toDateKey } from "@/utils/date";
import { PRIORITY_META } from "../constants";

export type TaskShortcut = "all" | "mine" | "today" | "week" | "overdue" | "unassigned" | "done";
export type TaskSort = "smart" | "due" | "priority" | "recent";

export const SHORTCUTS: { value: TaskShortcut; label: string }[] = [
  { value: "all", label: "Todas" },
  { value: "mine", label: "Minhas tarefas" },
  { value: "today", label: "Hoje" },
  { value: "week", label: "Esta semana" },
  { value: "overdue", label: "Atrasadas" },
  { value: "unassigned", label: "Sem responsável" },
  { value: "done", label: "Concluídas" },
];

export interface TaskFilters {
  search: string;
  assigneeId: string; // "" = todos, "none" = sem responsável
  status: TaskStatus | "";
  priority: TaskPriority | "";
  dateFrom: string;
  dateTo: string;
  category: string;
  project: string;
  tag: string;
}

export const EMPTY_FILTERS: TaskFilters = {
  search: "",
  assigneeId: "",
  status: "",
  priority: "",
  dateFrom: "",
  dateTo: "",
  category: "",
  project: "",
  tag: "",
};

export function countActiveFilters(f: TaskFilters): number {
  return (Object.keys(f) as (keyof TaskFilters)[]).filter((k) => k !== "search" && f[k] !== "").length;
}

export function isOpen(t: Pick<Task, "status">) {
  return t.status !== "done" && t.status !== "cancelled";
}

export function isOverdue(t: Pick<Task, "status" | "due_date">, today: string) {
  return isOpen(t) && !!t.due_date && t.due_date < today;
}

export function involvesUser(t: Pick<Task, "assignee_id" | "collaborator_ids">, userId: string) {
  return t.assignee_id === userId || t.collaborator_ids.includes(userId);
}

export function matchesShortcut(t: Task, shortcut: TaskShortcut, userId: string, now: Date): boolean {
  const today = toDateKey(now);
  switch (shortcut) {
    case "all":
      return true;
    case "mine":
      return involvesUser(t, userId);
    case "today":
      return t.due_date === today;
    case "week": {
      const start = toDateKey(startOfWeek(now, { weekStartsOn: 1 }));
      const end = toDateKey(endOfWeek(now, { weekStartsOn: 1 }));
      return !!t.due_date && t.due_date >= start && t.due_date <= end;
    }
    case "overdue":
      return isOverdue(t, today);
    case "unassigned":
      return t.assignee_id === null;
    case "done":
      return t.status === "done";
  }
}

export function matchesFilters(t: Task, f: TaskFilters): boolean {
  const q = f.search.trim().toLowerCase();
  if (q && !t.title.toLowerCase().includes(q) && !(t.description ?? "").toLowerCase().includes(q)) return false;
  if (f.assigneeId === "none" && t.assignee_id !== null) return false;
  if (f.assigneeId && f.assigneeId !== "none" && t.assignee_id !== f.assigneeId) return false;
  if (f.status && t.status !== f.status) return false;
  if (f.priority && t.priority !== f.priority) return false;
  if (f.dateFrom && (!t.due_date || t.due_date < f.dateFrom)) return false;
  if (f.dateTo && (!t.due_date || t.due_date > f.dateTo)) return false;
  if (f.category && (t.category ?? "").toLowerCase() !== f.category.toLowerCase()) return false;
  if (f.project && (t.project ?? "").toLowerCase() !== f.project.toLowerCase()) return false;
  if (f.tag && !t.tags.includes(f.tag.toLowerCase())) return false;
  return true;
}

function compareDue(a: Task, b: Task) {
  if (a.due_date === b.due_date) return (a.due_time ?? "99").localeCompare(b.due_time ?? "99");
  if (!a.due_date) return 1;
  if (!b.due_date) return -1;
  return a.due_date.localeCompare(b.due_date);
}

const byPriority = (a: Task, b: Task) => PRIORITY_META[b.priority].rank - PRIORITY_META[a.priority].rank;

export function sortTasks(tasks: Task[], sort: TaskSort): Task[] {
  const list = [...tasks];
  switch (sort) {
    case "due":
      return list.sort((a, b) => compareDue(a, b) || byPriority(a, b));
    case "priority":
      return list.sort((a, b) => byPriority(a, b) || compareDue(a, b));
    case "recent":
      return list.sort((a, b) => b.created_at.localeCompare(a.created_at));
    case "smart":
      // Abertas primeiro; depois prazo e prioridade
      return list.sort((a, b) => Number(!isOpen(a)) - Number(!isOpen(b)) || compareDue(a, b) || byPriority(a, b));
  }
}

export function applyTaskView(tasks: Task[], opts: { shortcut: TaskShortcut; filters: TaskFilters; sort: TaskSort; userId: string; now?: Date }) {
  const now = opts.now ?? new Date();
  return sortTasks(
    tasks.filter((t) => matchesShortcut(t, opts.shortcut, opts.userId, now) && matchesFilters(t, opts.filters)),
    opts.sort,
  );
}

/** Prioridades do dia: abertas, atrasadas ou vencendo até amanhã, ou urgentes/altas. */
export function todayPriorities(tasks: Task[], now = new Date(), limit = 6): Task[] {
  const today = toDateKey(now);
  const tomorrow = toDateKey(addDays(now, 1));
  return tasks
    .filter((t) => isOpen(t) && ((t.due_date && t.due_date <= tomorrow) || t.priority === "urgent" || t.priority === "high"))
    .sort((a, b) => Number(isOverdue(b, today)) - Number(isOverdue(a, today)) || byPriority(a, b) || compareDue(a, b))
    .slice(0, limit);
}

export function distinctValues(tasks: Task[]) {
  const projects = new Set<string>();
  const categories = new Set<string>();
  const tags = new Set<string>();
  for (const t of tasks) {
    if (t.project) projects.add(t.project);
    if (t.category) categories.add(t.category);
    t.tags.forEach((tag) => tags.add(tag));
  }
  const sort = (s: Set<string>) => [...s].sort((a, b) => a.localeCompare(b, "pt-BR"));
  return { projects: sort(projects), categories: sort(categories), tags: sort(tags) };
}
