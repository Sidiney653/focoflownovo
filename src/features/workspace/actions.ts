"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSessionContext, WORKSPACE_COOKIE } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import type { ActionResult } from "@/types/actions";
import { toUserMessage } from "@/utils/errors";

export async function switchWorkspaceAction(workspaceId: string): Promise<ActionResult> {
  const ctx = await getSessionContext();
  if (!ctx.memberships.some((m) => m.workspace.id === workspaceId)) {
    return { ok: false, error: "Você não participa deste workspace." };
  }
  (await cookies()).set(WORKSPACE_COOKIE, workspaceId, { path: "/", httpOnly: true, sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

const renameSchema = z.object({ name: z.string().trim().min(2, "Mínimo de 2 caracteres.").max(80) });

export async function renameWorkspaceAction(input: { name: string }): Promise<ActionResult> {
  const parsed = renameSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Nome inválido." };
  const ctx = await getSessionContext();
  if (!can(ctx.role, "workspace.edit")) return { ok: false, error: "Apenas administradores podem renomear o workspace." };

  const supabase = await createClient();
  const { error } = await supabase.from("workspaces").update({ name: parsed.data.name }).eq("id", ctx.workspace.id);
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}
