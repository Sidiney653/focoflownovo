import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { APPROVED_EVENTS, IC_EVENTS } from "@/lib/traqueamento/hotmart";
import { classifyProduct, DASHBOARD_META_LINKS, FATIAS_PRESET } from "@/lib/traqueamento/preset";
import { META_TAX_RATE, fetchMetaRowsWithMeta, metaToken } from "@/lib/traqueamento/meta";
import { COTACAO_USD_BRL } from "@/lib/trafego/seed-mes-2026-12";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/traqueamento/data?period=hoje|ontem|7d|30d|mes&dashboard=fatias|principal
 * Agregados do Resumo/UTMs/Pedidos/Relatórios/Eventos.
 * Fontes reais: hotmart_sales (agregado diário, inclui order bumps e
 * upsell/downsell como produtos separados), hotmart_events (tempo real:
 * IC/pendente/reembolso/chargeback/pedidos/UTMs), traffic_reports
 * (gasto gravado) ou Meta ao vivo quando há token. Sem inventar número.
 */

function range(period: string) {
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
  if (period === "mes") return { from: `${today.slice(0, 8)}01`, to: today };
  if (period === "mes_passado") { const first = `${today.slice(0,8)}01`; const last = shift(first,-1); return { from: `${last.slice(0,8)}01`, to: last }; }
  if (period === "maximo") return { from: "2020-01-01", to: today };
  return { from: today, to: today };
}

// Eventos de teste (nossas aberturas de conferência) nunca entram nas
// contagens: utm_source=teste/teste2/tempo-real na URL do evento pixel.
const TEST_UTM_SOURCES = new Set(["teste", "teste2", "tempo-real"]);
function isTestPixelUrl(url: string | null | undefined) {
  if (!url) return false;
  try {
    const src = new URL(url).searchParams.get("utm_source")?.trim().toLowerCase();
    return src ? TEST_UTM_SOURCES.has(src) : false;
  } catch {
    const m = url.match(/[?&]utm_source=([^&#]+)/i);
    return m ? TEST_UTM_SOURCES.has(decodeURIComponent(m[1]).trim().toLowerCase()) : false;
  }
}

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: "Sem sessão." }, { status: 401 });
  const { data: membership } = await supabase.from("workspace_members")
    .select("workspace_id").eq("user_id", user.id).eq("status", "active")
    .order("created_at").limit(1).maybeSingle();
  const workspaceId = membership?.workspace_id as string | undefined;
  if (!workspaceId) return NextResponse.json({ ok: false, error: "Workspace não encontrado." }, { status: 404 });

  const q = request.nextUrl.searchParams;
  const period = ["hoje","ontem","7d","30d","mes","mes_passado","maximo","personalizado"].includes(q.get("period") ?? "") ? q.get("period")! : "hoje";
  const dashboard = q.get("dashboard") === "principal" ? "principal" : "fatias";
  const customFrom = q.get("from")?.slice(0,10), customTo = q.get("to")?.slice(0,10);
  const { from, to } = period === "personalizado" && customFrom && customTo && customFrom <= customTo
    ? { from: customFrom, to: customTo } : range(period);
  const inPreset = (name: string | null) =>
    dashboard === "principal" || classifyProduct(name).presetName !== null;

  const eventsQuery = (cols: string) => supabase.from("hotmart_events")
      .select(cols)
      .eq("workspace_id", workspaceId).eq("is_test", false)
      .gte("created_at", `${from}T00:00:00-03:00`).lte("created_at", `${to}T23:59:59-03:00`)
      .order("created_at", { ascending: false }).limit(3000);
  const EVENT_COLS = "id,event_type,transaction,product_name,status,value,currency,buyer_name,buyer_email_masked,utm_source,utm_medium,utm_campaign,utm_content,utm_term,sck,event_at,created_at,payment_type,country";
  const [salesRes, trafficRes, eventsResRaw, feesRes, expensesRes] = await Promise.all([
    supabase.from("hotmart_sales").select("sale_date,product,sales_count,revenue_usd,revenue_brl")
      .eq("workspace_id", workspaceId).gte("sale_date", from).lte("sale_date", to).limit(5000),
    supabase.from("traffic_reports")
      .select("report_date,product,campaign,spend,meta_tax,clicks,page_views,ctr,ic,purchases,revenue")
      .eq("workspace_id", workspaceId).gte("report_date", from).lte("report_date", to).limit(5000),
    eventsQuery(`${EVENT_COLS},gross_value,gross_currency,revenue_brl,gross_brl`),
    supabase.from("tracking_fees").select("*").eq("workspace_id", workspaceId).eq("active", true),
    supabase.from("tracking_expenses").select("*").eq("workspace_id", workspaceId)
      .gte("expense_date", from).lte("expense_date", to),
  ]);

  // Migration 0033 pendente: gross_value ainda não existe, relê sem ela.
  const eventsRes = eventsResRaw.error ? await eventsQuery(EVENT_COLS) : eventsResRaw;
  const salesRaw = salesRes.error
    ? (await supabase.from("hotmart_sales").select("sale_date,product,sales_count,revenue_usd")
        .eq("workspace_id", workspaceId).gte("sale_date", from).lte("sale_date", to).limit(5000)).data ?? []
    : salesRes.data ?? [];
  const sales = salesRaw.filter((s) => inPreset(s.product));
  const traffic = (trafficRes.data ?? []).filter((t) =>
    dashboard === "principal" || t.product === "Rebanadas de Pastel PRO" || inPreset(t.product));
  type EventRow = { id: string; event_type: string; transaction: string | null; product_name: string | null; status: string | null; value: number | null; currency: string | null; buyer_name: string | null; buyer_email_masked: string | null; utm_source: string | null; utm_medium: string | null; utm_campaign: string | null; utm_content: string | null; utm_term: string | null; sck: string | null; event_at: string | null; created_at: string; payment_type: string | null; country: string | null; gross_value?: number | null; gross_currency?: string | null; revenue_brl?: number | null; gross_brl?: number | null };
  const events = ((eventsRes.data ?? []) as unknown as EventRow[]).filter((e) => inPreset(e.product_name));
  const fees = feesRes.error ? [] : feesRes.data ?? [];
  const expenses = expensesRes.error ? [] : expensesRes.data ?? [];
  const configTablesReady = !feesRes.error && !expensesRes.error;

  // Gasto: Meta ao vivo se houver token; senão traffic_reports gravado.
  let spend = traffic.reduce((a, t) => a + (Number(t.spend) || 0), 0);
  let clicks = traffic.reduce((a, t) => a + (Number(t.clicks) || 0), 0);
  let impressions = 0; let reach = 0;
  let pageViews = traffic.reduce((a, t) => a + (Number(t.page_views) || 0), 0);
  const trafficIc = traffic.reduce((a, t) => a + (Number(t.ic) || 0), 0);
  let metaPageViews: number | null = null;
  let metaIc = 0; // InitiateCheckout do pixel no checkout, atribuído pelo Meta
  let source: "meta" | "fallback" = "fallback";
  let metaStale = false; let metaFetchedAt: string | null = null;
  let unlinkedSpend = 0; let unlinkedCampaigns: string[] = [];
  let metaError: string | null = metaToken() ? null : "META_ACCESS_TOKEN não configurado na Vercel";
  // Vínculo dashboard->campanhas: tabela 0029 se existir, senão preset.
  const link = DASHBOARD_META_LINKS[dashboard];
  let linkedCampaigns: { id: string; accountId: string; name: string }[] =
    link.campaigns.map((c) => ({ ...c }));
  const { data: dbLinks } = await supabase.from("tracking_dashboard_campaigns")
    .select("account_id,campaign_id,campaign_name")
    .eq("workspace_id", workspaceId).eq("dashboard", link.dashboard).eq("active", true);
  if (dbLinks?.length) linkedCampaigns = dbLinks.map((r) => ({
    id: String(r.campaign_id), accountId: String(r.account_id), name: String(r.campaign_name ?? ""),
  }));
  // Dashboard = conta(s) inteira(s), igual Utmify/Gerenciador: FATIAS
  // soma TODAS as campanhas da conta BOLO (incl. antigas pausadas com
  // gasto no período). Filtrar só 01/09/10/11 excluía R$ 54,11 em 30d.
  const linkedAccounts = link.accounts.map((a) => ({ ...a }));
  if (metaToken()) {
    try {
      const accountIds = linkedAccounts.map((a) => a.id);
      const metaRes = await fetchMetaRowsWithMeta("campaign", period, accountIds, from, to);
      metaStale = metaRes.stale; metaFetchedAt = metaRes.fetchedAt;
      const accountIdSet = new Set<string>(accountIds);
      const rows = metaRes.rows.filter((r) => accountIdSet.has(r.accountId));
      unlinkedSpend = 0; unlinkedCampaigns = [];
      linkedCampaigns = rows.filter((r) => r.spend > 0 || r.clicks > 0)
        .map((r) => ({ id: r.id, accountId: r.accountId, name: r.name }));
      if (rows.length === 0) {
        throw new Error("Meta respondeu sem campanhas da conta vinculada. Confira o vínculo em Integrações.");
      }
      spend = rows.reduce((a, r) => a + r.spend, 0);
      clicks = rows.reduce((a, r) => a + r.clicks, 0);
      impressions = rows.reduce((a, r) => a + (r.impressions || 0), 0);
      reach = rows.reduce((a, r) => a + ((r as {reach?:number}).reach || 0), 0);
      pageViews = rows.reduce((a, r) => a + r.pageViews, 0);
      metaIc = rows.reduce((a, r) => a + (r.ic || 0), 0);
      metaPageViews = pageViews;
      source = "meta";
      // Stale: mantém os últimos números bons e mostra o erro real.
      metaError = metaRes.stale ? metaRes.error : null;
    } catch (e) { metaError = e instanceof Error ? e.message : "Erro no Meta"; }
  }

  const aggRevenueUsd = sales.reduce((a, s) => a + (Number(s.revenue_usd) || 0), 0);
  const aggSalesCount = sales.reduce((a, s) => a + (Number(s.sales_count) || 0), 0);
  // Transações aprovadas distintas dos eventos (webhook + CSV importado).
  // COMPLETE e APPROVED da mesma transação contam 1x (vale o maior valor).
  type ApprovedTx = { product: string | null; valueUsd: number; revenueBrl: number | null; date: string };
  const approvedTx = new Map<string, ApprovedTx>();
  for (const e of events) {
    if (!APPROVED_EVENTS.includes(e.event_type) || !e.transaction) continue;
    const valueUsd = e.currency === "BRL" ? (Number(e.value) || 0) / COTACAO_USD_BRL : Number(e.value) || 0;
    const revenueBrl = e.revenue_brl != null ? Number(e.revenue_brl) || 0
      : e.currency === "BRL" ? Number(e.value) || 0 : null;
    const cur = approvedTx.get(e.transaction);
    if (!cur || valueUsd > cur.valueUsd) {
      approvedTx.set(e.transaction, {
        product: e.product_name, valueUsd,
        revenueBrl: revenueBrl ?? cur?.revenueBrl ?? null,
        date: new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(e.event_at ?? e.created_at)),
      });
    } else if (cur.revenueBrl == null && revenueBrl != null) cur.revenueBrl = revenueBrl;
  }
  const eventsCoverSales = approvedTx.size >= aggSalesCount && approvedTx.size > 0;
  const revenueUsd = eventsCoverSales
    ? [...approvedTx.values()].reduce((a, v) => a + v.valueUsd, 0) : aggRevenueUsd;
  const salesCount = eventsCoverSales ? approvedTx.size : aggSalesCount;
  // Líquido em R$ igual Utmify: BRL REAL por venda (cotação do dia),
  // nunca câmbio fixo quando há dado real. Prioridade: eventos
  // aprovados importados/webhook cobrindo as vendas do período >
  // agregado diário com revenue_brl > estimativa rotulada.
  const approvedTxBrl = new Map<string, number>();
  for (const [tx, v] of approvedTx) if (v.revenueBrl != null) approvedTxBrl.set(tx, v.revenueBrl);
  const salesBrlRows = sales.filter((s) => (s as { revenue_brl?: number | null }).revenue_brl != null);
  const salesBrlReal = salesBrlRows.reduce((a, s) => a + (Number((s as { revenue_brl?: number }).revenue_brl) || 0), 0);
  const salesBrlUsdCovered = salesBrlRows.reduce((a, s) => a + (Number(s.revenue_usd) || 0), 0);
  let revenueBrl: number; let revenueBrlSource: string;
  if (eventsCoverSales && approvedTxBrl.size > 0) {
    // BRL real por venda; venda sem BRL real entra pela cotação fixa,
    // rotulada parcial — nunca inventa câmbio da Utmify.
    const missingUsd = [...approvedTx.values()]
      .filter((v) => v.revenueBrl == null).reduce((a, v) => a + v.valueUsd, 0);
    revenueBrl = [...approvedTxBrl.values()].reduce((a, v) => a + v, 0) + missingUsd * COTACAO_USD_BRL;
    revenueBrlSource = missingUsd > 0 ? "brl_real_parcial" : "brl_real_por_venda";
  } else if (salesBrlRows.length > 0) {
    revenueBrl = salesBrlReal + Math.max(0, revenueUsd - salesBrlUsdCovered) * COTACAO_USD_BRL;
    revenueBrlSource = salesBrlRows.length === sales.length ? "brl_real_por_venda" : "brl_real_parcial";
  } else {
    revenueBrl = revenueUsd * COTACAO_USD_BRL;
    revenueBrlSource = "estimativa_cotacao_fixa";
  }

  const byProduct = new Map<string, { product: string; kind: string; sales: number; revenueUsd: number }>();
  const productRows = eventsCoverSales
    ? [...approvedTx.values()].map((v) => ({ product: v.product ?? "Sem produto", sales: 1, revenueUsd: v.valueUsd }))
    : sales.map((s) => ({ product: s.product, sales: Number(s.sales_count) || 0, revenueUsd: Number(s.revenue_usd) || 0 }));
  for (const s of productRows) {
    const { kind, presetName } = classifyProduct(s.product);
    const name = presetName ?? s.product;
    const cur = byProduct.get(name) ?? { product: name, kind, sales: 0, revenueUsd: 0 };
    cur.sales += s.sales;
    cur.revenueUsd += s.revenueUsd;
    byProduct.set(name, cur);
  }
  // Produtos do preset sem venda no período aparecem zerados (fatias).
  if (dashboard === "fatias") {
    for (const p of FATIAS_PRESET.products) {
      if (!byProduct.has(p.name)) byProduct.set(p.name, { product: p.name, kind: p.kind, sales: 0, revenueUsd: 0 });
    }
  }

  const evCount = (types: string[]) => events.filter((e) => types.includes(e.event_type)).length;
  const pending = evCount(IC_EVENTS);
  const refunded = evCount(["PURCHASE_REFUNDED"]);
  const chargebacks = evCount(["PURCHASE_CHARGEBACK"]);
  const cancelled = evCount(["PURCHASE_CANCELED", "PURCHASE_CANCELLED"]);
  const approvedEvents = evCount(["PURCHASE_APPROVED"]);
  // IC do funil (padrão Utmify): pedidos Hotmart iniciados = transações
  // distintas que chegaram ao checkout (pendentes + aprovadas + recusadas/
  // canceladas/reembolsadas). Clique no botão (pixel) NÃO é IC do funil —
  // fica só na métrica separada pixelIc. Sem eventos no período, IC nunca
  // fica abaixo das vendas aprovadas do agregado.
  const INITIATED_EVENTS = [...IC_EVENTS, ...APPROVED_EVENTS,
    "PURCHASE_CANCELED", "PURCHASE_CANCELLED", "PURCHASE_REFUNDED", "PURCHASE_CHARGEBACK"];
  const initiatedTx = new Set(events
    .filter((e) => INITIATED_EVENTS.includes(e.event_type))
    .map((e) => e.transaction).filter(Boolean));
  const initiatedOrders = initiatedTx.size;
  const ic = Math.max(initiatedOrders, salesCount, trafficIc, metaIc);
  const icSource = ic === metaIc && metaIc > 0 ? "meta_pixel_checkout"
    : ic === trafficIc && trafficIc > 0 ? "registrado_utmify" : "hotmart";

  const taxFee = fees.find((f) => f.kind === "meta_tax");
  const taxRate = taxFee?.percent != null ? Number(taxFee.percent) / 100 : META_TAX_RATE;
  const extraFees = fees.filter((f) => f.kind === "fee" || f.kind === "tax")
    .reduce((a, f) => a + (Number(f.amount) || 0) + (revenueBrl * (Number(f.percent) || 0)) / 100, 0);
  const productCosts = fees.filter((f) => f.kind === "product_cost")
    .reduce((a, f) => {
      const sold = [...byProduct.values()].find((p) => p.product === f.product)?.sales ?? 0;
      return a + sold * (Number(f.amount) || 0);
    }, 0);
  const expensesTotal = expenses.reduce((a, e) => a + (Number(e.amount) || 0), 0);
  const tax = spend * taxRate;
  const profit = revenueBrl - spend - tax - extraFees - productCosts - expensesTotal;

  // Séries diárias p/ Relatórios
  const days = new Map<string, { date: string; revenueUsd: number; sales: number; spend: number; clicks: number; pageViews: number; ic: number }>();
  const day = (d: string) => {
    const cur = days.get(d) ?? { date: d, revenueUsd: 0, sales: 0, spend: 0, clicks: 0, pageViews: 0, ic: 0 };
    days.set(d, cur); return cur;
  };
  if (eventsCoverSales) {
    for (const v of approvedTx.values()) { const d = day(v.date); d.revenueUsd += v.valueUsd; d.sales += 1; }
  } else {
    for (const s of sales) { const d = day(s.sale_date); d.revenueUsd += Number(s.revenue_usd) || 0; d.sales += Number(s.sales_count) || 0; }
  }
  for (const t of traffic) {
    const d = day(t.report_date);
    d.spend += Number(t.spend) || 0; d.clicks += Number(t.clicks) || 0;
    d.pageViews += Number(t.page_views) || 0; d.ic += Number(t.ic) || 0;
  }

  // Pixel próprio: qualquer status conta (incl. "skipped" sem token CAPI —
  // o evento caiu no FocoFlow, só não foi reenviado ao Meta).
  // Dashboard fatias = só PIXEL FATIAS; principal = fatias + cápsulas.
  const pixelIds = dashboard === "fatias" ? ["1719147119065154"] : ["1719147119065154", "962658423276065"];
  const pxBase = (cols: string, opts?: { count: "exact"; head: true }) => {
    let query = supabase.from("tracking_pixel_events").select(cols, opts)
      .eq("workspace_id", workspaceId).in("pixel_id", pixelIds)
      .gte("created_at", `${from}T00:00:00-03:00`).lte("created_at", `${to}T23:59:59-03:00`);
    // Fora das contagens: eventos de teste (utm_source teste/teste2/tempo-real).
    for (const src of TEST_UTM_SOURCES) {
      query = query.not("url", "ilike", `%utm_source=${src}&%`)
        .not("url", "ilike", `%utm_source=${src}`);
    }
    return query;
  };
  const [{ data: pixelEvents }, pxPageViewRes, pxIcRes, pxViewContentRes, pxLeadRes, pxDailyRes] = await Promise.all([
    pxBase("id,pixel_id,event_name,event_id,status,detail,url,value,currency,created_at")
      .order("created_at", { ascending: false }).limit(300),
    pxBase("id", { count: "exact", head: true }).eq("event_name", "PageView"),
    pxBase("id", { count: "exact", head: true }).eq("event_name", "InitiateCheckout"),
    pxBase("id", { count: "exact", head: true }).eq("event_name", "ViewContent"),
    pxBase("id", { count: "exact", head: true }).eq("event_name", "Lead"),
    pxBase("event_name,event_id,created_at,url").in("event_name", ["PageView", "InitiateCheckout"]).limit(10000),
  ]);
  // Vis. Página do funil/cards = landing page views do Meta quando o Meta
  // ao vivo responde (mesma fonte da Utmify). Pixel próprio conta também
  // visita direta/recarregamento/teste e inflava (29 x 5) — ele só é
  // fallback quando não há Meta ao vivo, já sem os eventos de teste.
  const pixelPageViews = pxPageViewRes.count ?? 0;
  const pixelIcRaw = pxIcRes.count ?? 0;
  const pixelIcIds = new Set(((pxDailyRes.data ?? []) as unknown as { event_name: string; event_id?: string | null; url?: string }[])
    .filter((e) => e.event_name === "InitiateCheckout" && !isTestPixelUrl(e.url))
    .map((e) => e.event_id).filter(Boolean));
  const pixelIc = pixelIcIds.size > 0 ? pixelIcIds.size : pixelIcRaw;
  // Visitas do funil NUNCA vêm do pixel (conta direto/teste: 39 x 18 do
  // Gerenciador). Sem Meta, fica o gravado em traffic_reports.
  const pageViewsSource = source === "meta" ? "meta" : "registrado";
  // ic NÃO recebe pixelIc: funil ICs = pedidos Hotmart iniciados (acima).
  // Funil diário (Relatórios) idem: por dia, maior entre tráfego e pixel.
  const pxDay = new Map<string, { pageViews: number; ic: number }>();
  const fmtDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });
  for (const e of (pxDailyRes.data ?? []) as unknown as { event_name: string; created_at: string; url?: string }[]) {
    if (isTestPixelUrl(e.url)) continue;
    const d = fmtDay.format(new Date(e.created_at));
    const cur = pxDay.get(d) ?? { pageViews: 0, ic: 0 };
    if (e.event_name === "PageView") cur.pageViews += 1; else cur.ic += 1;
    pxDay.set(d, cur);
  }
  void pxDay; // pixel diário não entra nas visitas (só métrica separada)
  // IC diário = pedidos Hotmart iniciados no dia (transação distinta),
  // mesma definição do funil; pixel não entra.
  if (source === "meta") for (const d of days.values()) d.ic = 0;
  const icDayTx = new Map<string, Set<string>>();
  for (const e of events) {
    if (!INITIATED_EVENTS.includes(e.event_type) || !e.transaction) continue;
    const d = fmtDay.format(new Date(e.created_at));
    const set = icDayTx.get(d) ?? new Set<string>();
    set.add(e.transaction); icDayTx.set(d, set);
  }
  for (const [d, set] of icDayTx) day(d).ic = Math.max(day(d).ic, set.size);
  const agg = (key: (e: (typeof events)[number]) => string) => {
    const m = new Map<string, { name: string; sales: number; revenueUsd: number }>();
    for (const e of events) {
      if (e.event_type !== "PURCHASE_APPROVED") continue;
      const k = key(e) || "N/A";
      const cur = m.get(k) ?? { name: k, sales: 0, revenueUsd: 0 };
      cur.sales += 1; cur.revenueUsd += e.currency === "USD" ? Number(e.value) || 0 : 0;
      m.set(k, cur);
    }
    return [...m.values()].sort((a, b) => b.revenueUsd - a.revenueUsd);
  };
  const weekdayNames = ["Domingo","Segunda","Terça","Quarta","Quinta","Sexta","Sábado"];
  const byPayment = agg((e) => (e as Record<string,unknown>).payment_type as string || "N/A");
  const byCountry = agg((e) => (e as Record<string,unknown>).country as string || "N/A");
  const byWeekday = agg((e) => weekdayNames[new Date(e.event_at ?? e.created_at).getDay()]);
  const byHour = Array.from({ length: 24 }, (_, h) => ({ hour: h, sales: 0, revenueUsd: 0 }));
  const bySource = new Map<string, { name: string; sales: number; revenueUsd: number; pending: number }>();
  for (const e of events) {
    const when = new Date(e.event_at ?? e.created_at);
    const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", hour: "numeric", hour12: false }).format(when)) % 24;
    const srcName = e.utm_source || "Sem UTM";
    const src = bySource.get(srcName) ?? { name: srcName, sales: 0, revenueUsd: 0, pending: 0 };
    if (e.event_type === "PURCHASE_APPROVED") {
      byHour[hour].sales += 1;
      byHour[hour].revenueUsd += e.currency === "USD" ? Number(e.value) || 0 : 0;
      src.sales += 1; src.revenueUsd += e.currency === "USD" ? Number(e.value) || 0 : 0;
    }
    if (IC_EVENTS.includes(e.event_type)) src.pending += 1;
    bySource.set(srcName, src);
  }

  const bySrc = agg((e) => (e as Record<string,unknown>).sck as string || "Sem src");
  const byPlacement = agg((e) => (e as Record<string,unknown>).utm_content as string || "Sem posicionamento");
  const evValueUsd = (types: string[]) => events.filter((e) => types.includes(e.event_type))
    .reduce((a, e) => a + (e.currency === "USD" ? Number(e.value) || 0 : (Number(e.value) || 0) / COTACAO_USD_BRL), 0);
  // Faturamento bruto (padrão Utmify): preço pago pelo comprador
  // (gross_value), só PURCHASE_APPROVED e transação distinta — COMPLETE
  // é a mesma venda e duplicava. Líquido (revenueUsd) = comissão do
  // produtor já sem taxas/impostos Hotmart. Evento antigo sem
  // gross_value cai no líquido como piso, nunca abaixo dele.
  const grossTx = new Map<string, number>();
  for (const e of events) {
    if (e.event_type !== "PURCHASE_APPROVED" || !e.transaction) continue;
    const g = (e as Record<string, unknown>).gross_value;
    const gc = (e as Record<string, unknown>).gross_currency;
    const v = g != null ? (gc === "USD" ? Number(g) || 0 : (Number(g) || 0) / COTACAO_USD_BRL)
      : (e.currency === "USD" ? Number(e.value) || 0 : (Number(e.value) || 0) / COTACAO_USD_BRL);
    grossTx.set(e.transaction, Math.max(grossTx.get(e.transaction) ?? 0, v));
  }
  const grossUsd = Math.max(revenueUsd, [...grossTx.values()].reduce((a, v) => a + v, 0));
  const refundedUsd = evValueUsd(["PURCHASE_REFUNDED"]);
  const chargebackUsd = evValueUsd(["PURCHASE_CHARGEBACK"]);
  return NextResponse.json({
    ok: true, period, dashboard, from, to, source, metaError, metaStale, metaFetchedAt,
    linkedAccounts, linkedCampaigns, unlinkedSpend, unlinkedCampaigns,
    tokenConfigured: Boolean(metaToken()), configTablesReady,
    usdBrl: COTACAO_USD_BRL, taxRate,
    totals: {
      revenueUsd, revenueBrl, sales: salesCount, spend, tax, clicks, impressions, reach, pageViews, ic,
      viewContent: pxViewContentRes.count ?? 0, leads: pxLeadRes.count ?? 0,
      grossUsd, refundedUsd, chargebackUsd,
      pixelPageViews, pixelIc, metaPageViews, pageViewsSource,
      icSource, initiatedOrders, metaIc, trafficIc, revenueBrlSource, salesSource: eventsCoverSales ? "eventos_hotmart" : "agregado",
      pending, refunded, chargebacks, cancelled, approvedEvents,
      extraFees, productCosts, expenses: expensesTotal, profit,
      roas: spend > 0 ? revenueBrl / spend : 0,
      roi: spend + tax > 0 ? profit / (spend + tax) : 0,
      margin: revenueBrl > 0 ? profit / revenueBrl : 0,
      cpa: salesCount > 0 ? spend / salesCount : null,
      ticketUsd: salesCount > 0 ? revenueUsd / salesCount : null,
      approvalRate: approvedEvents + pending + cancelled > 0
        ? approvedEvents / (approvedEvents + pending + cancelled) : null,
    },
    byProduct: [...byProduct.values()].sort((a, b) => b.revenueUsd - a.revenueUsd),
    bumps: [...byProduct.values()].filter((p) => p.kind === "order_bump"),
    upsell: [...byProduct.values()].filter((p) => p.kind === "upsell_downsell"),
    bySource: [...bySource.values()].sort((a, b) => b.revenueUsd - a.revenueUsd),
    byPayment, byCountry, byWeekday, bySrc, byPlacement, pixelEvents: pixelEvents ?? [],
    byHour,
    daily: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
    events: events.slice(0, 500),
    fees, expenses,
    preset: dashboard === "fatias" ? FATIAS_PRESET : null,
    updatedAt: new Date().toISOString(),
  });
}
