import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  FATIAS_PRESET,
} from "@/lib/traqueamento/preset";
import {
  META_TAX_RATE, fetchMetaRows, graphPost, graphPostBudget, graphPostStatus, metaToken,
  type InsightRow, type MetaLevel,
} from "@/lib/traqueamento/meta";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST /api/traqueamento/rules/run { dryRun?: boolean }
 * Avalia as regras ativas contra campanhas/conjuntos/anúncios.
 * Com token do Meta e dryRun=false: executa pausar/ativar/orçamento
 * no Facebook. Sem token: só registra o que faria (dry-run honesto).
 * Log em tracking_rule_runs quando a migration 0022 já rodou.
 */

function metricValue(row: InsightRow, metric: string): number | null {
  const div = (a: number, b: number) => (b > 0 ? a / b : null);
  switch (metric) {
    case "spend": return row.spend;
    case "cpc": return div(row.spend, row.clicks);
    case "ctr": return row.ctr;
    case "cpv": return div(row.spend, row.pageViews);
    case "cpi": return div(row.spend, row.ic);
    case "cpa": return div(row.spend, row.sales);
    case "roas": return div(row.revenue, row.spend);
    case "roi": return row.spend > 0 ? (row.revenue - row.spend * (1 + META_TAX_RATE)) / (row.spend * (1 + META_TAX_RATE)) : null;
    case "profit": return row.revenue - row.spend * (1 + META_TAX_RATE);
    case "sales": return row.sales;
    case "ic": return row.ic;
    case "impressions": return row.impressions;
    case "clicks": return row.clicks;
    case "page_views": return row.pageViews;
    case "revenue": return row.revenue;
    case "margin": return row.revenue > 0 ? (row.revenue - row.spend * (1 + META_TAX_RATE)) / row.revenue : null;
    default: return null;
  }
}

function matches(value: number, operator: string, threshold: number): boolean {
  switch (operator) {
    case ">": return value > threshold;
    case ">=": return value >= threshold;
    case "<": return value < threshold;
    case "<=": return value <= threshold;
    case "=": return value === threshold;
    default: return false;
  }
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: "Sem sessão." }, { status: 401 });
  const { data: membership } = await supabase.from("workspace_members")
    .select("workspace_id").eq("user_id", user.id).eq("status", "active")
    .order("created_at").limit(1).maybeSingle();
  const workspaceId = membership?.workspace_id as string | undefined;
  if (!workspaceId) return NextResponse.json({ ok: false, error: "Workspace não encontrado." }, { status: 404 });

  const body = (await request.json().catch(() => ({}))) as { dryRun?: boolean };
  const dryRun = body.dryRun !== false || !metaToken();

  const { data: rules, error } = await supabase.from("tracking_rules")
    .select("*").eq("workspace_id", workspaceId).eq("active", true);
  if (error) {
    return NextResponse.json({
      ok: false, needsMigration: true,
      error: "Tabelas de regras ainda não criadas. Rode a migration 0022 no Supabase (SQL-PARA-RODAR-AGORA.sql).",
    }, { status: 503 });
  }
  if (!rules?.length) return NextResponse.json({ ok: true, dryRun, results: [], message: "Nenhuma regra ativa." });

  const results: Record<string, unknown>[] = [];
  const admin = createAdminClient();

  for (const rule of rules) {
    const level = rule.level as MetaLevel;
    let rows: InsightRow[] = [];
    if (metaToken()) {
      try {
        rows = await fetchMetaRows(level, rule.period, Array.isArray(rule.account_ids) && rule.account_ids.length ? rule.account_ids.map(String) : [FATIAS_PRESET.accountId, "1933373371372136"]);
      } catch (e) {
        results.push({ rule: rule.name, error: e instanceof Error ? e.message : "Erro no Meta" });
        continue;
      }
    } else if (level === "campaign") {
      // Fallback: campanhas gravadas de hoje (só avaliação, sem executar).
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
      const { data } = await supabase.from("traffic_reports")
        .select("product,campaign,spend,clicks,page_views,ctr,ic,purchases,revenue")
        .eq("workspace_id", workspaceId).eq("report_date", today);
      rows = (data ?? []).map((r) => ({
        id: String(r.campaign), name: String(r.campaign), accountId: FATIAS_PRESET.accountId,
        accountName: FATIAS_PRESET.accountName, product: String(r.product),
        status: null, effectiveStatus: null, campaignName: String(r.campaign), adsetName: null,
        spend: Number(r.spend) || 0, impressions: 0, clicks: Number(r.clicks) || 0,
        ctr: Number(r.ctr) || 0, pageViews: Number(r.page_views) || 0,
        ic: Number(r.ic) || 0, sales: Number(r.purchases) || 0, pending: 0,
        revenue: Number(r.revenue) || 0, budget: null, refunded: 0, chargebacks: 0,
    campaignId: null, adsetId: null, frequency: 0, reach: 0, videoViews: 0, videoThruplay: 0,
    videoP50: 0, videoP75: 0, videoP100: 0, leads: 0, conversations: 0, fbSales: 0, rejected: 0,
    createdTime: null, bidCap: null, spendLimit: null,
      }));
    }

    for (const row of rows) {
      if (rule.product && row.product !== rule.product) continue;
      const value = metricValue(row, rule.metric);
      const conds = Array.isArray(rule.conditions) && rule.conditions.length
        ? rule.conditions as { metric: string; operator: string; threshold: number }[]
        : [{ metric: rule.metric, operator: rule.operator, threshold: Number(rule.threshold) }];
      const checks = conds.map((cd) => {
        const v = metricValue(row, cd.metric);
        return v !== null && matches(v, cd.operator, Number(cd.threshold));
      });
      const hit = rule.logic === "OU" ? checks.some(Boolean) : checks.every(Boolean);
      if (!hit || value === null) continue;

      let executed = false;
      let detail = dryRun
        ? (metaToken() ? "Dry-run: executaria no Facebook." : "Sem token do Meta: só avaliação, nada alterado no Facebook.")
        : "";
      if (!dryRun) {
        try {
          if (rule.action === "pause") await graphPostStatus(row.id, "PAUSED");
          else if (rule.action === "activate") await graphPostStatus(row.id, "ACTIVE");
          else if (rule.action === "duplicate") {
            const r = await graphPost(`${row.id}/copies`, { deep_copy: "true", status_option: "PAUSED" });
            detail = `Duplicado pausado${r.id ? ` (novo ID ${r.id})` : ""}.`;
          }
          else if ((rule.action === "budget_up" || rule.action === "budget_down") && row.budget) {
            const pct = (Number(rule.budget_percent) || 20) / 100;
            const next = row.budget * (rule.action === "budget_up" ? 1 + pct : 1 - pct);
            await graphPostBudget(row.id, next);
            detail = `Orçamento R$ ${row.budget.toFixed(2)} → R$ ${next.toFixed(2)}`;
          } else {
            detail = "Sem orçamento diário próprio (CBO): ajuste não aplicado.";
          }
          executed = detail !== "Sem orçamento diário próprio (CBO): ajuste não aplicado.";
          if (!detail) detail = "Executado no Facebook.";
        } catch (e) {
          detail = e instanceof Error ? e.message : "Erro ao executar no Facebook";
        }
      }
      const entry = {
        rule: rule.name, entityId: row.id, entityName: row.name, level,
        action: rule.action, metric: rule.metric, metricValue: value, executed, detail,
      };
      results.push(entry);
      if (admin) {
        await admin.from("tracking_rule_runs").insert({
          workspace_id: workspaceId, rule_id: rule.id, rule_name: rule.name,
          entity_id: row.id, entity_name: row.name, level, action: rule.action,
          metric_value: value, executed, detail,
        }).then(() => {}, () => {});
      }
    }
    await supabase.from("tracking_rules").update({ last_run_at: new Date().toISOString() }).eq("id", rule.id);
  }

  return NextResponse.json({ ok: true, dryRun, tokenConfigured: Boolean(metaToken()), results });
}
