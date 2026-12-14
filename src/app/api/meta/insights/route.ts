import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { APPROVED_EVENTS, IC_EVENTS } from "@/lib/traqueamento/hotmart";
import {
  LEVELS, META_ACCOUNTS, META_TAX_RATE, blank, fetchMetaRows, metaToken,
  type InsightRow, type MetaLevel,
} from "@/lib/traqueamento/meta";
import { COTACAO_USD_BRL } from "@/lib/trafego/seed-mes-2026-12";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/meta/insights?level=account|campaign|adset|ad&period=hoje|ontem|7d|30d
 *   &account=<id|todas>&product=<nome|todos>&status=ativo|todos&name=<busca>
 * Com META_ACCESS_TOKEN: dados ao vivo do Meta + merge Hotmart (IC,
 * vendas, pendentes, faturamento por utm_campaign/medium/content).
 * Sem token: fallback honesto dos dados gravados (traffic_reports),
 * rotulado source="fallback" — nunca dado ao vivo inventado.
 */

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

function periodRange(period: string): { from: string; to: string } {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });
  const today = fmt.format(new Date());
  const shift = (base: string, days: number) => {
    const d = new Date(`${base}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };
  if (period === "ontem") { const y = shift(today, -1); return { from: y, to: y }; }
  if (period === "7d") return { from: shift(today, -6), to: today };
  if (period === "30d") return { from: shift(today, -29), to: today };
  if (period === "maximo") return { from: "2020-01-01", to: today };
  if (period === "mes" || period === "esse_mes") return { from: today.slice(0,8)+"01", to: today };
  if (period === "mes_passado") { const first = today.slice(0,8)+"01"; const lastPrev = shift(first,-1); return { from: lastPrev.slice(0,8)+"01", to: lastPrev }; }
  return { from: today, to: today };
}

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: "Sem sessão." }, { status: 401 });
  const { data: membership } = await supabase
    .from("workspace_members").select("workspace_id")
    .eq("user_id", user.id).eq("status", "active").order("created_at").limit(1).maybeSingle();
  const workspaceId = membership?.workspace_id as string | undefined;
  if (!workspaceId) return NextResponse.json({ ok: false, error: "Workspace não encontrado." }, { status: 404 });

  const q = request.nextUrl.searchParams;
  const level = (LEVELS.includes(q.get("level") as MetaLevel) ? q.get("level") : "campaign") as MetaLevel;
  const rawPeriod = q.get("period") ?? "";
  const period = ["hoje","ontem","7d","30d","maximo","mes","esse_mes","mes_passado","personalizado"].includes(rawPeriod) ? (rawPeriod==="esse_mes"?"mes":rawPeriod) : "hoje";
  const accountsParam = q.get("accounts") ?? q.get("account") ?? "todas";
  let accountIds = accountsParam === "todas" ? META_ACCOUNTS.map((a) => a.id) : accountsParam.split(",").filter(Boolean);
  if (accountsParam === "todas") {
    // Só contas marcadas em Integrações > Anúncios entram (se já salvou).
    const { data: saved } = await supabase.from("tracking_ad_accounts")
      .select("account_id,active").eq("workspace_id", workspaceId);
    if (saved?.length) accountIds = saved.filter((a) => a.active).map((a) => a.account_id);
  }
  const customFrom = q.get("from"); const customTo = q.get("to");
  const { from, to } = period==="personalizado" && customFrom && customTo
    ? { from: customFrom.slice(0,10), to: customTo.slice(0,10) } : periodRange(period);

  let rows: InsightRow[] = [];
  let source: "meta" | "fallback" = "fallback";
  let metaError: string | null = null;

  if (metaToken()) {
    try {
      rows = await fetchMetaRows(level, period, accountIds, from, to);
      source = "meta";
    } catch (e) {
      metaError = e instanceof Error ? e.message : "Erro no Meta";
    }
  }

  if (source === "fallback") {
    // Dados gravados (Utmify/importações) por campanha; contas derivam do produto.
    const { data } = await supabase.from("traffic_reports")
      .select("report_date,product,campaign,spend,clicks,page_views,ctr,ic,purchases,revenue")
      .eq("workspace_id", workspaceId).gte("report_date", from).lte("report_date", to);
    const map = new Map<string, InsightRow & { ctrWeight: number }>();
    for (const r of data ?? []) {
      const product = String(r.product ?? "");
      const account = META_ACCOUNTS.find((a) => a.product === product) ?? META_ACCOUNTS[0];
      if (!accountIds.includes(account.id)) continue;
      const key = level === "account" ? account.id
        : level === "campaign" ? `${account.id}:${r.campaign}`
        : ""; // conjunto/anúncio não têm dado gravado: lista vazia honesta
      if (!key) continue;
      const cur = map.get(key) ?? {
        ...blank(level === "account" ? account.id : key,
          level === "account" ? account.name : String(r.campaign ?? "Campanha"),
          account.name, product),
        accountId: account.id, ctrWeight: 0,
      };
      cur.spend += Number(r.spend) || 0;
      cur.clicks += Number(r.clicks) || 0;
      cur.pageViews += Number(r.page_views) || 0;
      cur.ic += Number(r.ic) || 0;
      cur.sales += Number(r.purchases) || 0;
      cur.revenue += Number(r.revenue) || 0;
      cur.ctrWeight += (Number(r.ctr) || 0) * (Number(r.clicks) || 1);
      map.set(key, cur);
    }
    rows = [...map.values()].map(({ ctrWeight, ...r }) => ({
      ...r, ctr: r.clicks > 0 ? ctrWeight / Math.max(r.clicks, 1) : 0,
    }));
    if (level === "account") {
      for (const a of META_ACCOUNTS.filter((x) => accountIds.includes(x.id))) {
        if (!rows.some((r) => r.id === a.id)) rows.push(blank(a.id, a.name, a.name, a.product));
      }
    }
  }

  // Merge Hotmart: IC/vendas/pendentes/faturamento por UTM do nível.
  const { data: events } = await supabase.from("hotmart_events")
    .select("event_type,value,currency,utm_campaign,utm_medium,utm_content,event_at,created_at")
    .eq("workspace_id", workspaceId).eq("is_test", false)
    .gte("created_at", `${from}T00:00:00-03:00`).lte("created_at", `${to}T23:59:59-03:00`)
    .limit(2000);
  if (events?.length && rows.length) {
    for (const e of events) {
      const utm = level === "campaign" ? e.utm_campaign
        : level === "adset" ? (e.utm_medium ?? e.utm_campaign)
        : level === "ad" ? (e.utm_content ?? e.utm_campaign)
        : null;
      const row = level === "account"
        ? rows[0]
        : utm ? rows.find((r) => norm(r.name) === norm(utm) || norm(utm).includes(norm(r.name)) || norm(r.name).includes(norm(utm)))
        : undefined;
      if (!row) continue;
      const brl = e.currency === "USD" ? (Number(e.value) || 0) * COTACAO_USD_BRL
        : e.currency === "BRL" ? Number(e.value) || 0 : 0;
      if (IC_EVENTS.includes(e.event_type)) { row.ic += source === "meta" ? 1 : 0; row.pending += 1; }
      if (e.event_type === "PURCHASE_REFUNDED") row.refunded += 1;
      if (e.event_type === "PURCHASE_CHARGEBACK") row.chargebacks += 1;
      if (APPROVED_EVENTS.includes(e.event_type)) {
        if (source === "meta") row.sales += 1;
        row.revenue += source === "meta" ? brl : 0;
      }
    }
  }

  // Filtros nome/produto/status
  const nameQ = norm(q.get("name") ?? "");
  const productsQ = (q.get("products") ?? q.get("product") ?? "todos").split(",").filter(Boolean);
  const statusQ = q.get("status") ?? "todos";
  rows = rows.filter((r) =>
    (!nameQ || norm(r.name).includes(nameQ)) &&
    (productsQ.includes("todos") || productsQ.includes(r.product)) &&
    (statusQ === "todos" || r.status === null ||
      (statusQ === "ativo" && (r.status === "ACTIVE" || r.effectiveStatus === "ACTIVE")) ||
      (statusQ === "desativado" && r.status !== "ACTIVE" && r.effectiveStatus !== "ACTIVE")),
  );
  rows.sort((a, b) => b.spend - a.spend);

  return NextResponse.json({
    ok: true, source, level, period, from, to,
    tokenConfigured: Boolean(metaToken()), metaError,
    taxRate: META_TAX_RATE, usdBrl: COTACAO_USD_BRL,
    accounts: META_ACCOUNTS, rows, updatedAt: new Date().toISOString(),
  });
}
