"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import type { ActionResult } from "@/types/actions";
import { toUserMessage } from "@/utils/errors";
import { profileSchema, type ProfileInput } from "./schemas";

export async function updateProfileAction(input: ProfileInput): Promise<ActionResult> {
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Verifique os campos.", fieldErrors: parsed.error.flatten().fieldErrors };
  const ctx = await getSessionContext();
  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ full_name: parsed.data.fullName, job_title: parsed.data.jobTitle || null, phone: parsed.data.phone || null })
    .eq("id", ctx.userId);
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

/** Salva a URL pública do avatar já enviado ao bucket "avatars". */
export async function updateAvatarAction(avatarUrl: string | null): Promise<ActionResult> {
  const ctx = await getSessionContext();
  const expectedPrefix = `${publicEnv.supabaseUrl}/storage/v1/object/public/avatars/${ctx.userId}/`;
  if (avatarUrl !== null && (!z.string().url().safeParse(avatarUrl).success || !avatarUrl.startsWith(expectedPrefix))) {
    return { ok: false, error: "Imagem inválida." };
  }
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ avatar_url: avatarUrl }).eq("id", ctx.userId);
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}
