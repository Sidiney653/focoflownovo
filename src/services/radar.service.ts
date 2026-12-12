import type { SupabaseClient } from "@supabase/supabase-js";
import { isOffScopeSourceUrl, isRadarOnScope } from "@/lib/radar/topics";

export interface RadarItem {
  id: string;
  title: string;
  link: string;
  summary: string | null;
  published_at: string;
  topics: string[];
  platforms: string[];
  source_id: string;
  translated: boolean;
  title_original: string | null;
  read: boolean;
  saved: boolean;
}

export interface RadarSource {
  id: string;
  name: string;
  url: string;
  keywords: string[];
  enabled: boolean;
  last_fetched_at: string | null;
  last_status: "ok" | "error" | null;
  last_error: string | null;
  last_item_count: number;
}

export async function getRadarData(supabase: SupabaseClient, workspaceId: string, userId: string, days = 30) {
  const since = new Date(Date.now() - days * 86400000).toISOString();
  const [items, sources, states, refresh] = await Promise.all([
    supabase.from("radar_items").select("id, title, link, summary, published_at, topics, platforms, source_id, translated, title_original")
      .eq("workspace_id", workspaceId).gte("published_at", since).order("published_at", { ascending: false }).limit(600),
    supabase.from("radar_sources").select("id, name, url, keywords, enabled, last_fetched_at, last_status, last_error, last_item_count")
      .eq("workspace_id", workspaceId).order("created_at"),
    supabase.from("radar_item_states").select("item_id, read_at, saved").eq("user_id", userId),
    supabase.from("radar_refresh").select("last_run_at").eq("workspace_id", workspaceId).maybeSingle(),
  ]);
  const err = items.error ?? sources.error ?? states.error;
  if (err) throw err;

  const st = new Map((states.data ?? []).map((s) => [s.item_id as string, s]));
  // Mesma notícia vinda de fontes diferentes: mantém a primeira (título normalizado)
  const seen = new Set<string>();
  const list: RadarItem[] = [];
  for (const i of items.data ?? []) {
    // Trava de escopo também na leitura: item antigo fora do tema
    // (Google/YouTube/WhatsApp/genérico) nunca aparece na tela.
    if (!isRadarOnScope(`${i.title} ${i.summary ?? ""} ${i.title_original ?? ""}`)) continue;
    const key = (i.title as string).toLowerCase().replace(/\s+-\s+[^-]+$/, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    if (seen.has(key)) continue;
    seen.add(key);
    const s = st.get(i.id as string);
    list.push({ ...(i as Omit<RadarItem, "read" | "saved">), platforms: (i.platforms as string[] | null) ?? [], translated: !!i.translated, read: !!s?.read_at, saved: !!s?.saved });
  }
  return {
    items: list,
    sources: ((sources.data ?? []) as RadarSource[]).filter((src) => !isOffScopeSourceUrl(src.url)),
    lastRunAt: (refresh.data?.last_run_at as string | null) ?? null,
  };
}
