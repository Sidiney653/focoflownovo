"use client";

// Traqueamento do Sidiney — estrutura equivalente à Utmify (só Meta +
// Hotmart, sem Google/TikTok/Taboola), código próprio no visual FocoFlow.
// Abas: Resumo | Meta (Contas/Campanhas/Conjuntos/Anúncios) | UTMs |
// Pedidos | Eventos | Relatórios | Regras | Taxas | Despesas |
// Notificações | Integrações. Dashboard padrão: FATIAS DE BOLO 01, com
// order bumps e upsell/downsell rastreados separados por produto.

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart3, Bell, Building2, Check, Copy, Download, FileText, Filter,
  Image as ImageIcon, Layers, Link2, Megaphone, MousePointerClick, Play,
  Plus, Radio, Receipt, RefreshCw, Scale, Settings, ShoppingBag,
  ShoppingCart, SlidersHorizontal, Trash2, TrendingUp, Wallet, XCircle, Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CountUp } from "@/components/shared/count-up";
import { createClient } from "@/lib/supabase/client";
import { COTACAO_USD_BRL } from "@/lib/trafego/seed-mes-2026-12";
import { UTM_SCRIPT, APPROVED_EVENTS, IC_EVENTS } from "@/lib/traqueamento/hotmart";
import { FATIAS_PRESET, KIND_LABEL, classifyProduct, type ProductKind } from "@/lib/traqueamento/preset";
import { PushActivate } from "./push-activate";

const WEBHOOK_URL = "https://focoflownovo.vercel.app/api/hotmart/webhook";
type Level = "account" | "campaign" | "adset" | "ad";
type Tab = "resumo" | "meta" | "utms" | "pedidos" | "eventos" | "relatorios"
  | "regras" | "taxas" | "despesas" | "notificacoes" | "integracoes";

interface Row {
  id: string; name: string; accountId: string; accountName: string; product: string;
  status: string | null; effectiveStatus: string | null;
  campaignName: string | null; adsetName: string | null;
  spend: number; impressions: number; clicks: number; ctr: number;
  pageViews: number; ic: number; sales: number; pending: number; revenue: number;
  budget: number | null; refunded: number; chargebacks: number;
}
interface EventRow {
  id: string; event_type: string; transaction: string; product_name: string | null;
  status: string | null; value: number | null; currency: string | null;
  buyer_name: string | null; buyer_email_masked: string | null;
  utm_source: string | null; utm_medium: string | null; utm_campaign: string | null;
  utm_content: string | null; utm_term: string | null; sck: string | null;
  created_at: string; event_at: string | null;
}
interface ProductAgg { product: string; kind: ProductKind; sales: number; revenueUsd: number }
interface DataPayload {
  ok: boolean; source: string; tokenConfigured: boolean; configTablesReady: boolean;
  taxRate: number; usdBrl: number; from: string; to: string;
  totals: {
    revenueUsd: number; revenueBrl: number; sales: number; spend: number; tax: number;
    clicks: number; pageViews: number; ic: number; pending: number; refunded: number;
    chargebacks: number; cancelled: number; approvedEvents: number; extraFees: number;
    productCosts: number; expenses: number; profit: number; roas: number; roi: number;
    margin: number; cpa: number | null; ticketUsd: number | null; approvalRate: number | null;
  };
  byProduct: ProductAgg[]; bumps: ProductAgg[]; upsell: ProductAgg[];
  bySource: { name: string; sales: number; revenueUsd: number; pending: number }[];
  byHour: { hour: number; sales: number; revenueUsd: number }[];
  daily: { date: string; revenueUsd: number; sales: number; spend: number; clicks: number; pageViews: number; ic: number }[];
  events: EventRow[];
  fees: Record<string, unknown>[]; expenses: Record<string, unknown>[];
}

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const div = (a: number, b: number) => (b > 0 ? a / b : null);
const moneyOrDash = (n: number | null) => (n === null ? "N/A" : brl(n));
const pct = (n: number) => `${(n * 100).toFixed(2).replace(".", ",")}%`;
const num2 = (n: number) => n.toFixed(2).replace(".", ",");
const timeOf = (iso: string) => new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
}).format(new Date(iso));

function downloadCsv(name: string, rows: (string | number)[][]) {
  const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
  const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

const TABS: { key: Tab; label: string; icon: typeof BarChart3 }[] = [
  { key: "resumo", label: "Resumo", icon: BarChart3 },
  { key: "meta", label: "Meta", icon: Megaphone },
  { key: "utms", label: "UTMs", icon: Link2 },
  { key: "pedidos", label: "Pedidos", icon: ShoppingBag },
  { key: "eventos", label: "Eventos", icon: Radio },
  { key: "relatorios", label: "Relatórios", icon: FileText },
  { key: "regras", label: "Regras", icon: Zap },
  { key: "taxas", label: "Taxas", icon: Scale },
  { key: "despesas", label: "Despesas", icon: Receipt },
  { key: "notificacoes", label: "Notificações", icon: Bell },
  { key: "integracoes", label: "Integrações", icon: Settings },
];
const LEVELS: { key: Level; label: string; icon: typeof Building2 }[] = [
  { key: "account", label: "Contas", icon: Building2 },
  { key: "campaign", label: "Campanhas", icon: Megaphone },
  { key: "adset", label: "Conjuntos", icon: Layers },
  { key: "ad", label: "Anúncios", icon: ImageIcon },
];
const LEVEL_NAME: Record<Level, string> = { account: "Conta", campaign: "Campanha", adset: "Conjunto", ad: "Anúncio" };

const EVENT_LABEL: Record<string, string> = {
  PURCHASE_APPROVED: "Venda aprovada", PURCHASE_COMPLETE: "Compra completa",
  PURCHASE_WAITING_PAYMENT: "IC · aguardando pagamento", PURCHASE_BILLET_PRINTED: "Boleto gerado",
  PURCHASE_DELAYED: "Pagamento atrasado", PURCHASE_CANCELED: "Cancelada",
  PURCHASE_CANCELLED: "Cancelada", PURCHASE_REFUNDED: "Reembolsada", PURCHASE_CHARGEBACK: "Chargeback",
};

export function TraqueamentoView({ workspaceId }: { workspaceId: string }) {
  const [tab, setTab] = useState<Tab>("resumo");
  const [dashboard, setDashboard] = useState<"fatias" | "principal">("fatias");
  const [period, setPeriod] = useState("hoje");
  const [data, setData] = useState<DataPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState<string | null>(null);

  // Meta
  const [level, setLevel] = useState<Level>("campaign");
  const [rows, setRows] = useState<Row[]>([]);
  const [source, setSource] = useState("fallback");
  const [tokenConfigured, setTokenConfigured] = useState(false);
  const [metaLoading, setMetaLoading] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [statusFilter, setStatusFilter] = useState("ativo");
  const [account, setAccount] = useState("todas");
  const [product, setProduct] = useState("todos");
  const [showColumns, setShowColumns] = useState(false);
  const [visibleCols, setVisibleCols] = useState<string[]>(() => {
    try {
      const saved = typeof window !== "undefined" ? localStorage.getItem("traq-colunas") : null;
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });

  // CRUD (regras/despesas/taxas/notificações/preferências)
  const [crud, setCrud] = useState<Record<string, Record<string, unknown>[]>>({});
  const [crudError, setCrudError] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<Record<string, unknown> | null>(null);

  const taxRate = data?.taxRate ?? 0.1382;
  const profitOf = useCallback((r: { revenue: number; spend: number }) => r.revenue - r.spend * (1 + taxRate), [taxRate]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/traqueamento/data?period=${period}&dashboard=${dashboard}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Erro ao carregar");
      setData(json); setTokenConfigured(Boolean(json.tokenConfigured));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao carregar o traqueamento");
    } finally { setLoading(false); }
  }, [period, dashboard]);

  const loadMeta = useCallback(async () => {
    setMetaLoading(true);
    try {
      const metaPeriod = period === "mes" ? "30d" : period;
      const params = new URLSearchParams({ level, period: metaPeriod, account, product, status: statusFilter, name });
      const res = await fetch(`/api/meta/insights?${params}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Erro ao carregar Meta");
      setRows(json.rows ?? []); setSource(json.source);
      setTokenConfigured(Boolean(json.tokenConfigured));
      if (json.metaError) toast.error(`Meta: ${json.metaError}. Mostrando dados gravados.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao carregar Meta");
    } finally { setMetaLoading(false); }
  }, [level, period, account, product, statusFilter, name]);

  const loadCrud = useCallback(async (table: string) => {
    const supabase = createClient();
    const { data: rowsData, error } = await supabase.from(table).select("*")
      .eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(200);
    if (error) { setCrudError("Tabelas da fase 2 ainda não criadas no Supabase. Rode a migration 0022 (SQL-PARA-RODAR-AGORA.sql) para liberar Regras, Taxas, Despesas e Notificações."); return; }
    setCrudError(null);
    setCrud((c) => ({ ...c, [table]: (rowsData ?? []) as Record<string, unknown>[] }));
  }, [workspaceId]);

  const loadPrefs = useCallback(async () => {
    const supabase = createClient();
    const { data: p } = await supabase.from("tracking_preferences").select("*")
      .eq("workspace_id", workspaceId).maybeSingle();
    if (p) {
      setPrefs(p as Record<string, unknown>);
      if (Array.isArray(p.columns) && p.columns.length) setVisibleCols(p.columns as string[]);
    }
  }, [workspaceId]);

  useEffect(() => { loadData(); }, [loadData]);
  useEffect(() => { if (tab === "meta") loadMeta(); }, [tab, loadMeta]);
  useEffect(() => { loadPrefs(); }, [loadPrefs]);
  useEffect(() => {
    const map: Partial<Record<Tab, string>> = {
      regras: "tracking_rules", despesas: "tracking_expenses",
      taxas: "tracking_fees", notificacoes: "tracking_notifications",
    };
    const table = map[tab];
    if (table) loadCrud(table);
    if (tab === "regras") loadCrud("tracking_rule_runs");
  }, [tab, loadCrud]);
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase.channel("hotmart-events-live")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "hotmart_events" }, () => { loadData(); if (tab === "meta") loadMeta(); })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [loadData, loadMeta, tab]);

  const copy = async (text: string, key: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(key); toast.success("Copiado!"); }
    catch { toast.error("Não consegui copiar; selecione e copie manualmente."); }
  };

  async function savePrefs(patch: Record<string, unknown>) {
    const supabase = createClient();
    const { error } = await supabase.from("tracking_preferences")
      .upsert({ workspace_id: workspaceId, dashboard: dashboard === "fatias" ? FATIAS_PRESET.dashboard : "Principal", ...patch },
        { onConflict: "workspace_id" });
    if (error) toast.error("Preferência salva só neste aparelho (migration 0022 pendente).");
    else loadPrefs();
  }

  const selectCls = "w-full rounded-lg border bg-background px-3 py-2 text-sm";
  const th = "whitespace-nowrap px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground";
  const td = "whitespace-nowrap px-3 py-2.5 text-sm";
  const t = data?.totals;
  const events = data?.events ?? [];

  // ---------- Colunas Meta (personalizáveis) ----------
  interface Col { key: string; label: string; def: boolean; render: (r: Row) => React.ReactNode; total?: (rows: Row[]) => React.ReactNode }
  const sum = (rows: Row[], f: (r: Row) => number) => rows.reduce((a, r) => a + f(r), 0);
  const COLS: Col[] = [
    { key: "veiculacao", label: "Veiculação", def: true, render: (r) => r.effectiveStatus ?? "—" },
    { key: "orcamento", label: "Orçamento", def: true, render: (r) => (r.budget ? `${brl(r.budget)}/dia` : "CBO/—") },
    { key: "gasto", label: "Gastos", def: true, render: (r) => brl(r.spend), total: (rs) => brl(sum(rs, (r) => r.spend)) },
    { key: "cliques", label: "Cliques", def: true, render: (r) => r.clicks, total: (rs) => sum(rs, (r) => r.clicks) },
    { key: "cpc", label: "CPC", def: true, render: (r) => moneyOrDash(div(r.spend, r.clicks)), total: (rs) => moneyOrDash(div(sum(rs, (r) => r.spend), sum(rs, (r) => r.clicks))) },
    { key: "impressoes", label: "Impressões", def: true, render: (r) => r.impressions.toLocaleString("pt-BR"), total: (rs) => sum(rs, (r) => r.impressions).toLocaleString("pt-BR") },
    { key: "ctr", label: "CTR", def: true, render: (r) => `${num2(r.ctr)}%` },
    { key: "cpm", label: "CPM", def: false, render: (r) => moneyOrDash(div(r.spend * 1000, r.impressions)) },
    { key: "visitas", label: "Vis. de pág.", def: true, render: (r) => r.pageViews, total: (rs) => sum(rs, (r) => r.pageViews) },
    { key: "cpv", label: "CPV", def: true, render: (r) => moneyOrDash(div(r.spend, r.pageViews)), total: (rs) => moneyOrDash(div(sum(rs, (r) => r.spend), sum(rs, (r) => r.pageViews))) },
    { key: "ic", label: "IC", def: true, render: (r) => r.ic, total: (rs) => sum(rs, (r) => r.ic) },
    { key: "cpi", label: "CPI", def: true, render: (r) => moneyOrDash(div(r.spend, r.ic)), total: (rs) => moneyOrDash(div(sum(rs, (r) => r.spend), sum(rs, (r) => r.ic))) },
    { key: "conversao", label: "Conversão", def: false, render: (r) => (r.pageViews ? pct(r.sales / r.pageViews) : "N/A") },
    { key: "vendas", label: "Vendas", def: true, render: (r) => r.sales, total: (rs) => sum(rs, (r) => r.sales) },
    { key: "pendentes", label: "Vendas pendentes", def: true, render: (r) => r.pending, total: (rs) => sum(rs, (r) => r.pending) },
    { key: "vendasTotais", label: "Vendas totais", def: false, render: (r) => r.sales + r.pending, total: (rs) => sum(rs, (r) => r.sales + r.pending) },
    { key: "reembolsadas", label: "Reembolsadas", def: false, render: (r) => r.refunded, total: (rs) => sum(rs, (r) => r.refunded) },
    { key: "chargeback", label: "Chargeback", def: false, render: (r) => r.chargebacks, total: (rs) => sum(rs, (r) => r.chargebacks) },
    { key: "cpa", label: "CPA", def: true, render: (r) => moneyOrDash(div(r.spend, r.sales)), total: (rs) => moneyOrDash(div(sum(rs, (r) => r.spend), sum(rs, (r) => r.sales))) },
    { key: "faturamento", label: "Faturamento", def: true, render: (r) => brl(r.revenue), total: (rs) => brl(sum(rs, (r) => r.revenue)) },
    { key: "lucro", label: "Lucro", def: true, render: (r) => <span className={profitOf(r) < 0 ? "font-semibold text-red-500" : "font-semibold text-emerald-500"}>{brl(profitOf(r))}</span>,
      total: (rs) => brl(sum(rs, (r) => r.revenue) - sum(rs, (r) => r.spend) * (1 + taxRate)) },
    { key: "margem", label: "Margem", def: false, render: (r) => (r.revenue ? pct(profitOf(r) / r.revenue) : "N/A") },
    { key: "roas", label: "ROAS", def: false, render: (r) => (r.spend ? num2(r.revenue / r.spend) : "0,00") },
    { key: "roi", label: "ROI", def: true, render: (r) => (r.spend ? num2(profitOf(r) / (r.spend * (1 + taxRate))) : "0,00") },
  ];
  const activeCols = COLS.filter((c) => (visibleCols.length ? visibleCols.includes(c.key) : c.def));

  async function toggle(row: Row) {
    const isActive = row.status === "ACTIVE" || row.effectiveStatus === "ACTIVE";
    const next = isActive ? "PAUSED" : "ACTIVE";
    if (next === "PAUSED" && !window.confirm(`Desligar "${row.name}" no Facebook agora?`)) return;
    const prev = rows;
    setToggling(row.id);
    setRows(rows.map((r) => (r.id === row.id ? { ...r, status: next, effectiveStatus: next } : r)));
    try {
      const res = await fetch("/api/meta/toggle", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ level, id: row.id, status: next }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Erro ao alterar no Facebook");
      toast.success(next === "PAUSED" ? `"${row.name}" desligado no Facebook.` : `"${row.name}" ligado no Facebook.`);
    } catch (e) {
      setRows(prev);
      toast.error(e instanceof Error ? e.message : "Não consegui alterar no Facebook.");
    } finally { setToggling(null); }
  }

  // ---------- Resumo ----------
  function renderResumo() {
    if (!t || !data) return <Card className="p-6 text-sm text-muted-foreground">{loading ? "Carregando…" : "Sem dados."}</Card>;
    const cards = [
      { label: "Faturamento líquido", value: t.revenueUsd, format: (n: number) => `${usd(n)}`, sub: `≈ ${brl(t.revenueBrl)}` },
      { label: "Gastos com anúncios", value: t.spend, format: brl, sub: `+ imposto ${brl(t.tax)}` },
      { label: "Lucro", value: t.profit, format: brl, sub: `margem ${pct(t.margin)}` },
      { label: "ROAS / ROI", value: t.roas, format: (n: number) => num2(n), sub: `ROI ${num2(t.roi)}` },
      { label: "Vendas aprovadas", value: t.sales, format: (n: number) => String(Math.round(n)), sub: `ticket ${t.ticketUsd ? usd(t.ticketUsd) : "—"}` },
      { label: "CPA", value: t.cpa ?? 0, format: (n: number) => (t.cpa ? brl(n) : "N/A"), sub: "gasto ÷ vendas" },
      { label: "Vendas pendentes (IC)", value: t.pending, format: (n: number) => String(Math.round(n)), sub: `${t.ic} IC no funil` },
      { label: "Taxa de aprovação", value: (t.approvalRate ?? 0) * 100, format: (n: number) => (t.approvalRate === null ? "—" : `${num2(n)}%`), sub: `${t.refunded} reemb. · ${t.chargebacks} chargeback` },
    ];
    const bumpsTotal = data.bumps.reduce((a, b) => ({ sales: a.sales + b.sales, revenueUsd: a.revenueUsd + b.revenueUsd }), { sales: 0, revenueUsd: 0 });
    const funnel = [
      { label: "Cliques", value: t.clicks }, { label: "Vis. página", value: t.pageViews },
      { label: "ICs", value: t.ic }, { label: "Vendas inic.", value: t.pending + t.sales },
      { label: "Vendas aprov.", value: t.sales },
    ];
    const maxFunnel = Math.max(1, ...funnel.map((f) => f.value));
    const goalRev = Number(prefs?.daily_goal_revenue) || 0;
    const goalProfit = Number(prefs?.daily_goal_profit) || 0;
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {cards.map((c, i) => (
            <Card key={c.label} className="p-4" style={{ animation: `card-in .5s ${i * 60}ms both` }}>
              <div className="text-xs uppercase tracking-wide text-muted-foreground">{c.label}</div>
              <div className="text-xl font-bold"><CountUp value={c.value} format={c.format} /></div>
              <div className="text-xs text-muted-foreground">{c.sub}</div>
            </Card>
          ))}
        </div>

        {(goalRev > 0 || goalProfit > 0) && (
          <Card className="space-y-2 p-4">
            <h3 className="font-semibold">Metas diárias</h3>
            {goalRev > 0 && <GoalBar label={`Faturamento ${brl(t.revenueBrl)} de ${brl(goalRev)}`} ratio={t.revenueBrl / goalRev} />}
            {goalProfit > 0 && <GoalBar label={`Lucro ${brl(t.profit)} de ${brl(goalProfit)}`} ratio={t.profit / goalProfit} />}
          </Card>
        )}

        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-4">
            <h3 className="mb-3 font-semibold">Funil de conversão (Meta Ads)</h3>
            {funnel.map((f) => (
              <div key={f.label} className="mb-2">
                <div className="flex justify-between text-sm"><span>{f.label}</span><strong>{f.value}</strong></div>
                <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(f.value / maxFunnel) * 100}%` }} />
                </div>
              </div>
            ))}
            <p className="mt-2 text-xs text-muted-foreground">
              Custo por visita {moneyOrDash(div(t.spend, t.pageViews))} · custo por IC {moneyOrDash(div(t.spend, t.ic))}
            </p>
          </Card>

          <Card className="p-4">
            <h3 className="mb-3 font-semibold">Vendas por produto {dashboard === "fatias" && "(FATIAS DE BOLO 01)"}</h3>
            {data.byProduct.map((p) => (
              <div key={p.product} className="flex flex-wrap items-center gap-2 border-b py-2 text-sm last:border-0">
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${p.kind === "order_bump" ? "bg-violet-500/15 text-violet-600" : p.kind === "upsell_downsell" ? "bg-sky-500/15 text-sky-600" : "bg-emerald-500/15 text-emerald-600"}`}>
                  {KIND_LABEL[p.kind]}
                </span>
                <span className="flex-1 font-medium">{p.product}</span>
                <span>{p.sales} venda(s)</span>
                <strong>{usd(p.revenueUsd)}</strong>
                <span className="text-xs text-muted-foreground">≈ {brl(p.revenueUsd * COTACAO_USD_BRL)}</span>
              </div>
            ))}
            {dashboard === "fatias" && (
              <div className="mt-3 rounded-xl bg-violet-500/10 p-3 text-sm">
                <strong>Order bumps no total:</strong> {bumpsTotal.sales} venda(s) · {usd(bumpsTotal.revenueUsd)} ≈ {brl(bumpsTotal.revenueUsd * COTACAO_USD_BRL)}
                {" "}— já somados no faturamento e no lucro, rastreados separados do produto principal.
              </div>
            )}
          </Card>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-4">
            <h3 className="mb-3 font-semibold">Vendas por fonte (UTM)</h3>
            {data.bySource.length === 0 && <p className="text-sm text-muted-foreground">Sem eventos com UTM no período. Cole o script de UTM nas páginas (aba Integrações).</p>}
            {data.bySource.map((s) => (
              <div key={s.name} className="flex justify-between border-b py-2 text-sm last:border-0">
                <span className="font-medium">{s.name}</span>
                <span>{s.sales} venda(s) · {s.pending} pendente(s) · <strong>{usd(s.revenueUsd)}</strong></span>
              </div>
            ))}
            <h3 className="mb-2 mt-4 font-semibold">Vendas por pagamento / país</h3>
            <p className="text-sm text-muted-foreground">
              {events.length ? "Detalhe por pedido na aba Pedidos (pagamento e país vêm no webhook quando a Hotmart envia)." : "Aparece quando os primeiros eventos do webhook chegarem."}
            </p>
          </Card>
          <Card className="p-4">
            <h3 className="mb-3 font-semibold">Vendas por horário</h3>
            <div className="flex h-28 items-end gap-1">
              {data.byHour.map((h) => {
                const max = Math.max(1, ...data.byHour.map((x) => x.sales));
                return (
                  <div key={h.hour} className="flex flex-1 flex-col items-center gap-1" title={`${h.hour}h: ${h.sales} venda(s)`}>
                    <div className="w-full rounded-t bg-primary/80" style={{ height: `${(h.sales / max) * 100}%`, minHeight: h.sales ? 6 : 2 }} />
                    <span className="text-[9px] text-muted-foreground">{h.hour}</span>
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Horário de Brasília, vendas aprovadas via webhook.</p>
          </Card>
        </div>
        <p className="text-xs text-muted-foreground">
          Lucro = faturamento Hotmart − gasto − imposto Meta ({pct(taxRate)})
          {t.extraFees ? ` − taxas ${brl(t.extraFees)}` : ""}{t.productCosts ? ` − custo de produtos ${brl(t.productCosts)}` : ""}
          {t.expenses ? ` − despesas ${brl(t.expenses)}` : ""}. Cotação R$ {COTACAO_USD_BRL.toFixed(2)}/US$.
          {data.source === "fallback" ? " Gasto dos dados gravados (conecte o Meta para ao vivo)." : " Gasto ao vivo do Meta."}
        </p>
      </div>
    );
  }

  // ---------- Meta ----------
  function renderMeta() {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {LEVELS.map((l) => (
            <button key={l.key} type="button" onClick={() => setLevel(l.key)}
              className={`flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-medium ${level === l.key ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"}`}>
              <l.icon className="h-4 w-4" />{l.label}
            </button>
          ))}
          <span className={`ml-auto rounded-full px-2 py-1 text-xs font-semibold ${source === "meta" ? "bg-emerald-500/15 text-emerald-600" : "bg-amber-500/15 text-amber-600"}`}>
            {source === "meta" ? "Meta ao vivo" : "Dados gravados — conecte o Meta"}
          </span>
          <Button size="sm" variant="secondary" onClick={() => setShowColumns((v) => !v)}>
            <SlidersHorizontal className="mr-1 h-4 w-4" />Personalizar colunas
          </Button>
          <Button size="sm" onClick={loadMeta} disabled={metaLoading}>
            <RefreshCw className={`mr-1 h-4 w-4 ${metaLoading ? "animate-spin" : ""}`} />Atualizar
          </Button>
        </div>

        {showColumns && (
          <Card className="flex flex-wrap gap-3 p-4">
            {COLS.map((c) => {
              const checked = visibleCols.length ? visibleCols.includes(c.key) : c.def;
              return (
                <label key={c.key} className="flex items-center gap-1.5 text-sm">
                  <input type="checkbox" checked={checked} onChange={(e) => {
                    const base = visibleCols.length ? visibleCols : COLS.filter((x) => x.def).map((x) => x.key);
                    const next = e.target.checked ? [...base, c.key] : base.filter((k) => k !== c.key);
                    setVisibleCols(next);
                    try { localStorage.setItem("traq-colunas", JSON.stringify(next)); } catch { /* ok */ }
                    savePrefs({ columns: next });
                  }} />
                  {c.label}
                </label>
              );
            })}
            <Button size="sm" variant="ghost" onClick={() => { setVisibleCols([]); try { localStorage.removeItem("traq-colunas"); } catch { /* ok */ } savePrefs({ columns: [] }); }}>
              Restaurar padrão
            </Button>
          </Card>
        )}

        <Card className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs font-medium text-muted-foreground">Nome
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Filtrar por nome" className={`${selectCls} mt-1`} />
          </label>
          <label className="text-xs font-medium text-muted-foreground">Status
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={`${selectCls} mt-1`}>
              <option value="ativo">Ativo</option><option value="todos">Todos</option>
            </select>
          </label>
          <label className="text-xs font-medium text-muted-foreground">Conta de anúncio
            <select value={account} onChange={(e) => setAccount(e.target.value)} className={`${selectCls} mt-1`}>
              <option value="todas">Qualquer</option>
              <option value="1666047994959738">CA 02 - BOLO FATIAS</option>
              <option value="1933373371372136">CA 03 - KIDS ATIVIDADES - BR</option>
            </select>
          </label>
          <label className="text-xs font-medium text-muted-foreground">Produto
            <select value={product} onChange={(e) => setProduct(e.target.value)} className={`${selectCls} mt-1`}>
              <option value="todos">Qualquer</option>
              <option value="Rebanadas de Pastel PRO">Rebanadas de Pastel PRO</option>
              <option value="Mundo de las Cápsulas">Mundo de las Cápsulas</option>
            </select>
          </label>
        </Card>

        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[1100px] border-collapse">
            <thead className="border-b bg-muted/40"><tr>
              <th className={th}>Status</th><th className={th}>{LEVEL_NAME[level]}</th>
              {activeCols.map((c) => <th key={c.key} className={th}>{c.label}</th>)}
            </tr></thead>
            <tbody>
              {rows.map((r) => {
                const isActive = r.status === "ACTIVE" || r.effectiveStatus === "ACTIVE";
                return (
                  <tr key={r.id} className="border-b last:border-0 hover:bg-muted/30">
                    <td className={td}>
                      {level === "account" ? <span className="text-muted-foreground">—</span> : (
                        <button type="button" role="switch" aria-checked={isActive}
                          aria-label={`${isActive ? "Desligar" : "Ligar"} ${r.name} no Facebook`}
                          disabled={toggling === r.id} onClick={() => toggle(r)}
                          title={isActive ? "Ativo no Facebook — toque para desligar" : "Pausado — toque para ligar"}
                          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${isActive ? "bg-primary" : "bg-muted-foreground/30"}`}>
                          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${isActive ? "left-[22px]" : "left-0.5"}`} />
                        </button>
                      )}
                    </td>
                    <td className={`${td} max-w-[260px]`}>
                      <div className="truncate font-medium" title={r.name}>{r.name}</div>
                      <div className="truncate text-xs text-muted-foreground">{r.product}{level === "ad" && r.campaignName ? ` · ${r.campaignName}` : ""}</div>
                    </td>
                    {activeCols.map((c) => <td key={c.key} className={td}>{c.render(r)}</td>)}
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr><td colSpan={2 + activeCols.length} className="px-3 py-8 text-center text-sm text-muted-foreground">
                  {metaLoading ? "Carregando…" : source === "fallback" && (level === "adset" || level === "ad")
                    ? "Sem dados gravados neste nível. Conecte o Meta em Integrações para ver ao vivo com liga/desliga no Facebook."
                    : "Nada neste filtro/período."}
                </td></tr>
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot className="border-t-2 bg-muted/40 font-semibold"><tr>
                <td className={td}>—</td>
                <td className={td}>{rows.length} {LEVEL_NAME[level].toLowerCase()}(s)</td>
                {activeCols.map((c) => <td key={c.key} className={td}>{c.total ? c.total(rows) : "—"}</td>)}
              </tr></tfoot>
            )}
          </table>
        </Card>
        <p className="text-xs text-muted-foreground">Desligar aqui desliga no Facebook na hora (com o Meta conectado). Vendas/IC/faturamento vêm do webhook da Hotmart por UTM, incluindo order bumps.</p>
      </div>
    );
  }

  // ---------- UTMs ----------
  const [utmGroup, setUtmGroup] = useState("utm_campaign");
  function renderUtms() {
    const keyOf = (e: EventRow) => (e[utmGroup as keyof EventRow] as string | null) || "Sem UTM";
    const map = new Map<string, { name: string; sales: number; revenueUsd: number; pending: number; refunded: number }>();
    for (const e of events) {
      const k = keyOf(e);
      const cur = map.get(k) ?? { name: k, sales: 0, revenueUsd: 0, pending: 0, refunded: 0 };
      if (e.event_type === "PURCHASE_APPROVED") { cur.sales += 1; cur.revenueUsd += e.currency === "USD" ? Number(e.value) || 0 : 0; }
      if (IC_EVENTS.includes(e.event_type)) cur.pending += 1;
      if (e.event_type === "PURCHASE_REFUNDED") cur.refunded += 1;
      map.set(k, cur);
    }
    const list = [...map.values()].sort((a, b) => b.revenueUsd - a.revenueUsd);
    return (
      <div className="space-y-4">
        <Card className="flex flex-wrap items-end gap-3 p-4">
          <label className="text-xs font-medium text-muted-foreground">Agrupar por
            <select value={utmGroup} onChange={(e) => setUtmGroup(e.target.value)} className={`${selectCls} mt-1`}>
              {["utm_campaign", "utm_source", "utm_medium", "utm_content", "utm_term", "sck"].map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </label>
          <Button size="sm" variant="secondary" onClick={() => downloadCsv("utms.csv",
            [["Nome", "Vendas", "Faturamento US$", "Ticket médio US$", "Pendentes", "Reembolsadas", "Taxa reembolso"],
             ...list.map((r) => [r.name, r.sales, r.revenueUsd.toFixed(2), r.sales ? (r.revenueUsd / r.sales).toFixed(2) : "0", r.pending, r.refunded, r.sales ? pct(r.refunded / r.sales) : "0%"])])}>
            <Download className="mr-1 h-4 w-4" />Exportar CSV
          </Button>
        </Card>
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[760px] border-collapse">
            <thead className="border-b bg-muted/40"><tr>
              <th className={th}>Nome</th><th className={th}>Vendas</th><th className={th}>Faturamento</th>
              <th className={th}>Ticket médio</th><th className={th}>Pendentes</th><th className={th}>Reembolsadas</th><th className={th}>Taxa reembolso</th>
            </tr></thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.name} className="border-b last:border-0">
                  <td className={`${td} max-w-[320px] truncate font-medium`} title={r.name}>{r.name}</td>
                  <td className={td}>{r.sales}</td><td className={td}>{usd(r.revenueUsd)}</td>
                  <td className={td}>{r.sales ? usd(r.revenueUsd / r.sales) : "—"}</td>
                  <td className={td}>{r.pending}</td><td className={td}>{r.refunded}</td>
                  <td className={td}>{r.sales ? pct(r.refunded / r.sales) : "—"}</td>
                </tr>
              ))}
              {list.length === 0 && <tr><td colSpan={7} className="px-3 py-8 text-center text-sm text-muted-foreground">Sem eventos no período. As UTMs chegam com as vendas do webhook (script em Integrações).</td></tr>}
            </tbody>
          </table>
        </Card>
      </div>
    );
  }

  // ---------- Pedidos / Eventos ----------
  const [pedidoStatus, setPedidoStatus] = useState("todos");
  const [pedidoBusca, setPedidoBusca] = useState("");
  const [pedidoAberto, setPedidoAberto] = useState<string | null>(null);
  function renderPedidos() {
    const list = events.filter((e) =>
      (pedidoStatus === "todos" || e.event_type === pedidoStatus) &&
      (!pedidoBusca || `${e.transaction} ${e.buyer_name ?? ""} ${e.product_name ?? ""}`.toLowerCase().includes(pedidoBusca.toLowerCase())));
    return (
      <div className="space-y-4">
        <Card className="grid gap-3 p-4 sm:grid-cols-3">
          <label className="text-xs font-medium text-muted-foreground">Status
            <select value={pedidoStatus} onChange={(e) => setPedidoStatus(e.target.value)} className={`${selectCls} mt-1`}>
              <option value="todos">Todos</option>
              {Object.entries(EVENT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="text-xs font-medium text-muted-foreground">Buscar (pedido, cliente, produto)
            <input value={pedidoBusca} onChange={(e) => setPedidoBusca(e.target.value)} className={`${selectCls} mt-1`} placeholder="Buscar…" />
          </label>
          <div className="flex items-end">
            <Button size="sm" variant="secondary" onClick={() => downloadCsv("pedidos.csv",
              [["Status", "Pedido", "Data", "Cliente", "Produto", "Tipo", "Valor", "Moeda", "UTM Source", "UTM Campaign", "UTM Content"],
               ...list.map((e) => [EVENT_LABEL[e.event_type] ?? e.event_type, e.transaction, timeOf(e.event_at ?? e.created_at),
                 e.buyer_name ?? "", e.product_name ?? "", KIND_LABEL[classifyProduct(e.product_name).kind],
                 e.value ?? "", e.currency ?? "", e.utm_source ?? "", e.utm_campaign ?? "", e.utm_content ?? ""])])}>
              <Download className="mr-1 h-4 w-4" />Exportar pedidos
            </Button>
          </div>
        </Card>
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[980px] border-collapse">
            <thead className="border-b bg-muted/40"><tr>
              <th className={th}>Status</th><th className={th}>Pedido</th><th className={th}>Data</th>
              <th className={th}>Cliente</th><th className={th}>Produto</th><th className={th}>Valor líquido</th>
              <th className={th}>UTM Campaign</th><th className={th}>Detalhes</th>
            </tr></thead>
            <tbody>
              {list.map((e) => {
                const kind = classifyProduct(e.product_name).kind;
                return (
                  <Fragment key={e.id}>
                    <tr className="border-b last:border-0">
                      <td className={td}><EventBadge type={e.event_type} /></td>
                      <td className={td}>{e.transaction}</td>
                      <td className={td}>{timeOf(e.event_at ?? e.created_at)}</td>
                      <td className={td}>{e.buyer_name ?? "—"}<div className="text-xs text-muted-foreground">{e.buyer_email_masked ?? ""}</div></td>
                      <td className={`${td} max-w-[240px]`}>
                        <div className="truncate font-medium" title={e.product_name ?? ""}>{e.product_name ?? "—"}</div>
                        <span className="text-[11px] font-semibold text-violet-600">{kind === "order_bump" ? "ORDER BUMP" : kind === "upsell_downsell" ? "UPSELL/DOWNSELL" : ""}</span>
                      </td>
                      <td className={td}>{e.value !== null ? (e.currency === "USD" ? `${usd(e.value)} ≈ ${brl(e.value * COTACAO_USD_BRL)}` : brl(e.value)) : "—"}</td>
                      <td className={`${td} max-w-[200px] truncate`} title={e.utm_campaign ?? ""}>{e.utm_campaign ?? "Sem UTM"}</td>
                      <td className={td}>
                        <Button size="sm" variant="ghost" onClick={() => setPedidoAberto(pedidoAberto === e.id ? null : e.id)}>Ver</Button>
                      </td>
                    </tr>
                    {pedidoAberto === e.id && (
                      <tr key={`${e.id}-d`} className="border-b bg-muted/30">
                        <td colSpan={8} className="px-3 py-3 text-xs text-muted-foreground">
                          utm_source: {e.utm_source ?? "—"} · utm_medium: {e.utm_medium ?? "—"} · utm_content: {e.utm_content ?? "—"} ·
                          utm_term: {e.utm_term ?? "—"} · sck: {e.sck ?? "—"} · status Hotmart: {e.status ?? "—"}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {list.length === 0 && <tr><td colSpan={8} className="px-3 py-8 text-center text-sm text-muted-foreground">Nenhum pedido no período/filtro. Pedidos chegam em tempo real pelo webhook, incluindo order bumps.</td></tr>}
            </tbody>
          </table>
        </Card>
      </div>
    );
  }

  function renderEventos() {
    const counts = [
      { label: "IC (aguardando pagamento)", value: events.filter((e) => IC_EVENTS.includes(e.event_type)).length },
      { label: "Vendas aprovadas", value: events.filter((e) => e.event_type === "PURCHASE_APPROVED").length },
      { label: "Compras completas", value: events.filter((e) => e.event_type === "PURCHASE_COMPLETE").length },
      { label: "Canceladas", value: events.filter((e) => ["PURCHASE_CANCELED", "PURCHASE_CANCELLED"].includes(e.event_type)).length },
      { label: "Reembolsadas", value: events.filter((e) => e.event_type === "PURCHASE_REFUNDED").length },
      { label: "Chargeback", value: events.filter((e) => e.event_type === "PURCHASE_CHARGEBACK").length },
    ];
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
          {counts.map((c) => (
            <Card key={c.label} className="p-4">
              <div className="text-xs uppercase tracking-wide text-muted-foreground">{c.label}</div>
              <div className="text-2xl font-bold">{c.value}</div>
            </Card>
          ))}
        </div>
        <Card className="p-4">
          <h3 className="mb-2 flex items-center gap-2 font-semibold"><Radio className="h-4 w-4" />Eventos recebidos em tempo real</h3>
          {events.length === 0 && <p className="text-sm text-muted-foreground">Nenhum evento ainda. O webhook já está ativo na Hotmart; o próximo IC ou venda aparece aqui na hora.</p>}
          {events.slice(0, 100).map((e) => (
            <div key={e.id} className="flex flex-wrap items-center gap-2 border-b py-2 text-sm last:border-0">
              <span className="text-muted-foreground">{timeOf(e.event_at ?? e.created_at)}</span>
              <EventBadge type={e.event_type} />
              <span className="font-medium">{e.product_name ?? "Produto"}</span>
              {classifyProduct(e.product_name).kind === "order_bump" && <span className="text-[11px] font-semibold text-violet-600">ORDER BUMP</span>}
              {e.value !== null && <span>{e.currency === "USD" ? `${usd(e.value)} ≈ ${brl(e.value * COTACAO_USD_BRL)}` : brl(e.value)}</span>}
              {e.utm_campaign && <span className="truncate text-xs text-muted-foreground">{e.utm_campaign}{e.utm_content ? ` · ${e.utm_content}` : ""}</span>}
            </div>
          ))}
        </Card>
      </div>
    );
  }

  // ---------- Relatórios ----------
  const [reportGroup, setReportGroup] = useState("dia");
  function renderRelatorios() {
    const daily = data?.daily ?? [];
    const grouped = new Map<string, { label: string; revenueUsd: number; sales: number; spend: number; clicks: number; pageViews: number; ic: number }>();
    for (const d of daily) {
      const label = reportGroup === "mes" ? d.date.slice(0, 7)
        : reportGroup === "semana" ? `Semana de ${d.date}` : d.date;
      const key = reportGroup === "semana"
        ? (() => { const dt = new Date(`${d.date}T12:00:00Z`); dt.setUTCDate(dt.getUTCDate() - dt.getUTCDay()); return dt.toISOString().slice(0, 10); })()
        : label;
      const cur = grouped.get(key) ?? { label: reportGroup === "semana" ? `Semana de ${key}` : label, revenueUsd: 0, sales: 0, spend: 0, clicks: 0, pageViews: 0, ic: 0 };
      cur.revenueUsd += d.revenueUsd; cur.sales += d.sales; cur.spend += d.spend;
      cur.clicks += d.clicks; cur.pageViews += d.pageViews; cur.ic += d.ic;
      grouped.set(key, cur);
    }
    const list = [...grouped.values()];
    const rowCalc = (r: (typeof list)[number]) => {
      const revenueBrl = r.revenueUsd * COTACAO_USD_BRL;
      const profit = revenueBrl - r.spend * (1 + taxRate);
      return { revenueBrl, profit, roas: r.spend ? revenueBrl / r.spend : 0, cpa: r.sales ? r.spend / r.sales : null };
    };
    return (
      <div className="space-y-4">
        <Card className="flex flex-wrap items-end gap-3 p-4">
          <label className="text-xs font-medium text-muted-foreground">Agrupar por
            <select value={reportGroup} onChange={(e) => setReportGroup(e.target.value)} className={`${selectCls} mt-1`}>
              <option value="dia">Dia</option><option value="semana">Semana</option><option value="mes">Mês</option>
            </select>
          </label>
          <Button size="sm" variant="secondary" onClick={() => downloadCsv("relatorio-traqueamento.csv",
            [["Data", "Faturamento US$", "Faturamento R$", "Gastos R$", "Lucro R$", "ROAS", "Vendas", "CPA R$", "Ticket US$", "Cliques", "Visitas", "IC"],
             ...list.map((r) => { const c = rowCalc(r); return [r.label, r.revenueUsd.toFixed(2), c.revenueBrl.toFixed(2), r.spend.toFixed(2), c.profit.toFixed(2), c.roas.toFixed(2), r.sales, c.cpa?.toFixed(2) ?? "", r.sales ? (r.revenueUsd / r.sales).toFixed(2) : "", r.clicks, r.pageViews, r.ic]; })])}>
            <Download className="mr-1 h-4 w-4" />Exportar CSV
          </Button>
        </Card>
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[900px] border-collapse">
            <thead className="border-b bg-muted/40"><tr>
              <th className={th}>Data</th><th className={th}>Faturamento</th><th className={th}>Gastos</th>
              <th className={th}>Lucro</th><th className={th}>ROAS</th><th className={th}>Margem</th>
              <th className={th}>Vendas</th><th className={th}>CPA</th><th className={th}>Ticket médio</th>
              <th className={th}>Cliques</th><th className={th}>Visitas</th><th className={th}>IC</th>
            </tr></thead>
            <tbody>
              {list.map((r) => { const c = rowCalc(r); return (
                <tr key={r.label} className="border-b last:border-0">
                  <td className={`${td} font-medium`}>{r.label}</td>
                  <td className={td}>{usd(r.revenueUsd)}<div className="text-xs text-muted-foreground">≈ {brl(c.revenueBrl)}</div></td>
                  <td className={td}>{brl(r.spend)}</td>
                  <td className={`${td} font-semibold ${c.profit < 0 ? "text-red-500" : "text-emerald-500"}`}>{brl(c.profit)}</td>
                  <td className={td}>{num2(c.roas)}</td>
                  <td className={td}>{c.revenueBrl ? pct(c.profit / c.revenueBrl) : "—"}</td>
                  <td className={td}>{r.sales}</td>
                  <td className={td}>{moneyOrDash(c.cpa)}</td>
                  <td className={td}>{r.sales ? usd(r.revenueUsd / r.sales) : "—"}</td>
                  <td className={td}>{r.clicks}</td><td className={td}>{r.pageViews}</td><td className={td}>{r.ic}</td>
                </tr> ); })}
              {list.length === 0 && <tr><td colSpan={12} className="px-3 py-8 text-center text-sm text-muted-foreground">Sem dados no período.</td></tr>}
            </tbody>
          </table>
        </Card>
      </div>
    );
  }

  // ---------- CRUD genérico ----------
  async function crudInsert(table: string, values: Record<string, unknown>) {
    const supabase = createClient();
    const { error } = await supabase.from(table).insert({ workspace_id: workspaceId, ...values });
    if (error) { toast.error(`Não consegui salvar: ${error.message}`); return false; }
    toast.success("Salvo!"); loadCrud(table); loadData(); return true;
  }
  async function crudUpdate(table: string, id: string, values: Record<string, unknown>) {
    const supabase = createClient();
    const { error } = await supabase.from(table).update(values).eq("id", id);
    if (error) { toast.error(`Não consegui salvar: ${error.message}`); return false; }
    loadCrud(table); loadData(); return true;
  }
  async function crudDelete(table: string, id: string) {
    if (!window.confirm("Excluir este item?")) return;
    const supabase = createClient();
    const { error } = await supabase.from(table).delete().eq("id", id);
    if (error) { toast.error(`Não consegui excluir: ${error.message}`); return; }
    toast.success("Excluído."); loadCrud(table); loadData();
  }
  const migrationNotice = crudError ? (
    <Card className="border-amber-500/40 p-3 text-sm">{crudError}</Card>
  ) : null;

  // ---------- Regras ----------
  const [ruleForm, setRuleForm] = useState({ name: "", level: "campaign", action: "pause", metric: "cpi", operator: ">", threshold: "", budget_percent: "20", period: "hoje", frequency_minutes: "60" });
  const [ruleResults, setRuleResults] = useState<Record<string, unknown>[] | null>(null);
  const [runningRules, setRunningRules] = useState(false);
  async function runRules(dryRun: boolean) {
    setRunningRules(true);
    try {
      const res = await fetch("/api/traqueamento/rules/run", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ dryRun }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Erro ao executar regras");
      setRuleResults(json.results ?? []);
      toast.success(json.dryRun ? "Avaliação concluída (dry-run, nada alterado no Facebook)." : "Regras executadas no Facebook.");
      loadCrud("tracking_rules"); loadCrud("tracking_rule_runs");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erro nas regras"); }
    finally { setRunningRules(false); }
  }
  function renderRegras() {
    const rules = crud.tracking_rules ?? [];
    const runs = crud.tracking_rule_runs ?? [];
    const actionLabel: Record<string, string> = { pause: "Pausar", activate: "Ativar", budget_up: "Aumentar orçamento", budget_down: "Diminuir orçamento" };
    return (
      <div className="space-y-4">
        {migrationNotice}
        <Card className="space-y-3 p-4">
          <h3 className="font-semibold">Nova regra (Meta)</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs font-medium text-muted-foreground">Nome
              <input value={ruleForm.name} onChange={(e) => setRuleForm({ ...ruleForm, name: e.target.value })} className={`${selectCls} mt-1`} placeholder="Ex.: Pausar CPI alto" /></label>
            <label className="text-xs font-medium text-muted-foreground">Aplicar a
              <select value={ruleForm.level} onChange={(e) => setRuleForm({ ...ruleForm, level: e.target.value })} className={`${selectCls} mt-1`}>
                <option value="campaign">Campanhas</option><option value="adset">Conjuntos</option><option value="ad">Anúncios</option></select></label>
            <label className="text-xs font-medium text-muted-foreground">Ação
              <select value={ruleForm.action} onChange={(e) => setRuleForm({ ...ruleForm, action: e.target.value })} className={`${selectCls} mt-1`}>
                {Object.entries(actionLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="text-xs font-medium text-muted-foreground">% orçamento
              <input type="number" value={ruleForm.budget_percent} onChange={(e) => setRuleForm({ ...ruleForm, budget_percent: e.target.value })} className={`${selectCls} mt-1`} /></label>
            <label className="text-xs font-medium text-muted-foreground">Métrica
              <select value={ruleForm.metric} onChange={(e) => setRuleForm({ ...ruleForm, metric: e.target.value })} className={`${selectCls} mt-1`}>
                {[["spend", "Gasto"], ["cpc", "CPC"], ["ctr", "CTR"], ["cpv", "CPV"], ["cpi", "CPI (custo por IC)"], ["cpa", "CPA"], ["roas", "ROAS"], ["roi", "ROI"], ["profit", "Lucro"], ["sales", "Vendas"], ["ic", "IC"]]
                  .map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="text-xs font-medium text-muted-foreground">Condição
              <select value={ruleForm.operator} onChange={(e) => setRuleForm({ ...ruleForm, operator: e.target.value })} className={`${selectCls} mt-1`}>
                {[">", ">=", "<", "<=", "="].map((o) => <option key={o} value={o}>{o}</option>)}</select></label>
            <label className="text-xs font-medium text-muted-foreground">Valor
              <input type="number" step="0.01" value={ruleForm.threshold} onChange={(e) => setRuleForm({ ...ruleForm, threshold: e.target.value })} className={`${selectCls} mt-1`} placeholder="Ex.: 9.78" /></label>
            <label className="text-xs font-medium text-muted-foreground">Período / frequência
              <div className="mt-1 flex gap-2">
                <select value={ruleForm.period} onChange={(e) => setRuleForm({ ...ruleForm, period: e.target.value })} className={selectCls}>
                  <option value="hoje">Hoje</option><option value="ontem">Ontem</option><option value="7d">7 dias</option><option value="30d">30 dias</option></select>
                <select value={ruleForm.frequency_minutes} onChange={(e) => setRuleForm({ ...ruleForm, frequency_minutes: e.target.value })} className={selectCls}>
                  <option value="30">30 min</option><option value="60">1 hora</option><option value="360">6 horas</option><option value="1440">1 dia</option></select>
              </div></label>
          </div>
          <Button size="sm" onClick={async () => {
            if (!ruleForm.name.trim() || ruleForm.threshold === "") { toast.error("Preencha nome e valor da condição."); return; }
            const ok = await crudInsert("tracking_rules", {
              name: ruleForm.name.trim(), level: ruleForm.level, action: ruleForm.action,
              metric: ruleForm.metric, operator: ruleForm.operator, threshold: Number(ruleForm.threshold),
              budget_percent: Number(ruleForm.budget_percent) || null, period: ruleForm.period,
              frequency_minutes: Number(ruleForm.frequency_minutes), product: "Rebanadas de Pastel PRO",
            });
            if (ok) setRuleForm({ ...ruleForm, name: "", threshold: "" });
          }}><Plus className="mr-1 h-4 w-4" />Criar regra</Button>
        </Card>

        <Card className="space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold">Suas regras</h3>
            <span className="ml-auto flex gap-2">
              <Button size="sm" variant="secondary" disabled={runningRules} onClick={() => runRules(true)}>
                <Play className="mr-1 h-4 w-4" />Avaliar (dry-run)</Button>
              <Button size="sm" disabled={runningRules || !tokenConfigured} title={tokenConfigured ? "" : "Conecte o Meta para executar de verdade"}
                onClick={() => { if (window.confirm("Executar as regras no Facebook agora?")) runRules(false); }}>
                <Zap className="mr-1 h-4 w-4" />Executar no Facebook</Button>
            </span>
          </div>
          {!tokenConfigured && <p className="text-xs text-muted-foreground">Sem o token do Meta, as regras só avaliam (dry-run) e registram o que fariam. Conecte em Integrações para executar de verdade.</p>}
          {rules.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma regra criada.</p>}
          {rules.map((r) => (
            <div key={String(r.id)} className="flex flex-wrap items-center gap-2 border-b py-2 text-sm last:border-0">
              <button type="button" role="switch" aria-checked={Boolean(r.active)}
                onClick={() => crudUpdate("tracking_rules", String(r.id), { active: !r.active })}
                className={`relative h-6 w-11 rounded-full ${r.active ? "bg-primary" : "bg-muted-foreground/30"}`}>
                <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${r.active ? "left-[22px]" : "left-0.5"}`} />
              </button>
              <span className="font-medium">{String(r.name)}</span>
              <span className="text-muted-foreground">
                {actionLabel[String(r.action)]} {String(r.level)} se {String(r.metric)} {String(r.operator)} {String(r.threshold)} ({String(r.period)})
              </span>
              {r.last_run_at ? <span className="text-xs text-muted-foreground">última avaliação {timeOf(String(r.last_run_at))}</span> : null}
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => crudDelete("tracking_rules", String(r.id))}>
                <Trash2 className="h-4 w-4" /></Button>
            </div>
          ))}
          {ruleResults !== null && (
            <div className="rounded-xl bg-muted/50 p-3 text-sm">
              <strong>Resultado da avaliação:</strong>
              {ruleResults.length === 0 ? " nenhuma campanha/conjunto/anúncio bateu nas condições." :
                ruleResults.map((r, i) => (
                  <div key={i} className="mt-1">
                    {String(r.rule)} → {String(r.entityName ?? r.error ?? "")}
                    {r.metricValue !== undefined ? ` (${String(r.metric)} = ${num2(Number(r.metricValue))})` : ""}
                    {" — "}{String(r.detail ?? "")}{r.executed ? " ✓ executado" : ""}
                  </div>
                ))}
            </div>
          )}
          {runs.length > 0 && (
            <div>
              <h4 className="mb-1 mt-3 text-sm font-semibold">Histórico de execuções</h4>
              {runs.slice(0, 20).map((r) => (
                <div key={String(r.id)} className="border-b py-1.5 text-xs text-muted-foreground last:border-0">
                  {timeOf(String(r.created_at))} · {String(r.rule_name)} → {String(r.entity_name)} · {String(r.action)}
                  {r.executed ? " · executado" : " · dry-run"} · {String(r.detail ?? "")}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    );
  }

  // ---------- Taxas ----------
  const [taxForm, setTaxForm] = useState({ metaTax: "", feeName: "", feePercent: "", feeAmount: "", costProduct: FATIAS_PRESET.products[0].name, costAmount: "" });
  function renderTaxas() {
    const fees = crud.tracking_fees ?? [];
    return (
      <div className="space-y-4">
        {migrationNotice}
        <Card className="space-y-3 p-4">
          <h3 className="font-semibold">Imposto sobre gastos com anúncios (Meta Ads)</h3>
          <p className="text-sm text-muted-foreground">Aplicado no lucro: hoje <strong>{pct(taxRate)}</strong>. Ajuste quando o Gerenciador mostrar outro valor.</p>
          <div className="flex gap-2">
            <input type="number" step="0.01" value={taxForm.metaTax} onChange={(e) => setTaxForm({ ...taxForm, metaTax: e.target.value })}
              className={`${selectCls} max-w-[180px]`} placeholder="Ex.: 13,82" />
            <Button size="sm" onClick={async () => {
              const value = Number(taxForm.metaTax.replace(",", "."));
              if (!value && value !== 0) { toast.error("Informe o percentual."); return; }
              const existing = fees.find((f) => f.kind === "meta_tax");
              if (existing) await crudUpdate("tracking_fees", String(existing.id), { percent: value, active: true });
              else await crudInsert("tracking_fees", { kind: "meta_tax", name: "Imposto Meta Ads", percent: value });
            }}>Salvar imposto</Button>
          </div>
        </Card>
        <Card className="space-y-3 p-4">
          <h3 className="font-semibold">Taxas adicionais</h3>
          <div className="grid gap-3 sm:grid-cols-4">
            <input value={taxForm.feeName} onChange={(e) => setTaxForm({ ...taxForm, feeName: e.target.value })} className={selectCls} placeholder="Nome da taxa" />
            <input type="number" step="0.01" value={taxForm.feePercent} onChange={(e) => setTaxForm({ ...taxForm, feePercent: e.target.value })} className={selectCls} placeholder="% do faturamento" />
            <input type="number" step="0.01" value={taxForm.feeAmount} onChange={(e) => setTaxForm({ ...taxForm, feeAmount: e.target.value })} className={selectCls} placeholder="Valor fixo R$" />
            <Button size="sm" onClick={async () => {
              if (!taxForm.feeName.trim()) { toast.error("Dê um nome à taxa."); return; }
              const ok = await crudInsert("tracking_fees", { kind: "fee", name: taxForm.feeName.trim(),
                percent: taxForm.feePercent ? Number(taxForm.feePercent) : null,
                amount: taxForm.feeAmount ? Number(taxForm.feeAmount) : null });
              if (ok) setTaxForm({ ...taxForm, feeName: "", feePercent: "", feeAmount: "" });
            }}><Plus className="mr-1 h-4 w-4" />Adicionar taxa</Button>
          </div>
          {fees.filter((f) => f.kind === "fee").map((f) => (
            <div key={String(f.id)} className="flex items-center gap-2 border-b py-2 text-sm last:border-0">
              <span className="font-medium">{String(f.name)}</span>
              <span className="text-muted-foreground">{f.percent ? `${f.percent}% do faturamento` : ""}{f.amount ? ` ${brl(Number(f.amount))}` : ""}</span>
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => crudDelete("tracking_fees", String(f.id))}><Trash2 className="h-4 w-4" /></Button>
            </div>
          ))}
        </Card>
        <Card className="space-y-3 p-4">
          <h3 className="font-semibold">Custo de produtos (por venda)</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <select value={taxForm.costProduct} onChange={(e) => setTaxForm({ ...taxForm, costProduct: e.target.value })} className={selectCls}>
              {FATIAS_PRESET.products.map((p) => <option key={p.name} value={p.name}>{p.name} ({KIND_LABEL[p.kind]})</option>)}
            </select>
            <input type="number" step="0.01" value={taxForm.costAmount} onChange={(e) => setTaxForm({ ...taxForm, costAmount: e.target.value })} className={selectCls} placeholder="Custo por venda R$" />
            <Button size="sm" onClick={async () => {
              if (!taxForm.costAmount) { toast.error("Informe o custo."); return; }
              const ok = await crudInsert("tracking_fees", { kind: "product_cost", name: `Custo ${taxForm.costProduct}`,
                product: taxForm.costProduct, amount: Number(taxForm.costAmount) });
              if (ok) setTaxForm({ ...taxForm, costAmount: "" });
            }}><Plus className="mr-1 h-4 w-4" />Salvar custo</Button>
          </div>
          {fees.filter((f) => f.kind === "product_cost").map((f) => (
            <div key={String(f.id)} className="flex items-center gap-2 border-b py-2 text-sm last:border-0">
              <span className="font-medium">{String(f.product)}</span>
              <span className="text-muted-foreground">{brl(Number(f.amount))} por venda</span>
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => crudDelete("tracking_fees", String(f.id))}><Trash2 className="h-4 w-4" /></Button>
            </div>
          ))}
        </Card>
      </div>
    );
  }

  // ---------- Despesas ----------
  const [expenseForm, setExpenseForm] = useState({ description: "", category: "Ferramentas", amount: "", expense_date: new Date().toISOString().slice(0, 10), recurrence: "unica" });
  function renderDespesas() {
    const list = crud.tracking_expenses ?? [];
    const total = list.reduce((a, e) => a + (Number(e.amount) || 0), 0);
    return (
      <div className="space-y-4">
        {migrationNotice}
        <Card className="space-y-3 p-4">
          <h3 className="font-semibold">Nova despesa</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <input value={expenseForm.description} onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })} className={selectCls} placeholder="Descrição (ex.: Utmify)" />
            <select value={expenseForm.category} onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })} className={selectCls}>
              {["Ferramentas", "Equipe", "Impostos", "Escritório", "Outros"].map((c) => <option key={c}>{c}</option>)}
            </select>
            <input type="number" step="0.01" value={expenseForm.amount} onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })} className={selectCls} placeholder="Valor R$" />
            <input type="date" value={expenseForm.expense_date} onChange={(e) => setExpenseForm({ ...expenseForm, expense_date: e.target.value })} className={selectCls} />
            <select value={expenseForm.recurrence} onChange={(e) => setExpenseForm({ ...expenseForm, recurrence: e.target.value })} className={selectCls}>
              <option value="unica">Única</option><option value="mensal">Mensal</option><option value="anual">Anual</option>
            </select>
          </div>
          <Button size="sm" onClick={async () => {
            if (!expenseForm.description.trim() || !expenseForm.amount) { toast.error("Preencha descrição e valor."); return; }
            const ok = await crudInsert("tracking_expenses", { ...expenseForm, amount: Number(expenseForm.amount) });
            if (ok) setExpenseForm({ ...expenseForm, description: "", amount: "" });
          }}><Plus className="mr-1 h-4 w-4" />Adicionar despesa</Button>
        </Card>
        <Card className="p-4">
          <div className="mb-2 flex justify-between"><h3 className="font-semibold">Despesas</h3><strong>Total: {brl(total)}</strong></div>
          {list.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma despesa cadastrada. Despesas do período entram no lucro do Resumo.</p>}
          {list.map((e) => (
            <div key={String(e.id)} className="flex flex-wrap items-center gap-2 border-b py-2 text-sm last:border-0">
              <span className="font-medium">{String(e.description)}</span>
              <span className="text-muted-foreground">{String(e.category)} · {String(e.expense_date)} · {String(e.recurrence)}</span>
              <strong className="ml-auto">{brl(Number(e.amount))}</strong>
              <Button size="sm" variant="ghost" onClick={() => crudDelete("tracking_expenses", String(e.id))}><Trash2 className="h-4 w-4" /></Button>
            </div>
          ))}
        </Card>
      </div>
    );
  }

  // ---------- Notificações ----------
  function renderNotificacoes() {
    const configs = crud.tracking_notifications ?? [];
    const channels = [["app", "No app (FocoFlow)"], ["email", "E-mail"], ["whatsapp", "WhatsApp"], ["push", "Push"]] as const;
    const evts = [["sale", "Nova venda aprovada"], ["pending", "Venda pendente (IC)"], ["refund", "Reembolso"],
      ["chargeback", "Chargeback"], ["goal", "Meta diária atingida"], ["rule", "Regra executada"], ["integration_error", "Erro de integração"]] as const;
    const isOn = (channel: string, event: string) =>
      configs.find((c) => c.channel === channel && c.event === event)?.active !== false &&
      configs.some((c) => c.channel === channel && c.event === event)
        ? Boolean(configs.find((c) => c.channel === channel && c.event === event)?.active)
        : channel === "app";
    async function toggleNotif(channel: string, event: string) {
      const supabase = createClient();
      const { error } = await supabase.from("tracking_notifications").upsert(
        { workspace_id: workspaceId, channel, event, active: !isOn(channel, event) },
        { onConflict: "workspace_id,channel,event" });
      if (error) toast.error(`Não consegui salvar: ${error.message}`);
      else loadCrud("tracking_notifications");
    }
    return (
      <div className="space-y-4">
        <PushActivate workspaceId={workspaceId} />
        {migrationNotice}
        <Card className="overflow-x-auto p-4">
          <h3 className="mb-3 font-semibold">Canais e eventos</h3>
          <table className="w-full min-w-[640px] border-collapse">
            <thead><tr><th className={th}>Evento</th>{channels.map(([k, v]) => <th key={k} className={th}>{v}</th>)}</tr></thead>
            <tbody>
              {evts.map(([event, label]) => (
                <tr key={event} className="border-b last:border-0">
                  <td className={`${td} font-medium`}>{label}</td>
                  {channels.map(([channel]) => (
                    <td key={channel} className={td}>
                      <button type="button" role="switch" aria-checked={isOn(channel, event)}
                        aria-label={`${label} via ${channel}`} onClick={() => toggleNotif(channel, event)}
                        className={`relative h-6 w-11 rounded-full ${isOn(channel, event) ? "bg-primary" : "bg-muted-foreground/30"}`}>
                        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${isOn(channel, event) ? "left-[22px]" : "left-0.5"}`} />
                      </button>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-muted-foreground">
            No app: os eventos aparecem em tempo real nas abas Eventos/Pedidos e nos alertas do Análise de Campanha.
            Push: só venda aprovada vibra no celular ativado acima (IC não notifica), respeitando o interruptor Push.
            E-mail/WhatsApp ficam configurados aqui; o envio externo é ligado com o provedor que você escolher.
          </p>
        </Card>
        <Card className="p-4">
          <h3 className="mb-2 font-semibold">Histórico recente</h3>
          {events.slice(0, 20).map((e) => (
            <div key={e.id} className="flex flex-wrap gap-2 border-b py-2 text-sm last:border-0">
              <span className="text-muted-foreground">{timeOf(e.event_at ?? e.created_at)}</span>
              <EventBadge type={e.event_type} />
              <span>{e.product_name ?? ""}</span>
              {e.value !== null && <strong>{e.currency === "USD" ? usd(e.value) : brl(e.value)}</strong>}
            </div>
          ))}
          {events.length === 0 && <p className="text-sm text-muted-foreground">Sem eventos ainda.</p>}
        </Card>
      </div>
    );
  }

  // ---------- Integrações ----------
  const [utmGen, setUtmGen] = useState({ url: "https://rebanadasdepastel.vercel.app/", source: "facebook", medium: "{{adset.name}}", campaign: "{{campaign.name}}", content: "{{ad.name}}" });
  const [goalForm, setGoalForm] = useState({ revenue: "", profit: "" });
  function renderIntegracoes() {
    const generated = `${utmGen.url}${utmGen.url.includes("?") ? "&" : "?"}utm_source=${encodeURIComponent(utmGen.source)}&utm_medium=${encodeURIComponent(utmGen.medium)}&utm_campaign=${encodeURIComponent(utmGen.campaign)}&utm_content=${encodeURIComponent(utmGen.content)}`;
    return (
      <div className="space-y-4">
        <Card className="space-y-3 p-4">
          <h3 className="font-semibold">Integrações</h3>
          {[
            { name: "Hotmart (webhook — todos os produtos, incl. order bumps e upsell/downsell)", ok: true, detail: "Ativo — IC e vendas em tempo real." },
            { name: "Meta Ads (contas/campanhas/conjuntos/anúncios + liga/desliga + regras)", ok: tokenConfigured, detail: tokenConfigured ? "Conectado — dados ao vivo." : "Pendente — falta o token (passo a passo abaixo)." },
            { name: "Pixel PIXEL FATIAS DE BOLO (1719147119065154)", ok: true, detail: "Eventos PageView, ViewContent, InitiateCheckout e Purchase no Gerenciador de Eventos. Domínios de cápsula bloqueados nele." },
            { name: "Pixel PIXEL CAPSULA (962658423276065)", ok: true, detail: "Campanhas de cápsulas na conta KIDS." },
          ].map((i) => (
            <div key={i.name} className="flex flex-wrap items-center gap-2 border-b pb-3 text-sm last:border-0 last:pb-0">
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${i.ok ? "bg-emerald-500/15 text-emerald-600" : "bg-amber-500/15 text-amber-600"}`}>
                {i.ok ? "Conectado" : "Pendente"}</span>
              <span className="font-medium">{i.name}</span>
              <span className="text-muted-foreground">{i.detail}</span>
            </div>
          ))}
        </Card>

        {!tokenConfigured && (
          <Card className="space-y-3 p-4">
            <h3 className="font-semibold">Conectar o Meta (uma vez, ~5 minutos)</h3>
            <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
              <li><strong>Gerenciador de Negócios</strong> (business.facebook.com) → <strong>Configurações do negócio</strong>.</li>
              <li><strong>Usuários → Usuários do sistema</strong>: crie “FocoFlow” como <strong>Administrador</strong>.</li>
              <li>Atribua <strong>CA 02 - BOLO FATIAS</strong> e <strong>CA 03 - KIDS ATIVIDADES - BR</strong> com permissão total.</li>
              <li><strong>Gerar novo token</strong> com <code>ads_management</code> e <code>ads_read</code>.</li>
              <li><strong>Vercel</strong> → focoflownovo → <strong>Settings → Environment Variables</strong>: <code>META_ACCESS_TOKEN</code> em Production.</li>
              <li><strong>Redeploy</strong>. Aí Meta ao vivo, liga/desliga e regras valem no Facebook.</li>
            </ol>
            <p className="text-xs text-muted-foreground">O token fica só na Vercel. Não cole em chat.</p>
          </Card>
        )}

        <Card className="space-y-3 p-4">
          <h3 className="font-semibold">Webhook da Hotmart + teste</h3>
          <div className="flex items-center gap-2">
            <code className="flex-1 truncate rounded bg-muted px-3 py-2 text-xs">{WEBHOOK_URL}</code>
            <Button size="sm" onClick={() => copy(WEBHOOK_URL, "url")}>
              {copied === "url" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}Copiar</Button>
            <Button size="sm" variant="secondary" onClick={async () => {
              const res = await fetch(WEBHOOK_URL, { method: "POST", headers: { "content-type": "application/json" },
                body: JSON.stringify({ event: "TEST", data: { purchase: { transaction: `TEST-${Date.now()}`, status: "APPROVED", price: { value: 1, currency_value: "USD" } }, product: { id: 0, name: "TEST" } } }) });
              const json = await res.json().catch(() => ({}));
              if (res.ok && json.ok) toast.success("Teste recebido pelo webhook (não entra nos totais).");
              else toast.error("Webhook não respondeu como esperado.");
            }}>Enviar venda de teste</Button>
          </div>
          <h3 className="pt-2 font-semibold">Script de UTM para as páginas de venda</h3>
          <p className="text-sm text-muted-foreground">
            Cole antes de <code>&lt;/body&gt;</code> na página do Rebanadas e das cápsulas: leva as UTMs do anúncio
            ao checkout e a venda (incl. order bump) volta atribuída à campanha, conjunto e criativo.
          </p>
          <pre className="max-h-40 overflow-auto rounded bg-muted p-3 text-[11px] leading-relaxed">{UTM_SCRIPT}</pre>
          <Button size="sm" variant="secondary" onClick={() => copy(UTM_SCRIPT, "script")}>
            {copied === "script" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}Copiar script</Button>
        </Card>

        <Card className="space-y-3 p-4">
          <h3 className="font-semibold">Gerador de UTMs (Facebook)</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(["url", "source", "medium", "campaign", "content"] as const).map((k) => (
              <label key={k} className="text-xs font-medium text-muted-foreground">
                {k === "url" ? "URL da página" : `utm_${k}`}
                <input value={utmGen[k]} onChange={(e) => setUtmGen({ ...utmGen, [k]: e.target.value })} className={`${selectCls} mt-1`} />
              </label>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <code className="flex-1 truncate rounded bg-muted px-3 py-2 text-xs">{generated}</code>
            <Button size="sm" onClick={() => copy(generated, "utm")}>
              {copied === "utm" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}Copiar</Button>
          </div>
        </Card>

        <Card className="space-y-3 p-4">
          <h3 className="font-semibold">Metas diárias e WhatsApp</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs font-medium text-muted-foreground">Meta diária de faturamento (R$)
              <input type="number" step="0.01" value={goalForm.revenue} onChange={(e) => setGoalForm({ ...goalForm, revenue: e.target.value })}
                className={`${selectCls} mt-1`} placeholder={prefs?.daily_goal_revenue ? String(prefs.daily_goal_revenue) : "Ex.: 500"} /></label>
            <label className="text-xs font-medium text-muted-foreground">Meta diária de lucro (R$)
              <input type="number" step="0.01" value={goalForm.profit} onChange={(e) => setGoalForm({ ...goalForm, profit: e.target.value })}
                className={`${selectCls} mt-1`} placeholder={prefs?.daily_goal_profit ? String(prefs.daily_goal_profit) : "Ex.: 200"} /></label>
            <div className="flex items-end">
              <Button size="sm" onClick={() => savePrefs({
                daily_goal_revenue: goalForm.revenue ? Number(goalForm.revenue) : null,
                daily_goal_profit: goalForm.profit ? Number(goalForm.profit) : null,
              })}>Salvar metas</Button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">As metas aparecem como barra de progresso no Resumo. WhatsApp de notificações é configurado na aba Notificações.</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex overflow-hidden rounded-xl border">
          {(["fatias", "principal"] as const).map((d) => (
            <button key={d} type="button" onClick={() => { setDashboard(d); savePrefs({ dashboard: d === "fatias" ? FATIAS_PRESET.dashboard : "Principal" }); }}
              className={`px-3.5 py-2 text-sm font-semibold ${dashboard === d ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
              {d === "fatias" ? "FATIAS DE BOLO 01" : "Principal"}
            </button>
          ))}
        </div>
        <select value={period} onChange={(e) => setPeriod(e.target.value)} className="rounded-xl border bg-background px-3 py-2 text-sm" aria-label="Período">
          <option value="hoje">Hoje</option><option value="ontem">Ontem</option>
          <option value="7d">Últimos 7 dias</option><option value="30d">Últimos 30 dias</option>
          <option value="mes">Este mês</option>
        </select>
        <span className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
          <span className={`rounded-full px-2 py-0.5 font-semibold ${tokenConfigured ? "bg-emerald-500/15 text-emerald-600" : "bg-amber-500/15 text-amber-600"}`}>
            {tokenConfigured ? "Meta ao vivo" : "Hotmart ao vivo · Meta pendente"}
          </span>
          <Button size="sm" onClick={() => { loadData(); if (tab === "meta") loadMeta(); }} disabled={loading}>
            <RefreshCw className={`mr-1 h-4 w-4 ${loading ? "animate-spin" : ""}`} />Atualizar
          </Button>
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map((tb) => (
          <button key={tb.key} type="button" onClick={() => setTab(tb.key)}
            className={`flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-medium transition-colors ${tab === tb.key ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"}`}>
            <tb.icon className="h-4 w-4" />{tb.label}
          </button>
        ))}
      </div>

      {dashboard === "fatias" && tab === "resumo" && (
        <Card className="border-primary/30 p-3 text-sm">
          Dashboard <strong>FATIAS DE BOLO 01</strong> configurado: Rebanadas de Pastel PRO + Bases, order bumps
          (Cheesecakes, Brownies, Postres en Vaso, Rellenos, Vitrina) e upsell/downsell Taller — tudo rastreado
          separado por produto e somado no faturamento/lucro.
        </Card>
      )}

      {tab === "resumo" && renderResumo()}
      {tab === "meta" && renderMeta()}
      {tab === "utms" && renderUtms()}
      {tab === "pedidos" && renderPedidos()}
      {tab === "eventos" && renderEventos()}
      {tab === "relatorios" && renderRelatorios()}
      {tab === "regras" && renderRegras()}
      {tab === "taxas" && renderTaxas()}
      {tab === "despesas" && renderDespesas()}
      {tab === "notificacoes" && renderNotificacoes()}
      {tab === "integracoes" && renderIntegracoes()}
    </div>
  );
}

function GoalBar({ label, ratio }: { label: string; ratio: number }) {
  return (
    <div>
      <div className="flex justify-between text-sm"><span>{label}</span><strong>{pct(Math.min(ratio, 9.99))}</strong></div>
      <div className="h-2.5 overflow-hidden rounded-full bg-muted">
        <div className={`h-full rounded-full transition-all ${ratio >= 1 ? "bg-emerald-500" : "bg-primary"}`}
          style={{ width: `${Math.min(100, Math.max(0, ratio * 100))}%` }} />
      </div>
    </div>
  );
}

function EventBadge({ type }: { type: string }) {
  const isSale = APPROVED_EVENTS.includes(type);
  const isIc = IC_EVENTS.includes(type);
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${isSale ? "bg-emerald-500/15 text-emerald-600" : isIc ? "bg-amber-500/15 text-amber-600" : "bg-red-500/15 text-red-600"}`}>
      {EVENT_LABEL[type] ?? type}
    </span>
  );
}
