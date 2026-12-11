import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { TeamView } from "@/features/team/components/team-view";
import { getSessionContext } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { listPendingInvitations, listTeamMembers } from "@/services/team.service";

export const metadata: Metadata = { title: "Equipe" };

export default async function TeamPage({ searchParams }: { searchParams: Promise<{ busca?: string }> }) {
  const ctx = await getSessionContext();
  const supabase = await createClient();
  const [members, invitations] = await Promise.all([
    listTeamMembers(supabase, ctx.workspace.id),
    can(ctx.role, "team.viewInvitations") ? listPendingInvitations(supabase, ctx.workspace.id) : Promise.resolve([]),
  ]);
  const { busca } = await searchParams;

  return (
    <>
      <PageHeader title="Equipe" description={`Pessoas com acesso ao workspace ${ctx.workspace.name}.`} />
      <TeamView members={members} invitations={invitations} role={ctx.role} currentUserId={ctx.userId} initialSearch={busca ?? ""} />
    </>
  );
}
