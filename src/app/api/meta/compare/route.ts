import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { graphGet, metaToken, timeRangeParam } from "@/lib/traqueamento/meta";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET /api/meta/compare?ids=1,2&level=campaign&period=7d&granularity=dia|hora
 * Série temporal por item p/ gráfico comparativo (insights time_increment
 * ou breakdown por hora do anunciante). */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: "Sem sessão." }, { status: 401 });
  if (!metaToken()) return NextResponse.json({ ok: false, error: "Meta não conectado (META_ACCESS_TOKEN)." }, { status: 503 });

  const q = request.nextUrl.searchParams;
  const ids = (q.get("ids") ?? "").split(",").filter((i) => /^\d{5,30}$/.test(i)).slice(0, 10);
  const period = q.get("period") ?? "7d";
  const granularity = q.get("granularity") === "hora" ? "hora" : "dia";
  if (ids.length < 2) return NextResponse.json({ ok: false, error: "Selecione pelo menos 2 itens." }, { status: 400 });

  const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const series: Record<string, unknown>[] = [];
  for (const id of ids) {
    try {
      const params: Record<string, string> = {
        fields: "spend,impressions,inline_link_clicks,inline_link_click_ctr,actions",
        ...timeRangeParam(period === "personalizado" ? "7d" : period, q.get("from"), q.get("to")),
        limit: "500",
      };
      if (granularity === "hora") params.breakdowns = "hourly_stats_aggregated_by_advertiser_time_zone";
      else params.time_increment = "1";
      const json = await graphGet(`${id}/insights`, params);
      const points = (Array.isArray(json.data) ? json.data : []).map((d) => {
        const r = d as Record<string, unknown>;
        const actions = Array.isArray(r.actions) ? (r.actions as Record<string, unknown>[]) : [];
        const pv = actions.filter((a) => a.action_type === "landing_page_view").reduce((a, x) => a + num(x.value), 0);
        return {
          label: granularity === "hora"
            ? String(r.hourly_stats_aggregated_by_advertiser_time_zone ?? "").slice(0, 5)
            : String(r.date_start ?? ""),
          spend: num(r.spend), impressions: num(r.impressions), clicks: num(r.inline_link_clicks),
          ctr: num(r.inline_link_click_ctr), pageViews: pv,
        };
      });
      series.push({ id, points });
    } catch (e) {
      series.push({ id, points: [], error: e instanceof Error ? e.message : "Erro no Meta" });
    }
  }
  return NextResponse.json({ ok: true, granularity, series });
}
