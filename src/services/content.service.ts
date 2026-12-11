import type { SupabaseClient } from "@supabase/supabase-js";

// Tipos de conteúdo: tabela public.content_types (migration 0014).
// Conteúdos: tabela public.content_items (migration 0003) — platform é
// o enum content_platform (instagram/facebook/tiktok/youtube/linkedin/
// other), format é o nome livre do formato, content_type_id (0014)
// aponta para o tipo cadastrado quando houver.

export interface ContentType {
  id: string;
  workspace_id: string;
  name: string;
  createdAt: string;
}

export type ContentPlatform = "instagram" | "facebook" | "tiktok" | "youtube" | "linkedin" | "other";
export type ContentStatus = "idea" | "production" | "review" | "approved" | "published";

export interface ContentItem {
  id: string;
  workspace_id: string;
  title: string;
  platform: ContentPlatform;
  format: string | null;
  contentTypeId: string | null;
  contentTypeName: string | null;
  status: ContentStatus;
  publishAt: string | null; // ISO
  description: string | null;
  createdAt: string;
}

const TYPE_SELECT = "id, workspace_id, name, created_at";
const ITEM_SELECT =
  "id, workspace_id, title, platform, format, content_type_id, status, publish_at, description, created_at, content_types(name)";

type TypeRow = { id: string; workspace_id: string; name: string; created_at: string };

type ItemRow = {
  id: string;
  workspace_id: string;
  title: string;
  platform: ContentPlatform;
  format: string | null;
  content_type_id: string | null;
  status: ContentStatus;
  publish_at: string | null;
  description: string | null;
  created_at: string;
  content_types: { name: string } | null;
};

export function mapContentTypeRow(row: TypeRow): ContentType {
  return { id: row.id, workspace_id: row.workspace_id, name: row.name, createdAt: row.created_at };
}

export function mapContentItemRow(row: ItemRow): ContentItem {
  return {
    id: row.id,
    workspace_id: row.workspace_id,
    title: row.title,
    platform: row.platform,
    format: row.format,
    contentTypeId: row.content_type_id,
    contentTypeName: row.content_types?.name ?? null,
    status: row.status,
    publishAt: row.publish_at,
    description: row.description,
    createdAt: row.created_at,
  };
}

export async function listContentTypes(supabase: SupabaseClient, workspaceId: string): Promise<ContentType[]> {
  const { data, error } = await supabase
    .from("content_types")
    .select(TYPE_SELECT)
    .eq("workspace_id", workspaceId)
    .order("name");
  if (error) throw error;
  return ((data ?? []) as unknown as TypeRow[]).map(mapContentTypeRow);
}

export async function listContentItems(supabase: SupabaseClient, workspaceId: string): Promise<ContentItem[]> {
  const { data, error } = await supabase
    .from("content_items")
    .select(ITEM_SELECT)
    .eq("workspace_id", workspaceId)
    .order("publish_at", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return ((data ?? []) as unknown as ItemRow[]).map(mapContentItemRow);
}

export async function getContentItem(supabase: SupabaseClient, itemId: string): Promise<ContentItem | null> {
  const { data, error } = await supabase.from("content_items").select(ITEM_SELECT).eq("id", itemId).maybeSingle();
  if (error) throw error;
  return data ? mapContentItemRow(data as unknown as ItemRow) : null;
}

export async function getContentType(supabase: SupabaseClient, typeId: string): Promise<ContentType | null> {
  const { data, error } = await supabase.from("content_types").select(TYPE_SELECT).eq("id", typeId).maybeSingle();
  if (error) throw error;
  return data ? mapContentTypeRow(data as unknown as TypeRow) : null;
}
