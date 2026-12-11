import type { WorkspaceRole } from "@/types/domain";

/**
 * Matriz de permissões da aplicação (espelho das políticas RLS).
 * Centralizada aqui para facilitar a evolução para permissões personalizadas:
 * basta trocar a origem (papel fixo → permissões salvas no banco).
 */
export const PERMISSIONS = {
  "team.view": ["admin", "manager", "member"],
  "team.manage": ["admin"],
  "team.viewInvitations": ["admin", "manager"],
  "tasks.viewAll": ["admin", "manager"],
  "tasks.assignOthers": ["admin", "manager"],
  "tasks.deleteAny": ["admin", "manager"],
  "workspace.edit": ["admin"],
} as const satisfies Record<string, readonly WorkspaceRole[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: WorkspaceRole, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly WorkspaceRole[]).includes(role);
}

export const ROLE_LABEL: Record<WorkspaceRole, string> = {
  admin: "Administrador",
  manager: "Gestor",
  member: "Membro",
};

export const ROLE_DESCRIPTION: Record<WorkspaceRole, string> = {
  admin: "Acesso total, inclusive equipe e configurações.",
  manager: "Cria e atribui tarefas e acompanha toda a equipe.",
  member: "Vê e atualiza as próprias tarefas.",
};
