import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { META_ACCOUNTS, graphGet, metaToken } from "@/lib/traqueamento/meta";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET /api/meta/diagnostics — Diagnóstico UTM real: lê os anúncios e o
 * creative (url_tags / link) de cada conta e confere os parâmetros UTM. */
const REQUIRED = ["utm_source", "utm_medium", "utm_campaign", "utm_content"];

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: "Sem sessão." }, { status: 401 });
  if (!metaToken()) return NextResponse.json({ ok: false, error: "Meta não conectado (META_ACCESS_TOKEN)." }, { status: 503 });

  const accountsParam = request.nextUrl.searchParams.get("accounts") ?? "todas";
  const accounts = META_ACCOUNTS.filter((a) => accountsParam === "todas" || accountsParam.split(",").includes(a.id));

  const items: Record<string, unknown>[] = [];
  for (const account of accounts) {
    try {
      const ads = await graphGet(`act_${account.id}/ads`, {
        fields: "id,name,status,effective_status,campaign_id,creative{url_tags,object_story_spec}",
        limit: "200",
      });
      for (const ad of (Array.isArray(ads.data) ? ads.data : []) as Record<string, unknown>[]) {
        const creative = (ad.creative ?? {}) as Record<string, unknown>;
        const spec = JSON.stringify(creative.object_story_spec ?? {});
        const haystack = `${String(creative.url_tags ?? "")} ${spec}`.toLowerCase();
        const found = REQUIRED.filter((u) => haystack.includes(u));
        const missing = REQUIRED.filter((u) => !haystack.includes(u));
        items.push({
          accountId: account.id, accountName: account.name, adId: String(ad.id),
          adName: String(ad.name ?? ""), status: String(ad.effective_status ?? ad.status ?? ""),
          campaignId: ad.campaign_id ? String(ad.campaign_id) : null,
          urlTags: typeof creative.url_tags === "string" ? creative.url_tags : null,
          found, missing, ok: missing.length === 0,
        });
      }
    } catch (e) {
      items.push({ accountId: account.id, accountName: account.name, error: e instanceof Error ? e.message : "Erro no Meta", ok: false, found: [], missing: REQUIRED });
    }
  }
  const okCount = items.filter((i) => i.ok).length;
  return NextResponse.json({ ok: true, total: items.length, okCount, problemCount: items.length - okCount, items });
}
