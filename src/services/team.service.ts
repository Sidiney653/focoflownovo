import type { SupabaseClient } from "@supabase/supabase-js";
import type { Invitation, MemberStatus, TeamMember, WorkspaceRole } from "@/types/domain";

interface MemberRow {
  id: string;
  user_id: string;
  role: WorkspaceRole;
  job_title: string | null;
  phone: string | null;
  status: MemberStatus;
  joined_at: string;
  profile: {
    full_name: string;
    email: string;
    avatar_url: string | null;
    job_title: string | null;
    phone: string | null;
  } | null;
}

const ROLE_ORDER: Record<WorkspaceRole, number> = { admin: 0, manager: 1, member: 2 };

export async function listTeamMembers(supabase: SupabaseClient, workspaceId: string): Promise<TeamMember[]> {
  const { data, error } = await supabase
    .from("workspace_members")
    .select("id, user_id, role, job_title, phone, status, joined_at, profile:profiles(full_name, email, avatar_url, job_title, phone)")
    .eq("workspace_id", workspaceId);
  if (error) throw error;

  return ((data ?? []) as unknown as MemberRow[])
    .map((r) => ({
      membershipId: r.id,
      userId: r.user_id,
      fullName: r.profile?.full_name || r.profile?.email || "Usuário",
      email: r.profile?.email ?? "",
      avatarUrl: r.profile?.avatar_url ?? null,
      jobTitle: r.job_title ?? r.profile?.job_title ?? null,
      phone: r.phone ?? r.profile?.phone ?? null,
      role: r.role,
      status: r.status,
      joinedAt: r.joined_at,
    }))
    .sort((a, b) =>
      a.status !== b.status
        ? a.status === "active" ? -1 : 1
        : ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.fullName.localeCompare(b.fullName, "pt-BR"),
    );
}

export async function listPendingInvitations(supabase: SupabaseClient, workspaceId: string): Promise<Invitation[]> {
  const { data, error } = await supabase
    .from("workspace_invitations")
    .select("id, email, full_name, role, job_title, phone, created_at")
    .eq("workspace_id", workspaceId)
    .eq("status", "pending")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Invitation[];
}
