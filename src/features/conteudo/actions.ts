"use server";

import { revalidatePath } from "next/cache";
import { getSessionContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getContentItem, getContentType } from "@/services/content.service";
import type { ActionResult } from "@/types/actions";
import { toUserMessage } from "@/utils/errors";
import {
  contentItemFormSchema, contentItemIdSchema, contentItemStatusSchema,
  contentTypeFormSchema, contentTypeIdSchema,
  type ContentItemFormValues, type ContentTypeFormValues,
} from "./schemas";

function revalidateContent() {
  revalidatePath("/conteudo");
}

function invalid(message = "Dados inválidos."): ActionResult<never> {
  return { ok: false, error: message };
}

// ---------------------------------------------------------------------------
// Tipos de conteúdo
// ---------------------------------------------------------------------------

export async function createContentTypeAction(input: ContentTypeFormValues): Promise<ActionResult> {
  const parsed = contentTypeFormSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Verifique os campos.", fieldErrors: parsed.error.flatten().fieldErrors };

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const { error } = await supabase.from("content_types").insert({
    workspace_id: ctx.workspace.id,
    created_by: ctx.userId,
    name: parsed.data.name,
  });
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateContent();
  return { ok: true, data: undefined };
}

export async function updateContentTypeAction(input: ContentTypeFormValues & { contentTypeId: string }): Promise<ActionResult> {
  const parsed = contentTypeFormSchema.safeParse(input);
  const idParsed = contentTypeIdSchema.safeParse({ contentTypeId: input.contentTypeId });
  if (!parsed.success || !idParsed.success) return invalid();
  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getContentType(supabase, idParsed.data.contentTypeId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Tipo não encontrado.");
  const { error } = await supabase.from("content_types").update({ name: parsed.data.name }).eq("id", idParsed.data.contentTypeId);
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateContent();
  return { ok: true, data: undefined };
}

export async function deleteContentTypeAction(contentTypeId: string): Promise<ActionResult> {
  const parsed = contentTypeIdSchema.safeParse({ contentTypeId });
  if (!parsed.success) return invalid();

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getContentType(supabase, parsed.data.contentTypeId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Tipo não encontrado.");

  const { error } = await supabase.from("content_types").delete().eq("id", parsed.data.contentTypeId);
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateContent();
  return { ok: true, data: undefined };
}

// ---------------------------------------------------------------------------
// Itens de conteúdo (programação)
// ---------------------------------------------------------------------------

function toPublishAt(value: string | null | undefined): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export async function createContentItemAction(input: ContentItemFormValues): Promise<ActionResult> {
  const parsed = contentItemFormSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Verifique os campos.", fieldErrors: parsed.error.flatten().fieldErrors };

  const ctx = await getSessionContext();
  const supabase = await createClient();
  if (parsed.data.contentTypeId) {
    const type = await getContentType(supabase, parsed.data.contentTypeId);
    if (!type || type.workspace_id !== ctx.workspace.id) return invalid("Tipo de conteúdo não encontrado.");
  }
  const { error } = await supabase.from("content_items").insert({
    workspace_id: ctx.workspace.id,
    created_by: ctx.userId,
    title: parsed.data.title,
    platform: parsed.data.platform,
    content_type_id: parsed.data.contentTypeId ?? null,
    format: parsed.data.format || null,
    status: parsed.data.status,
    publish_at: toPublishAt(parsed.data.publishAt),
    description: parsed.data.description || null,
  });
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateContent();
  return { ok: true, data: undefined };
}

export async function updateContentItemAction(input: ContentItemFormValues & { contentItemId: string }): Promise<ActionResult> {
  const parsed = contentItemFormSchema.safeParse(input);
  const idParsed = contentItemIdSchema.safeParse({ contentItemId: input.contentItemId });
  if (!parsed.success || !idParsed.success) return invalid();
  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getContentItem(supabase, idParsed.data.contentItemId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Conteúdo não encontrado.");
  if (parsed.data.contentTypeId) {
    const type = await getContentType(supabase, parsed.data.contentTypeId);
    if (!type || type.workspace_id !== ctx.workspace.id) return invalid("Tipo de conteúdo não encontrado.");
  }
  const { error } = await supabase.from("content_items").update({
    title: parsed.data.title,
    platform: parsed.data.platform,
    content_type_id: parsed.data.contentTypeId ?? null,
    format: parsed.data.format || null,
    status: parsed.data.status,
    publish_at: toPublishAt(parsed.data.publishAt),
    description: parsed.data.description || null,
  }).eq("id", idParsed.data.contentItemId);
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateContent();
  return { ok: true, data: undefined };
}

export async function updateContentItemStatusAction(input: { contentItemId: string; status: ContentItemFormValues["status"] }): Promise<ActionResult> {
  const parsed = contentItemStatusSchema.safeParse(input);
  if (!parsed.success) return invalid();

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getContentItem(supabase, parsed.data.contentItemId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Conteúdo não encontrado.");

  const { error } = await supabase.from("content_items").update({ status: parsed.data.status }).eq("id", parsed.data.contentItemId);
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateContent();
  return { ok: true, data: undefined };
}

export async function deleteContentItemAction(contentItemId: string): Promise<ActionResult> {
  const parsed = contentItemIdSchema.safeParse({ contentItemId });
  if (!parsed.success) return invalid();

  const ctx = await getSessionContext();
  const supabase = await createClient();
  const current = await getContentItem(supabase, parsed.data.contentItemId);
  if (!current || current.workspace_id !== ctx.workspace.id) return invalid("Conteúdo não encontrado.");

  const { error } = await supabase.from("content_items").delete().eq("id", parsed.data.contentItemId);
  if (error) return { ok: false, error: toUserMessage(error) };
  revalidateContent();
  return { ok: true, data: undefined };
}
