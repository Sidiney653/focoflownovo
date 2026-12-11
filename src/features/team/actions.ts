"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import type { ActionResult } from "@/types/actions";
import { toUserMessage } from "@/utils/errors";
import { inviteMemberSchema, updateMemberSchema, type InviteMemberInput, type UpdateMemberInput } from "./schemas";

type InviteOutcome = "added" | "invited" | "already_member";

export async function inviteMemberAction(input: InviteMemberInput): Promise<ActionResult<{ outcome: InviteOutcome; emailSent: boolean }>> {
  const parsed = inviteMemberSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Verifique os campos.", fieldErrors: parsed.error.flatten().fieldErrors };

  const ctx = await getSessionContext();
  if (!can(ctx.role, "team.manage")) return { ok: false, error: "Apenas administradores podem adicionar membros." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("invite_member", {
    _workspace: ctx.workspace.id,
    _email: parsed.data.email,
    _full_name: parsed.data.fullName,
    _role: parsed.data.role,
    _job_title: parsed.data.jobTitle,
    _phone: parsed.data.phone,
  });
  if (error) return { ok: false, error: toUserMessage(error) };

  const outcome = data as InviteOutcome;
  let emailSent = false;

  // E-mail de convite é opcional: depende da Service Role Key (somente servidor).
  if (outcome === "invited") {
    const admin = createAdminClient();
    if (admin) {
      const { error: mailError } = await admin.auth.admin.inviteUserByEmail(parsed.data.email, {
        data: { full_name: parsed.data.fullName },
        redirectTo: `${publicEnv.siteUrl}/auth/callback?next=/reset-password`,
      });
      emailSent = !mailError;
    }
  }

  revalidatePath("/equipe");
  return { ok: true, data: { outcome, emailSent } };
}

export async function updateMemberAction(input: UpdateMemberInput): Promise<ActionResult> {
  const parsed = updateMemberSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Verifique os campos.", fieldErrors: parsed.error.flatten().fieldErrors };

  const ctx = await getSessionContext();
  if (!can(ctx.role, "team.manage")) return { ok: false, error: "Apenas administradores podem editar membros." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workspace_members")
    .update({
      role: parsed.data.role,
      job_title: parsed.data.jobTitle,
      phone: parsed.data.phone,
      status: parsed.data.status,
      joined_at: parsed.data.joinedAt,
    })
    .eq("id", parsed.data.membershipId)
    .eq("workspace_id", ctx.workspace.id)
    .select("id");
  if (error) return { ok: false, error: toUserMessage(error) };
  if (!data?.length) return { ok: false, error: "Membro não encontrado." };

  revalidatePath("/equipe");
  revalidatePath("/tarefas");
  return { ok: true, data: undefined };
}

export async function removeMemberAction(membershipId: string): Promise<ActionResult> {
  if (!z.string().uuid().safeParse(membershipId).success) return { ok: false, error: "Membro inválido." };
  const ctx = await getSessionContext();
  if (!can(ctx.role, "team.manage")) return { ok: false, error: "Apenas administradores podem remover membros." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workspace_members")
    .delete()
    .eq("id", membershipId)
    .eq("workspace_id", ctx.workspace.id)
    .select("id");
  if (error) return { ok: false, error: toUserMessage(error) };
  if (!data?.length) return { ok: false, error: "Membro não encontrado." };

  revalidatePath("/equipe");
  revalidatePath("/tarefas");
  return { ok: true, data: undefined };
}

export async function revokeInvitationAction(invitationId: string): Promise<ActionResult> {
  if (!z.string().uuid().safeParse(invitationId).success) return { ok: false, error: "Convite inválido." };
  const ctx = await getSessionContext();
  if (!can(ctx.role, "team.manage")) return { ok: false, error: "Apenas administradores podem cancelar convites." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("workspace_invitations")
    .update({ status: "revoked" })
    .eq("id", invitationId)
    .eq("workspace_id", ctx.workspace.id);
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidatePath("/equipe");
  return { ok: true, data: undefined };
}
