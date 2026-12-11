"use client";

import { createContext, useContext } from "react";
import type { TeamMember, WorkspaceRole } from "@/types/domain";

export interface TasksContextValue {
  workspaceId: string;
  currentUserId: string;
  role: WorkspaceRole;
  members: TeamMember[];
  membersById: Map<string, TeamMember>;
  suggestions: { projects: string[]; categories: string[]; tags: string[] };
}

export const TasksContext = createContext<TasksContextValue | null>(null);

export function useTasksContext() {
  const ctx = useContext(TasksContext);
  if (!ctx) throw new Error("useTasksContext deve ser usado dentro de TasksContext");
  return ctx;
}
