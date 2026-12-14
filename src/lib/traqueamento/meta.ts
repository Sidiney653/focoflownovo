import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient as createServerClient } from "@/lib/supabase/server";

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

// Segue paging.next até o fim (teto 20 páginas): limit=500 sozinho
// truncava conta com muitas campanhas/conjuntos/anúncios e o gasto do
// período ficava menor que o Gerenciador de Anúncios.
export async function graphGetAll(path: string, params: Record<string, string>): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  let page = await graphGet(path, params);
  for (let i = 0; i < 20; i++) {
    if (Array.isArray(page.data)) out.push(...(page.data as Record<string, unknown>[]));
    const next = (page.paging as Record<string, unknown> | undefined)?.next;
    if (typeof next !== "string" || !next) break;
    const res = await fetch(next, { cache: "no-store" });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const err = (json.error ?? {}) as Record<string, unknown>;
      const code = err.code != null ? ` (#${String(err.code)}${err.error_subcode != null ? `/${String(err.error_subcode)}` : ""})` : "";
      throw new Error(`${typeof err.message === "string" ? err.message : `Meta API ${res.status}`}${code}`);
    }
    page = json;
  }
  return out;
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
    // time_range explícito since/until: o Meta interpreta as datas no
    // fuso da CONTA de anúncios, igual ao Gerenciador ao selecionar o
    // mesmo intervalo. Preset last_7d/last_30d exclui hoje: não usar.
    const insightParams = { level, fields, ...timeRangeParam(period,from,to), limit: "500", use_unified_attribution_setting: "true" };
    let data: Record<string, unknown>[];
    try { data = await graphGetAll(`${act}/insights`, insightParams); }
    catch (e) {
      if (!isFieldError(e)) throw e;
      data = await graphGetAll(`${act}/insights`, { ...insightParams, fields: fields.split(",").filter(f=>!f.startsWith("video_")).join(",") });
    }

    // Status real dos objetos (insights não traz status).
    type ObjInfo = { name:string; status:string; effective:string; budget:number|null; campaignId:string|null; adsetId:string|null; campaignName:string|null; adsetName:string|null; createdTime:string|null; bidCap:number|null; spendLimit:number|null };
    const statusById = new Map<string, ObjInfo>();
    if (level !== "account") {
      const edge = level === "campaign" ? "campaigns" : level === "adset" ? "adsets" : "ads";
      const objFields = level==="campaign" ? "id,name,status,effective_status,daily_budget,lifetime_budget,spend_cap,created_time"
        : level==="adset" ? "id,name,status,effective_status,daily_budget,lifetime_budget,campaign_id,bid_amount,daily_min_spend_target,daily_spend_cap,created_time"
        : "id,name,status,effective_status,campaign_id,adset_id,created_time";
      let objs: Record<string, unknown>[] = [];
      try { objs = await graphGetAll(`${act}/${edge}`, { fields: objFields, limit: "500" }); }
      catch (e) {
        // Status é complementar: se essa chamada limitar (#80004), os
        // insights já lidos NÃO podem ser descartados (era isso que
        // zerava gasto/cliques/visitas e impedia gravar o stale).
        if (isFieldError(e)) {
          try { objs = await graphGetAll(`${act}/${edge}`, { fields: "id,name,status,effective_status,daily_budget,lifetime_budget,created_time", limit: "500" }); }
          catch { objs = []; }
        }
      }
      for (const o of objs) {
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
        // IC = InitiateCheckout do pixel (disparado na abertura do
        // checkout Hotmart), atribuído pelo Meta à campanha — mesma
        // origem do IC da Utmify. Alias: vale o maior, nunca soma.
        ic: actionValue(d.actions, ["initiate_checkout", "offsite_conversion.fb_pixel_initiate_checkout", "omni_initiated_checkout"]),
        sales: 0, pending: 0, revenue: 0, budget: st?.budget ?? null, refunded: 0, chargebacks: 0, // vendas Hotmart entram no merge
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

// Cache do Meta: o Resumo atualiza a cada 5s (tempo real), mas o Meta
// NÃO pode ser chamado a cada poll — isso estoura o rate limit (#80004).
// 5 min de cache por consulta (o poll de 5s só relê eventos
// Hotmart/pixel; gasto/cliques/visitas do Meta renovam no máximo a cada
// 5 min). O último dado bom fica PERSISTIDO no Supabase
// (tracking_meta_cache, migration 0032), compartilhado entre todas as
// instâncias da Vercel: instância nova sem memória serve o stale do
// banco em vez de zerar gasto/cliques/visitas. Se o Meta limitar, entra
// backoff exponencial (5→10→20→30 min) SEM retry, também persistido.
// Nunca devolve zero se já houve dado bom para a consulta. Chamadas
// simultâneas da mesma consulta dividem uma única ida ao Meta.
const META_CACHE_TTL_MS = 5 * 60_000;
const META_BACKOFF_BASE_MS = 5 * 60_000;
const META_BACKOFF_MAX_MS = 30 * 60_000;
const metaCache = new Map<string, { rows: InsightRow[]; at: number }>();
const metaCooldown = new Map<string, { until: number; strikes: number; error: string }>();
const metaInFlight = new Map<string, Promise<MetaRowsResult>>();

export const isMetaRateLimit = (msg: string) =>
  /\(#80004|\(#17\)|\(#4\)|too many calls|rate.?limit|request limit reached/i.test(msg);

export interface MetaRowsResult { rows: InsightRow[]; stale: boolean; error: string | null; fetchedAt: string }

interface PersistedMetaCache {
  rows: InsightRow[] | null; at: number | null;
  cooldownUntil: number | null; strikes: number; error: string | null;
}

// Tabela pode não existir ainda (migration 0032 pendente): qualquer erro
// aqui só desliga a persistência, nunca quebra a consulta.
async function metaCacheClient() {
  // Service role se existir; senão o cliente da sessão do usuário
  // (migration 0034 libera leitura/escrita do cache p/ authenticated).
  // Sem esse fallback, instância nova nunca lia o stale e zerava.
  return createAdminClient() ?? await createServerClient();
}

async function readPersistedMetaCache(key: string): Promise<PersistedMetaCache | null> {
  try {
    const admin = await metaCacheClient();
    const { data, error } = await admin.from("tracking_meta_cache")
      .select("rows,fetched_at,cooldown_until,cooldown_strikes,last_error")
      .eq("cache_key", key).maybeSingle();
    if (error || !data) return null;
    return {
      rows: Array.isArray(data.rows) ? (data.rows as InsightRow[]) : null,
      at: data.fetched_at ? new Date(data.fetched_at as string).getTime() : null,
      cooldownUntil: data.cooldown_until ? new Date(data.cooldown_until as string).getTime() : null,
      strikes: Number(data.cooldown_strikes) || 0,
      error: (data.last_error as string | null) ?? null,
    };
  } catch { return null; }
}

async function writePersistedMetaCache(key: string, patch: Record<string, unknown>): Promise<void> {
  try {
    const admin = await metaCacheClient();
    await admin.from("tracking_meta_cache")
      .upsert({ cache_key: key, ...patch, updated_at: new Date().toISOString() }, { onConflict: "cache_key" });
  } catch { /* persistência é rede de segurança, não pode quebrar a rota */ }
}

const metaTotals = (rows: InsightRow[]) =>
  rows.reduce((a, r) => a + (r.spend || 0) + (r.clicks || 0) + (r.pageViews || 0), 0);

export async function fetchMetaRowsWithMeta(level: MetaLevel, period: string, accountIds: string[], from?: string|null, to?: string|null): Promise<MetaRowsResult> {
  const range = timeRangeParam(period, from, to).time_range;
  const key = [level, range, [...accountIds].sort().join(",")].join("|");
  const mem = metaCache.get(key);
  if (mem && Date.now() - mem.at < META_CACHE_TTL_MS) {
    return { rows: mem.rows, stale: false, error: null, fetchedAt: new Date(mem.at).toISOString() };
  }
  const pending = metaInFlight.get(key);
  if (pending) return pending;
  const run = (async (): Promise<MetaRowsResult> => {
    // Último dado bom: memória desta instância ou Supabase (outras).
    const persisted = await readPersistedMetaCache(key);
    let lastGood: { rows: InsightRow[]; at: number } | null = mem ?? null;
    if (persisted?.rows?.length && persisted.at && (!lastGood || persisted.at > lastGood.at)) {
      lastGood = { rows: persisted.rows, at: persisted.at };
      metaCache.set(key, lastGood);
    }
    if (lastGood && Date.now() - lastGood.at < META_CACHE_TTL_MS) {
      return { rows: lastGood.rows, stale: false, error: null, fetchedAt: new Date(lastGood.at).toISOString() };
    }
    // Backoff ativo (memória ou persistido): não chama o Meta.
    const coolMem = metaCooldown.get(key);
    const coolUntil = Math.max(coolMem?.until ?? 0, persisted?.cooldownUntil ?? 0);
    if (Date.now() < coolUntil) {
      const msg = coolMem?.error ?? persisted?.error ?? "Meta limitou as consultas.";
      if (lastGood) return { rows: lastGood.rows, stale: true, error: msg, fetchedAt: new Date(lastGood.at).toISOString() };
      throw new Error(msg);
    }
    try {
      const rows = await fetchMetaRowsLive(level, period, accountIds, from, to);
      // Meta respondeu zerado mas já houve dado bom nesta consulta:
      // gasto não volta a zero — mantém o último bom como stale.
      if (lastGood && metaTotals(rows) === 0 && metaTotals(lastGood.rows) > 0) {
        return { rows: lastGood.rows, stale: true, error: "Meta respondeu zerado; mantendo os últimos números bons.", fetchedAt: new Date(lastGood.at).toISOString() };
      }
      const at = Date.now();
      metaCache.set(key, { rows, at });
      metaCooldown.delete(key);
      await writePersistedMetaCache(key, {
        rows, fetched_at: new Date(at).toISOString(),
        cooldown_until: null, cooldown_strikes: 0, last_error: null,
      });
      return { rows, stale: false, error: null, fetchedAt: new Date(at).toISOString() };
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Erro no Meta";
      if (isMetaRateLimit(msg)) {
        const strikes = Math.max(coolMem?.strikes ?? 0, persisted?.strikes ?? 0) + 1;
        const wait = Math.min(META_BACKOFF_BASE_MS * 2 ** (strikes - 1), META_BACKOFF_MAX_MS);
        const until = Date.now() + wait;
        metaCooldown.set(key, { until, strikes, error: msg });
        await writePersistedMetaCache(key, {
          cooldown_until: new Date(until).toISOString(), cooldown_strikes: strikes, last_error: msg,
        });
      }
      if (lastGood) {
        return { rows: lastGood.rows, stale: true, error: msg, fetchedAt: new Date(lastGood.at).toISOString() };
      }
      throw e;
    } finally {
      metaInFlight.delete(key);
    }
  })();
  metaInFlight.set(key, run);
  return run;
}

export async function fetchMetaRows(level: MetaLevel, period: string, accountIds: string[], from?: string|null, to?: string|null): Promise<InsightRow[]> {
  return (await fetchMetaRowsWithMeta(level, period, accountIds, from, to)).rows;
}
