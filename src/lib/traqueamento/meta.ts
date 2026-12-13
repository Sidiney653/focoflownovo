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
    throw new Error(typeof err.message === "string" ? err.message : `Meta API ${res.status}`);
  }
  return json;
}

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

const num = (v: unknown) => {
  const n = typeof v === "string" ? Number(v) : (v as number);
  return typeof n === "number" && Number.isFinite(n) ? n : 0;
};

function actionValue(actions: unknown, types: string[]): number {
  if (!Array.isArray(actions)) return 0;
  let total = 0;
  for (const a of actions as Record<string, unknown>[]) {
    if (typeof a.action_type === "string" && types.includes(a.action_type)) total += num(a.value);
  }
  return total;
}

const PRESETS: Record<string, string> = {
  hoje: "today", ontem: "yesterday", "7d": "last_7d", "30d": "last_30d",
};

/** Insights + status de um nível, nas contas pedidas. */
export async function fetchMetaRows(level: MetaLevel, period: string, accountIds: string[]): Promise<InsightRow[]> {
  const preset = PRESETS[period] ?? "today";
  const rows: InsightRow[] = [];
  for (const account of META_ACCOUNTS.filter((a) => accountIds.includes(a.id))) {
    const act = `act_${account.id}`;
    const fields = [
      "spend", "impressions", "inline_link_clicks", "inline_link_click_ctr", "actions",
      ...(level === "campaign" ? ["campaign_id", "campaign_name"] : []),
      ...(level === "adset" ? ["campaign_id", "campaign_name", "adset_id", "adset_name"] : []),
      ...(level === "ad" ? ["campaign_id", "campaign_name", "adset_id", "adset_name", "ad_id", "ad_name"] : []),
    ].join(",");
    const insights = await graphGet(`${act}/insights`, {
      level, fields, date_preset: preset, limit: "500",
    });
    const data = Array.isArray(insights.data) ? (insights.data as Record<string, unknown>[]) : [];

    // Status real dos objetos (insights não traz status).
    const statusById = new Map<string, { status: string; effective: string; budget: number | null }>();
    if (level !== "account") {
      const edge = level === "campaign" ? "campaigns" : level === "adset" ? "adsets" : "ads";
      const objs = await graphGet(`${act}/${edge}`, { fields: "id,status,effective_status,daily_budget,lifetime_budget", limit: "500" });
      for (const o of (Array.isArray(objs.data) ? objs.data : []) as Record<string, unknown>[]) {
        const db = num(o.daily_budget);
      statusById.set(String(o.id), { status: String(o.status ?? ""), effective: String(o.effective_status ?? ""), budget: db > 0 ? db / 100 : null });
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
        impressions: num(d.impressions),
        clicks: num(d.inline_link_clicks),
        ctr: num(d.inline_link_click_ctr),
        pageViews: actionValue(d.actions, ["landing_page_view"]),
        ic: 0, sales: 0, pending: 0, revenue: 0, budget: st?.budget ?? null, refunded: 0, chargebacks: 0, // Hotmart entra no merge
      });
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
  };
}
