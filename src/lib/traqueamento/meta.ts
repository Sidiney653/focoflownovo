import "server-only";

// Meta Marketing API (Graph) — leitura de insights/status e liga/desliga
// de campanha/conjunto/anúncio. Token de usuário do sistema em
// META_ACCESS_TOKEN (Vercel, Production). Sem token, nada é inventado:
// a rota de insights cai para os dados gravados (traffic_reports) e a
// de toggle responde 503 pedindo a conexão.

export const META_ACCOUNTS = [
  { id: "1666047994959738", name: "CA 02 - BOLO FATIAS", product: "Rebanadas de Pastel PRO" },
  { id: "1933373371372136", name: "CA 03 - KIDS ATIVIDADES - BR", product: "Mundo de las Cápsulas" },
] as const;

export const META_TAX_RATE = 0.1382; // imposto Meta observado 13/12/2026
export const GRAPH = "https://graph.facebook.com/v21.0";

export type MetaLevel = "account" | "campaign" | "adset" | "ad";
export const LEVELS: MetaLevel[] = ["account", "campaign", "adset", "ad"];

export interface InsightRow {
  id: string;
  name: string;
  accountId: string;
  accountName: string;
  product: string;
  status: string | null; // ACTIVE | PAUSED | null (desconhecido no fallback)
  effectiveStatus: string | null;
  campaignName: string | null;
  adsetName: string | null;
  spend: number;
  impressions: number;
  clicks: number;
  ctr: number; // %
  pageViews: number;
  ic: number;
  sales: number;
  pending: number;
  revenue: number; // BRL
  budget: number | null; // orçamento diário BRL (null = CBO/desconhecido)
  refunded: number;
  chargebacks: number;
  campaignId: string | null; adsetId: string | null;
  frequency: number; reach: number;
  videoViews: number; videoThruplay: number; videoP50: number; videoP75: number; videoP100: number;
  leads: number; conversations: number; fbSales: number; rejected: number;
  createdTime: string | null; bidCap: number | null; spendLimit: number | null;
}

export const metaToken = () => process.env.META_ACCESS_TOKEN || null;

export async function graphGet(path: string, params: Record<string, string>): Promise<Record<string, unknown>> {
  const token = metaToken();
  if (!token) throw new Error("META_ACCESS_TOKEN não configurado");
  const url = new URL(`${GRAPH}/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("access_token", token);
  const res = await fetch(url, { cache: "no-store" });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const err = (json.error ?? {}) as Record<string, unknown>;
    const code = err.code != null ? ` (#${String(err.code)}${err.error_subcode != null ? `/${String(err.error_subcode)}` : ""})` : "";
    throw new Error(`${typeof err.message === "string" ? err.message : `Meta API ${res.status}`}${code}`);
  }
  return json;
}

// Só vale repetir sem os campos de vídeo quando o erro é de campo
// inválido. Em rate limit/token, repetir na hora só piora o bloqueio.
const isFieldError = (e: unknown) =>
  e instanceof Error && /\(#100\)|unknown field|invalid.*field|field.*does not exist/i.test(e.message);

export async function graphPostStatus(id: string, status: "ACTIVE" | "PAUSED"): Promise<void> {
  const token = metaToken();
  if (!token) throw new Error("META_ACCESS_TOKEN não configurado");
  const body = new URLSearchParams({ status, access_token: token });
  const res = await fetch(`${GRAPH}/${id}`, { method: "POST", body, cache: "no-store" });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || json.success === false) {
    const err = (json.error ?? {}) as Record<string, unknown>;
    throw new Error(typeof err.message === "string" ? err.message : `Meta API ${res.status}`);
  }
}

export async function graphPost(id: string, fields: Record<string,string>): Promise<Record<string,unknown>> {
  const token = metaToken(); if (!token) throw new Error("META_ACCESS_TOKEN não configurado");
  const body = new URLSearchParams({...fields, access_token: token});
  const res = await fetch(`${GRAPH}/${id}`, { method:"POST", body, cache:"no-store" });
  const json = (await res.json().catch(()=>({}))) as Record<string,unknown>;
  if (!res.ok || json.success===false) { const e=(json.error??{}) as Record<string,unknown>; throw new Error(typeof e.message==="string"?e.message:`Meta API ${res.status}`); }
  return json;
}
export async function graphDelete(id: string): Promise<void> {
  const token = metaToken(); if (!token) throw new Error("META_ACCESS_TOKEN não configurado");
  const res = await fetch(`${GRAPH}/${id}?access_token=${encodeURIComponent(token)}`, { method:"DELETE", cache:"no-store" });
  const json = (await res.json().catch(()=>({}))) as Record<string,unknown>;
  if (!res.ok || json.success===false) { const e=(json.error??{}) as Record<string,unknown>; throw new Error(typeof e.message==="string"?e.message:`Meta API ${res.status}`); }
}
const num = (v: unknown) => {
  const n = typeof v === "string" ? Number(v) : (v as number);
  return typeof n === "number" && Number.isFinite(n) ? n : 0;
};

// O Meta pode devolver o MESMO action_type repetido na mesma linha
// (janelas de atribuição) e tipos alias do mesmo evento (ex. purchase /
// offsite_conversion.fb_pixel_purchase / omni_purchase, lead /
// onsite_conversion.lead_grouped). Somar duplicava: visitas hoje 10 x 5
// da Utmify com cliques 5. Por linha (campanha/conjunto/anúncio/conta),
// vale o MAIOR valor entre as entradas do tipo/alias, nunca a soma.
// Afeta tudo que passa por aqui: pageViews (landing_page_view),
// videoViews/thruplay/p50/p75/p100, leads, conversations e fbSales.
// Cliques/gasto/impressões/alcance/CTR são campos escalares do insights,
// não actions, e não duplicavam (batiam com a Utmify).
export function actionValue(actions: unknown, types: string[]): number {
  if (!Array.isArray(actions)) return 0;
  let best = 0;
  for (const a of actions as Record<string, unknown>[]) {
    if (typeof a.action_type === "string" && types.includes(a.action_type)) {
      best = Math.max(best, num(a.value));
    }
  }
  return best;
}

const PRESETS: Record<string, string> = {
  hoje: "today", ontem: "yesterday", "7d": "last_7d", "30d": "last_30d",
  maximo: "maximum", esse_mes: "this_month", mes_passado: "last_month",
};
export function periodRange(period: string): { from: string; to: string } {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });
  const today = fmt.format(new Date());
  const shift = (base: string, days: number) => { const d = new Date(`${base}T12:00:00Z`); d.setUTCDate(d.getUTCDate()+days); return d.toISOString().slice(0,10); };
  if (period==="ontem") { const y=shift(today,-1); return {from:y,to:y}; }
  if (period==="7d") return {from:shift(today,-6),to:today};
  if (period==="30d") return {from:shift(today,-29),to:today};
  if (period==="mes"||period==="esse_mes") return {from:`${today.slice(0,8)}01`,to:today};
  if (period==="mes_passado") { const first=`${today.slice(0,8)}01`; const last=shift(first,-1); return {from:`${last.slice(0,8)}01`,to:last}; }
  if (period==="maximo") return {from:"2020-01-01",to:today};
  return {from:today,to:today};
}
export function timeRangeParam(period: string, from?: string|null, to?: string|null): Record<string,string> {
  // Sempre intervalo explícito igual ao dos cards/Hotmart/pixel:
  // preset last_7d/last_30d do Meta exclui hoje e desencontra do Resumo.
  const r = (from && to) ? {from:from.slice(0,10),to:to.slice(0,10)} : periodRange(period);
  return { time_range: JSON.stringify({since:r.from,until:r.to}) };
}

/** Insights + status de um nível, nas contas pedidas. */
async function fetchMetaRowsLive(level: MetaLevel, period: string, accountIds: string[], from?: string|null, to?: string|null): Promise<InsightRow[]> {
  const rows: InsightRow[] = [];
  // Contas ilimitadas: qualquer conta que o token enxerga (nova BM/conta
  // aparece em Integrações > Anúncios e entra ao marcar o checkbox).
  const accounts = accountIds.map((id) =>
    META_ACCOUNTS.find((a) => a.id === id) ?? { id, name: `Conta ${id}`, product: "" });
  for (const account of accounts) {
    const act = `act_${account.id}`;
    const fields = [
      "spend", "impressions", "reach", "frequency", "inline_link_clicks", "inline_link_click_ctr", "actions",
      "video_thruplay_watched_actions", "video_p50_watched_actions", "video_p75_watched_actions", "video_p100_watched_actions",
      ...(level === "campaign" ? ["campaign_id", "campaign_name"] : []),
      ...(level === "adset" ? ["campaign_id", "campaign_name", "adset_id", "adset_name"] : []),
      ...(level === "ad" ? ["campaign_id", "campaign_name", "adset_id", "adset_name", "ad_id", "ad_name"] : []),
    ].join(",");
    let insights: Record<string,unknown>;
    try { insights = await graphGet(`${act}/insights`, { level, fields, ...timeRangeParam(period,from,to), limit: "500" }); }
    catch (e) {
      if (!isFieldError(e)) throw e;
      insights = await graphGet(`${act}/insights`, { level, fields: fields.split(",").filter(f=>!f.startsWith("video_")).join(","), ...timeRangeParam(period,from,to), limit: "500" });
    }
    const data = Array.isArray(insights.data) ? (insights.data as Record<string, unknown>[]) : [];

    // Status real dos objetos (insights não traz status).
    type ObjInfo = { name:string; status:string; effective:string; budget:number|null; campaignId:string|null; adsetId:string|null; campaignName:string|null; adsetName:string|null; createdTime:string|null; bidCap:number|null; spendLimit:number|null };
    const statusById = new Map<string, ObjInfo>();
    if (level !== "account") {
      const edge = level === "campaign" ? "campaigns" : level === "adset" ? "adsets" : "ads";
      const objFields = level==="campaign" ? "id,name,status,effective_status,daily_budget,lifetime_budget,spend_cap,created_time"
        : level==="adset" ? "id,name,status,effective_status,daily_budget,lifetime_budget,campaign_id,bid_amount,daily_min_spend_target,daily_spend_cap,created_time"
        : "id,name,status,effective_status,campaign_id,adset_id,created_time";
      let objs: Record<string,unknown>;
      try { objs = await graphGet(`${act}/${edge}`, { fields: objFields, limit: "500" }); }
      catch (e) {
        if (!isFieldError(e)) throw e;
        objs = await graphGet(`${act}/${edge}`, { fields: "id,name,status,effective_status,daily_budget,lifetime_budget,created_time", limit: "500" });
      }
      for (const o of (Array.isArray(objs.data) ? objs.data : []) as Record<string, unknown>[]) {
        const db = num(o.daily_budget);
        statusById.set(String(o.id), { name:String(o.name??""), status:String(o.status??""), effective:String(o.effective_status??""),
          budget: db>0?db/100:null, campaignId:o.campaign_id?String(o.campaign_id):(level==="campaign"?String(o.id):null),
          adsetId:o.adset_id?String(o.adset_id):(level==="adset"?String(o.id):null), campaignName:null, adsetName:null,
          createdTime: typeof o.created_time==="string"?o.created_time:null,
          bidCap: num(o.bid_amount)>0?num(o.bid_amount)/100:null,
          spendLimit: num(o.spend_cap||o.daily_spend_cap)>0?num(o.spend_cap||o.daily_spend_cap)/100:null });
      }
    }

    if (level === "account" && data.length === 0) {
      rows.push(blank(account.id, account.name, account.name, account.product));
      continue;
    }
    for (const d of data) {
      const id = String(
        level === "account" ? account.id
        : level === "campaign" ? d.campaign_id
        : level === "adset" ? d.adset_id
        : d.ad_id,
      );
      const name = String(
        level === "account" ? account.name
        : level === "campaign" ? d.campaign_name
        : level === "adset" ? d.adset_name
        : d.ad_name,
      );
      const st = statusById.get(id);
      rows.push({
        id, name,
        accountId: account.id, accountName: account.name, product: account.product,
        status: level === "account" ? null : st?.status || null,
        effectiveStatus: level === "account" ? null : st?.effective || null,
        campaignName: typeof d.campaign_name === "string" ? d.campaign_name : null,
        adsetName: typeof d.adset_name === "string" ? d.adset_name : null,
        spend: num(d.spend),
        impressions: num(d.impressions), frequency: num(d.frequency), reach: num(d.reach),
        campaignId: d.campaign_id?String(d.campaign_id):st?.campaignId??null,
        adsetId: d.adset_id?String(d.adset_id):st?.adsetId??null,
        videoViews: actionValue(d.actions,["video_view"]),
        videoThruplay: actionValue(d.video_thruplay_watched_actions,["video_view"]),
        videoP50: actionValue(d.video_p50_watched_actions,["video_view"]),
        videoP75: actionValue(d.video_p75_watched_actions,["video_view"]),
        videoP100: actionValue(d.video_p100_watched_actions,["video_view"]),
        leads: actionValue(d.actions,["lead","onsite_conversion.lead_grouped"]),
        conversations: actionValue(d.actions,["onsite_conversion.messaging_conversation_started_7d"]),
        fbSales: actionValue(d.actions,["purchase","offsite_conversion.fb_pixel_purchase","omni_purchase"]),
        rejected: 0, createdTime: st?.createdTime??null, bidCap: st?.bidCap??null, spendLimit: st?.spendLimit??null,
        clicks: num(d.inline_link_clicks),
        ctr: num(d.inline_link_click_ctr),
        pageViews: actionValue(d.actions, ["landing_page_view"]),
        ic: 0, sales: 0, pending: 0, revenue: 0, budget: st?.budget ?? null, refunded: 0, chargebacks: 0, // Hotmart entra no merge
      });
    }
    if (level !== "account") {
      const seen = new Set(rows.filter(r=>r.accountId===account.id).map(r=>r.id));
      for (const [oid, info] of statusById) {
        if (seen.has(oid)) continue;
        rows.push({ ...blank(oid, info.name || oid, account.name, account.product), accountId: account.id,
          status: info.status||null, effectiveStatus: info.effective||null, budget: info.budget,
          campaignId: info.campaignId, adsetId: info.adsetId, createdTime: info.createdTime,
          bidCap: info.bidCap, spendLimit: info.spendLimit });
      }
    }
  }
  return rows;
}

export async function graphPostBudget(id: string, dailyBudgetBrl: number): Promise<void> {
  const token = metaToken();
  if (!token) throw new Error("META_ACCESS_TOKEN não configurado");
  const body = new URLSearchParams({
    daily_budget: String(Math.max(100, Math.round(dailyBudgetBrl * 100))),
    access_token: token,
  });
  const res = await fetch(`${GRAPH}/${id}`, { method: "POST", body, cache: "no-store" });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || json.success === false) {
    const err = (json.error ?? {}) as Record<string, unknown>;
    throw new Error(typeof err.message === "string" ? err.message : `Meta API ${res.status}`);
  }
}

export function blank(id: string, name: string, accountName: string, product: string): InsightRow {
  return {
    id, name, accountId: id, accountName, product,
    status: null, effectiveStatus: null, campaignName: null, adsetName: null,
    spend: 0, impressions: 0, clicks: 0, ctr: 0, pageViews: 0,
    ic: 0, sales: 0, pending: 0, revenue: 0, budget: null, refunded: 0, chargebacks: 0,
    campaignId: null, adsetId: null, frequency: 0, reach: 0, videoViews: 0, videoThruplay: 0,
    videoP50: 0, videoP75: 0, videoP100: 0, leads: 0, conversations: 0, fbSales: 0, rejected: 0,
    createdTime: null, bidCap: null, spendLimit: null,
  };
}

// Cache em memória: o Resumo atualiza a cada 5s (tempo real), mas o Meta
// NÃO pode ser chamado a cada poll — isso estoura o rate limit e o
// Resumo caía para fallback zerado. 60s de cache por consulta; se o Meta
// falhar (rate limit/token), devolve o último dado bom (stale) com o erro
// real junto, em vez de zerar gasto/cliques/visitas em silêncio.
const META_CACHE_TTL_MS = 60_000;
const META_STALE_MAX_MS = 6 * 60 * 60_000;
const metaCache = new Map<string, { rows: InsightRow[]; at: number }>();

export interface MetaRowsResult { rows: InsightRow[]; stale: boolean; error: string | null; fetchedAt: string }

export async function fetchMetaRowsWithMeta(level: MetaLevel, period: string, accountIds: string[], from?: string|null, to?: string|null): Promise<MetaRowsResult> {
  const range = timeRangeParam(period, from, to).time_range;
  const key = [level, range, [...accountIds].sort().join(",")].join("|");
  const hit = metaCache.get(key);
  if (hit && Date.now() - hit.at < META_CACHE_TTL_MS) {
    return { rows: hit.rows, stale: false, error: null, fetchedAt: new Date(hit.at).toISOString() };
  }
  try {
    const rows = await fetchMetaRowsLive(level, period, accountIds, from, to);
    metaCache.set(key, { rows, at: Date.now() });
    return { rows, stale: false, error: null, fetchedAt: new Date().toISOString() };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Erro no Meta";
    if (hit && Date.now() - hit.at < META_STALE_MAX_MS) {
      return { rows: hit.rows, stale: true, error: msg, fetchedAt: new Date(hit.at).toISOString() };
    }
    throw e;
  }
}

export async function fetchMetaRows(level: MetaLevel, period: string, accountIds: string[], from?: string|null, to?: string|null): Promise<InsightRow[]> {
  return (await fetchMetaRowsWithMeta(level, period, accountIds, from, to)).rows;
}
