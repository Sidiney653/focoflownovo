"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isSafeFeedUrl } from "@/lib/radar/feeds";
import { refreshWorkspaceRadar, type RefreshSummary } from "@/lib/radar/ingest";
import type { ActionResult } from "@/types/actions";
import { toUserMessage } from "@/utils/errors";

const AUTO_INTERVAL_MS = 10 * 60 * 1000; // coleta automática no máximo a cada 10 min
const MANUAL_INTERVAL_MS = 60 * 1000; // botão "Atualizar agora": no máximo 1x por minuto


export async function refreshRadarAction(opts: { manual?: boolean } = {}): Promise<ActionResult<RefreshSummary | { skipped: true }>> {
  const ctx = await getSessionContext();
  const admin = createAdminClient();
  if (!admin) return { ok: false, error: "O Radar precisa da variável SUPABASE_SERVICE_ROLE_KEY configurada no servidor (veja o README)." };

  const { data: state } = await admin.from("radar_refresh").select("last_run_at").eq("workspace_id", ctx.workspace.id).maybeSingle();
  const last = state?.last_run_at ? new Date(state.last_run_at as string).getTime() : 0;
  if (Date.now() - last < (opts.manual ? MANUAL_INTERVAL_MS : AUTO_INTERVAL_MS)) return { ok: true, data: { skipped: true } };

  try {
    const summary = await refreshWorkspaceRadar(admin, ctx.workspace.id);
    revalidatePath("/radar");
    return { ok: true, data: summary };
  } catch (e) {
    return { ok: false, error: toUserMessage(e, "Não foi possível atualizar as notícias.") };
  }
}

const ids = z.array(z.string().uuid()).min(1).max(600);

export async function markRadarReadAction(itemIds: string[], read = true): Promise<ActionResult> {
  if (!ids.safeParse(itemIds).success) return { ok: false, error: "Itens inválidos." };
  const ctx = await getSessionContext();
  const supabase = await createClient();
  const { error } = read
    ? await supabase.from("radar_item_states").upsert(itemIds.map((item_id) => ({ user_id: ctx.userId, item_id, read_at: new Date().toISOString() })), { onConflict: "user_id,item_id" })
    : await supabase.from("radar_item_states").update({ read_at: null }).eq("user_id", ctx.userId).in("item_id", itemIds);
  if (error) return { ok: false, error: toUserMessage(error) };
  return { ok: true, data: undefined };
}

export async function toggleRadarSavedAction(itemId: string, saved: boolean): Promise<ActionResult> {
  if (!z.string().uuid().safeParse(itemId).success) return { ok: false, error: "Item inválido." };
  const ctx = await getSessionContext();
  const supabase = await createClient();
  const { data: existing } = await supabase.from("radar_item_states").select("item_id").eq("user_id", ctx.userId).eq("item_id", itemId).maybeSingle();
  const { error } = existing
    ? await supabase.from("radar_item_states").update({ saved }).eq("user_id", ctx.userId).eq("item_id", itemId)
    : await supabase.from("radar_item_states").insert({ user_id: ctx.userId, item_id: itemId, saved });
  if (error) return { ok: false, error: toUserMessage(error) };
  return { ok: true, data: undefined };
}

const sourceSchema = z.object({
  name: z.string().trim().min(2, "Informe um nome.").max(80),
  url: z.string().trim().url("URL inválida.").refine(isSafeFeedUrl, "Use um endereço público http(s)."),
  keywords: z.array(z.string().trim().min(1).max(40)).max(30),
});

export async function addRadarSourceAction(input: z.input<typeof sourceSchema>): Promise<ActionResult<{ status: string }>> {
  const parsed = sourceSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Verifique os campos." };
  const ctx = await getSessionContext();
  if (!can(ctx.role, "workspace.edit")) return { ok: false, error: "Apenas administradores gerenciam as fontes." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("radar_sources")
    .insert({ workspace_id: ctx.workspace.id, name: parsed.data.name, url: parsed.data.url, keywords: parsed.data.keywords.map((k) => k.toLowerCase()) })
    .select("id").single();
  if (error) return { ok: false, error: toUserMessage(error) };

  // Testa a fonte na hora
  const admin = createAdminClient();
  let status = "Fonte salva.";
  if (admin) {
    await refreshWorkspaceRadar(admin, ctx.workspace.id, data.id);
    const { data: s } = await admin.from("radar_sources").select("last_status, last_error, last_item_count").eq("id", data.id).single();
    status = s?.last_status === "ok" ? `Fonte funcionando: ${s.last_item_count} notícia(s) relevante(s).` : `Fonte salva, mas com erro: ${s?.last_error ?? "desconhecido"}`;
  }
  revalidatePath("/radar");
  return { ok: true, data: { status } };
}

export async function updateRadarSourceAction(id: string, patch: { enabled?: boolean; keywords?: string[] }): Promise<ActionResult> {
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "Fonte inválida." };
  const ctx = await getSessionContext();
  if (!can(ctx.role, "workspace.edit")) return { ok: false, error: "Apenas administradores gerenciam as fontes." };
  const update: { enabled?: boolean; keywords?: string[] } = {};
  if (patch.enabled !== undefined) update.enabled = patch.enabled;
  if (patch.keywords) update.keywords = patch.keywords.map((k) => k.trim().toLowerCase()).filter(Boolean).slice(0, 30);
  const supabase = await createClient();
  const { error } = await supabase.from("radar_sources").update(update).eq("id", id).eq("workspace_id", ctx.workspace.id);
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidatePath("/radar");
  return { ok: true, data: undefined };
}

export async function deleteRadarSourceAction(id: string): Promise<ActionResult> {
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "Fonte inválida." };
  const ctx = await getSessionContext();
  if (!can(ctx.role, "workspace.edit")) return { ok: false, error: "Apenas administradores gerenciam as fontes." };
  const supabase = await createClient();
  const { error } = await supabase.from("radar_sources").delete().eq("id", id).eq("workspace_id", ctx.workspace.id);
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidatePath("/radar");
  return { ok: true, data: undefined };
}
