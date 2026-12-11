import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { TasksView, type TaskViewMode } from "@/features/tasks/components/tasks-view";
import { SHORTCUTS, type TaskShortcut } from "@/features/tasks/utils/filters";
import { getSessionContext } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { listTasks } from "@/services/tasks.service";
import { listTeamMembers } from "@/services/team.service";

export const metadata: Metadata = { title: "Tarefas" };

const VIEWS: TaskViewMode[] = ["lista", "kanban", "calendario"];
const SHORTCUT_ALIASES: Record<string, TaskShortcut> = { minhas: "mine" };

type SearchParams = Promise<{ view?: string; atalho?: string; tarefa?: string }>;

export default async function TasksPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await getSessionContext();
  const supabase = await createClient();
  const [tasks, members, params] = await Promise.all([
    listTasks(supabase, ctx.workspace.id),
    listTeamMembers(supabase, ctx.workspace.id),
    searchParams,
  ]);

  const view = VIEWS.includes(params.view as TaskViewMode) ? (params.view as TaskViewMode) : "lista";
  const rawShortcut = SHORTCUT_ALIASES[params.atalho ?? ""] ?? params.atalho;
  const shortcut = SHORTCUTS.some((s) => s.value === rawShortcut) ? (rawShortcut as TaskShortcut) : "all";

  return (
    <>
      <PageHeader
        title="Tarefas"
        description={can(ctx.role, "tasks.viewAll") ? "Todas as tarefas da equipe, com responsáveis e prazos." : "Tarefas que você criou, é responsável ou colabora."}
      />
      <TasksView
        initialTasks={tasks}
        members={members}
        workspaceId={ctx.workspace.id}
        currentUserId={ctx.userId}
        role={ctx.role}
        initialView={view}
        initialShortcut={shortcut}
        openTaskId={params.tarefa ?? null}
      />
    </>
  );
}
