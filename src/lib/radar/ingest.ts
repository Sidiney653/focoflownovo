import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { classify, detectPlatforms, isOffScopeSourceUrl, isRadarOnScope, matchesKeywords, platformHintFromUrl } from "./topics";
import { fetchFeed, parseFeed } from "./feeds";
import { detectLang, translateToPt } from "./translate";

const KEEP_DAYS = 60;
const MAX_PER_SOURCE = 60;

interface SourceRow {
  id: string;
  workspace_id: string;
  name: string;
  url: string;
  keywords: string[];
}

export interface RefreshSummary {
  sources: number;
  failed: number;
  newItems: number;
}

/** Coleta todas as fontes ativas de um workspace. Deve receber o cliente admin (Service Role). */
export async function refreshWorkspaceRadar(admin: SupabaseClient, workspaceId: string, onlySourceId?: string): Promise<RefreshSummary> {
  let q = admin.from("radar_sources").select("id, workspace_id, name, url, keywords").eq("workspace_id", workspaceId).eq("enabled", true);
  if (onlySourceId) q = q.eq("id", onlySourceId);
  const { data: sources, error } = await q;
  if (error) throw error;

  const cutoff = Date.now() - KEEP_DAYS * 86400000;
  let newItems = 0, failed = 0;

  // Escopo rígido (low ticket + Facebook Ads, nada mais): fonte fora do
  // escopo é removida (os itens dela saem junto) e item antigo fora do
  // escopo é apagado, mesmo que tenha entrado antes da trava apertar.
  const allSources = (sources ?? []) as SourceRow[];
  const offScopeSources = allSources.filter((src) => isOffScopeSourceUrl(src.url));
  if (offScopeSources.length) {
    await admin.from("radar_sources").delete().in("id", offScopeSources.map((src) => src.id));
  }
  const activeSources = allSources.filter((src) => !isOffScopeSourceUrl(src.url));
  if (!onlySourceId) {
    const { data: existing } = await admin
      .from("radar_items")
      .select("id, title, summary, title_original")
      .eq("workspace_id", workspaceId)
      .limit(1000);
    const offIds = ((existing ?? []) as { id: string; title: string; summary: string | null; title_original: string | null }[])
      .filter((i) => !isRadarOnScope(`${i.title} ${i.summary ?? ""} ${i.title_original ?? ""}`))
      .map((i) => i.id);
    for (let i = 0; i < offIds.length; i += 100) {
      await admin.from("radar_items").delete().in("id", offIds.slice(i, i + 100));
    }
  }

  await Promise.all(
    activeSources.map(async (s) => {
      try {
        const items = parseFeed(await fetchFeed(s.url))
          .filter((i) => new Date(i.publishedAt).getTime() >= cutoff)
          .filter((i) => matchesKeywords(`${i.title} ${i.summary ?? ""}`, s.keywords))
          .filter((i) => isRadarOnScope(`${i.title} ${i.summary ?? ""}`))
          .slice(0, MAX_PER_SOURCE);

        if (items.length) {
          const hint = platformHintFromUrl(s.url);
          const rows = items.map((i) => {
            const text = `${i.title} ${i.summary ?? ""}`;
            const found = detectPlatforms(text);
            return {
            workspace_id: s.workspace_id,
            source_id: s.id,
            guid: i.guid,
            title: i.title,
            link: i.link,
            summary: i.summary,
            published_at: i.publishedAt,
            topics: classify(text),
            platforms: found.length ? found : hint ? [hint] : [],
          };
          });
          const { data: inserted, error: upErr } = await admin
            .from("radar_items")
            .upsert(rows, { onConflict: "source_id,guid", ignoreDuplicates: true })
            .select("id");
          if (upErr) throw upErr;
          newItems += inserted?.length ?? 0;
        }
        await admin.from("radar_sources").update({ last_fetched_at: new Date().toISOString(), last_status: "ok", last_error: null, last_item_count: items.length }).eq("id", s.id);
      } catch (e) {
        failed++;
        await admin.from("radar_sources").update({
          last_fetched_at: new Date().toISOString(),
          last_status: "error",
          last_error: (e instanceof Error ? e.message : "Falha desconhecida").slice(0, 300),
        }).eq("id", s.id);
      }
    }),
  );

  await translatePending(admin, workspaceId);

  if (!onlySourceId) {
    await admin.from("radar_items").delete().eq("workspace_id", workspaceId).lt("published_at", new Date(cutoff).toISOString());
    await admin.from("radar_refresh").upsert({ workspace_id: workspaceId, last_run_at: new Date().toISOString() }, { onConflict: "workspace_id", ignoreDuplicates: false });
    await sendDailyDigest(admin, workspaceId);
  }
  return { sources: activeSources.length, failed, newItems };
}

const TRANSLATE_PER_RUN = 25;

/**
 * Traduz para português as notícias em inglês (gratuito, via MyMemory).
 * Processa poucas por vez para respeitar a cota diária; o restante segue nas próximas coletas.
 */
export async function translatePending(admin: SupabaseClient, workspaceId: string) {
  const since = new Date(Date.now() - 3 * 86400000).toISOString();
  const { data } = await admin
    .from("radar_items")
    .select("id, title, summary, lang, translated, published_at")
    .eq("workspace_id", workspaceId)
    .gte("published_at", since)
    .order("published_at", { ascending: false })
    .limit(300);
  const pending = ((data ?? []) as { id: string; title: string; summary: string | null; lang: string | null; translated: boolean | null }[])
    .filter((r) => r.lang == null || (r.lang === "en" && !r.translated));
  const email = process.env.TRANSLATE_EMAIL || null;
  let calls = 0;
  let failures = 0;
  for (const r of pending) {
    const lang = r.lang ?? detectLang(`${r.title} ${r.summary ?? ""}`);
    if (lang !== "en") {
      await admin.from("radar_items").update({ lang }).eq("id", r.id);
      continue;
    }
    if (calls >= TRANSLATE_PER_RUN) {
      if (r.lang == null) await admin.from("radar_items").update({ lang }).eq("id", r.id);
      continue;
    }
    calls++;
    const title = await translateToPt(r.title, email);
    if (!title) {
      await admin.from("radar_items").update({ lang }).eq("id", r.id);
      // 3 falhas seguidas = serviço fora ou cota do dia esgotada: tenta de novo na próxima coleta
      if (++failures >= 3) break;
      continue;
    }
    failures = 0;
    // Resumo só com e-mail configurado (cota diária maior)
    const summary = email && r.summary && r.summary !== r.title ? await translateToPt(r.summary, email) : null;
    await admin.from("radar_items").update({
      lang,
      translated: true,
      title_original: r.title,
      title,
      ...(summary ? { summary_original: r.summary, summary } : {}),
    }).eq("id", r.id);
  }
}

/** Uma notificação por dia para cada membro ativo, quando há novidades nas últimas 24h. */
async function sendDailyDigest(admin: SupabaseClient, workspaceId: string) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }); // yyyy-MM-dd
  const { data: state } = await admin.from("radar_refresh").select("last_digest_date").eq("workspace_id", workspaceId).maybeSingle();
  if (state?.last_digest_date === today) return;

  const since = new Date(Date.now() - 86400000).toISOString();
  const { data: recent } = await admin.from("radar_items").select("title, topics").eq("workspace_id", workspaceId).gte("published_at", since).order("published_at", { ascending: false }).limit(200);
  if (!recent?.length) return;

  const { data: members } = await admin.from("workspace_members").select("user_id").eq("workspace_id", workspaceId).eq("status", "active");
  const alerts = recent.filter((r) => (r.topics as string[]).some((t) => t === "outage" || t === "policy")).length;
  const title = `Radar de Anúncios: ${recent.length} novidade${recent.length > 1 ? "s" : ""} nas últimas 24h${alerts ? ` · ${alerts} alerta${alerts > 1 ? "s" : ""}` : ""}`;
  if (members?.length) {
    await admin.from("notifications").insert(
      members.map((m) => ({ workspace_id: workspaceId, user_id: m.user_id, type: "radar_digest", title, body: recent[0].title.slice(0, 140) })),
    );
  }
  await admin.from("radar_refresh").update({ last_digest_date: today }).eq("workspace_id", workspaceId);
}

export async function refreshAllWorkspaces(admin: SupabaseClient) {
  const { data, error } = await admin.from("radar_sources").select("workspace_id").eq("enabled", true);
  if (error) throw error;
  const ids = [...new Set((data ?? []).map((r) => r.workspace_id as string))];
  const results: Record<string, RefreshSummary | string> = {};
  for (const id of ids) {
    try {
      results[id] = await refreshWorkspaceRadar(admin, id);
    } catch (e) {
      results[id] = e instanceof Error ? e.message : "erro";
    }
  }
  return results;
}
