import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Profile, WorkspaceMembership, WorkspaceRole } from "@/types/domain";

export const WORKSPACE_COOKIE = "ff_workspace";

export interface SessionContext {
  userId: string;
  profile: Profile;
  workspace: { id: string; name: string };
  role: WorkspaceRole;
  memberships: WorkspaceMembership[];
}

interface MembershipRow {
  role: WorkspaceRole;
  workspace: { id: string; name: string } | null;
}

/**
 * Carrega usuário, perfil e workspace atual (memoizado por requisição).
 * Redireciona para /login se não houver sessão.
 */
export const getSessionContext = cache(async (): Promise<SessionContext> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [profileRes, membershipsRes] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).single(),
    supabase
      .from("workspace_members")
      .select("role, workspace:workspaces(id, name)")
      .eq("user_id", user.id)
      .eq("status", "active")
      .order("created_at"),
  ]);

  const memberships = ((membershipsRes.data ?? []) as unknown as MembershipRow[])
    .filter((m): m is { role: WorkspaceRole; workspace: { id: string; name: string } } => m.workspace !== null)
    .map((m) => ({ role: m.role, workspace: m.workspace }));

  if (!profileRes.data || memberships.length === 0) redirect("/sem-acesso");

  const preferred = (await cookies()).get(WORKSPACE_COOKIE)?.value;
  const current = memberships.find((m) => m.workspace.id === preferred) ?? memberships[0];

  return {
    userId: user.id,
    profile: profileRes.data as Profile,
    workspace: current.workspace,
    role: current.role,
    memberships,
  };
});
