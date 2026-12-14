"use client";

// Dashboard Meta estilo Utmify (Contas/Campanhas/Conjuntos/Anúncios):
// seleção com contexto entre níveis, toolbar completa, filtros, colunas
// personalizáveis com arrastar, ordenação, ações em massa no Facebook,
// diagnóstico UTM, gráfico comparativo e edição inline.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity, ArrowDown, ArrowUp, Building2, ChevronDown, ChevronUp, Copy,
  ExternalLink, Eye, EyeOff, GitCompareArrows, Image as ImageIcon, Info,
  Layers, Megaphone, Pencil, Pin, RefreshCw, Search, Settings, Trash2, X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export type Level = "account" | "campaign" | "adset" | "ad";
export interface MetaRow {
  id: string; name: string; accountId: string; accountName: string; product: string;
  status: string | null; effectiveStatus: string | null;
  campaignName: string | null; adsetName: string | null;
  spend: number; impressions: number; clicks: number; ctr: number;
  pageViews: number; ic: number; sales: number; pending: number; revenue: number;
  budget: number | null; refunded: number; chargebacks: number;
  campaignId: string | null; adsetId: string | null;
  frequency: number; reach: number;
  videoViews: number; videoThruplay: number; videoP50: number; videoP75: number; videoP100: number;
  leads: number; conversations: number; fbSales: number; rejected: number;
  createdTime: string | null; bidCap: number | null; spendLimit: number | null;
}

const LEVELS: { key: Level; label: string; icon: typeof Building2 }[] = [
  { key: "account", label: "Contas", icon: Building2 },
  { key: "campaign", label: "Campanhas", icon: Megaphone },
  { key: "adset", label: "Conjuntos", icon: Layers },
  { key: "ad", label: "Anúncios", icon: ImageIcon },
];
const LEVEL_NAME: Record<Level, string> = { account: "Conta", campaign: "Campanha", adset: "Conjunto", ad: "Anúncio" };
const LEVEL_PLURAL: Record<Level, string> = { account: "CONTAS", campaign: "CAMPANHAS", adset: "CONJUNTOS", ad: "ANÚNCIOS" };
const ACCOUNTS = [
  { id: "1666047994959738", name: "CA 02 - BOLO FATIAS" },
  { id: "1933373371372136", name: "CA 03 - KIDS ATIVIDADES - BR" },
];
const PRODUCTS = ["Rebanadas de Pastel PRO", "Mundo de las Cápsulas"];
const PERIODS = [
  { key: "maximo", label: "Máximo" }, { key: "hoje", label: "Hoje" },
  { key: "ontem", label: "Ontem" }, { key: "7d", label: "Últimos 7 dias" },
  { key: "30d", label: "Últimos 30 dias" }, { key: "mes", label: "Esse mês" }, { key: "mes_passado", label: "Mês passado" },
  { key: "personalizado", label: "Personalizado" },
];

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const div = (a: number, b: number) => (b > 0 ? a / b : null);
const money = (n: number | null) => (n === null ? "N/A" : brl(n));
const num2 = (n: number) => n.toFixed(2).replace(".", ",");
const pctOf = (a: number, b: number) => (b > 0 ? `${num2((a / b) * 100)}%` : "N/A");

interface Col {
  key: string; label: string; tip?: string;
  value: (r: MetaRow, ctx: Ctx) => number | string | null;
  render: (r: MetaRow, ctx: Ctx) => React.ReactNode;
  total?: (rows: MetaRow[], ctx: Ctx) => React.ReactNode;
}
interface Ctx { taxRate: number; profit: (r: MetaRow) => number }
const sum = (rows: MetaRow[], f: (r: MetaRow) => number) => rows.reduce((a, r) => a + f(r), 0);

function buildCols(): Col[] {
  const moneyCol = (key: string, label: string, tip: string, f: (r: MetaRow, c: Ctx) => number | null): Col => ({
    key, label, tip, value: f, render: (r, c) => money(f(r, c)),
    total: (rows, c) => { const v = f({ ...rows[0], spend: sum(rows, (r) => r.spend), clicks: sum(rows, (r) => r.clicks), impressions: sum(rows, (r) => r.impressions), pageViews: sum(rows, (r) => r.pageViews), ic: sum(rows, (r) => r.ic), sales: sum(rows, (r) => r.sales), revenue: sum(rows, (r) => r.revenue) } as MetaRow, c); return money(v); },
  });
  const countCol = (key: string, label: string, tip: string, f: (r: MetaRow) => number): Col => ({
    key, label, tip, value: f, render: (r) => f(r).toLocaleString("pt-BR"),
    total: (rows) => sum(rows, f).toLocaleString("pt-BR"),
  });
  return [
    { key: "orcamento", label: "Orçamento", tip: "Orçamento diário definido no Facebook",
      value: (r) => r.budget, render: (r) => r.budget ? <span>{brl(r.budget)}<span className="block text-[10px] text-muted-foreground">Diário</span></span> : "N/A",
      total: (rows) => brl(sum(rows, (r) => r.budget ?? 0)) },
    { key: "gastos", label: "Gastos", tip: "Valor gasto no período (Meta)", value: (r) => r.spend,
      render: (r) => brl(r.spend), total: (rows) => brl(sum(rows, (r) => r.spend)) },
    countCol("impressoes", "Impressões", "Vezes que o anúncio foi exibido", (r) => r.impressions),
    moneyCol("cpm", "CPM", "Custo por mil impressões", (r) => div(r.spend * 1000, r.impressions)),
    { key: "frequencia", label: "Frequência", tip: "Média de exibições por pessoa", value: (r) => r.frequency,
      render: (r) => num2(r.frequency), total: (rows) => num2(rows.length ? sum(rows, (r) => r.frequency) / rows.length : 0) },
    countCol("cliques", "Cliques", "Cliques no link", (r) => r.clicks),
    moneyCol("cpc", "CPC", "Custo por clique no link", (r) => div(r.spend, r.clicks)),
    { key: "ctr", label: "CTR", tip: "Taxa de cliques no link", value: (r) => r.ctr,
      render: (r) => `${num2(r.ctr)}%`,
      total: (rows) => `${num2(sum(rows, (r) => r.impressions) ? (sum(rows, (r) => r.clicks) / sum(rows, (r) => r.impressions)) * 100 : 0)}%` },
    countCol("visitas", "Vis. de pág.", "Visualizações da página de destino", (r) => r.pageViews),
    moneyCol("cpv", "CPV", "Custo por visita na página", (r) => div(r.spend, r.pageViews)),
    countCol("ic", "IC", "Checkouts iniciados (Hotmart aguardando pagamento)", (r) => r.ic),
    moneyCol("cpi", "CPI", "Custo por IC", (r) => div(r.spend, r.ic)),
    countCol("vendas", "Vendas", "Vendas aprovadas rastreadas (Hotmart)", (r) => r.sales),
    countCol("pendentes", "Vendas pendentes", "Aguardando pagamento", (r) => r.pending),
    moneyCol("cpa", "CPA", "Custo por venda aprovada", (r) => div(r.spend, r.sales)),
    { key: "faturamento", label: "Faturamento", tip: "Receita rastreada convertida em R$", value: (r) => r.revenue,
      render: (r) => brl(r.revenue), total: (rows) => brl(sum(rows, (r) => r.revenue)) },
    { key: "lucro", label: "Lucro", tip: "Faturamento − gastos − imposto Meta", value: (r, c) => c.profit(r),
      render: (r, c) => <span className={c.profit(r) < 0 ? "font-semibold text-red-500" : "font-semibold text-emerald-500"}>{brl(c.profit(r))}</span>,
      total: (rows, c) => brl(sum(rows, (r) => r.revenue) - sum(rows, (r) => r.spend) * (1 + c.taxRate)) },
    { key: "roi", label: "ROI", tip: "Lucro ÷ (gastos + imposto)", value: (r, c) => (r.spend ? c.profit(r) / (r.spend * (1 + c.taxRate)) : 0),
      render: (r, c) => num2(r.spend ? c.profit(r) / (r.spend * (1 + c.taxRate)) : 0),
      total: (rows, c) => { const s = sum(rows, (r) => r.spend); return num2(s ? (sum(rows, (r) => r.revenue) - s * (1 + c.taxRate)) / (s * (1 + c.taxRate)) : 0); } },
    // Opcionais
    { key: "conversao", label: "Conversão", tip: "Vendas ÷ visitas na página", value: (r) => (r.pageViews ? r.sales / r.pageViews : null),
      render: (r) => pctOf(r.sales, r.pageViews) },
    { key: "margem", label: "Margem", tip: "Lucro ÷ faturamento", value: (r, c) => (r.revenue ? c.profit(r) / r.revenue : null),
      render: (r, c) => (r.revenue ? pctOf(c.profit(r), r.revenue) : "N/A") },
    { key: "hook", label: "Hook", tip: "Visualizações de vídeo ÷ impressões", value: (r) => (r.impressions ? r.videoViews / r.impressions : null),
      render: (r) => (r.videoViews ? pctOf(r.videoViews, r.impressions) : "N/A") },
    { key: "hookPlay", label: "Hook Play", tip: "ThruPlay ÷ impressões", value: (r) => (r.impressions ? r.videoThruplay / r.impressions : null),
      render: (r) => (r.videoThruplay ? pctOf(r.videoThruplay, r.impressions) : "N/A") },
    { key: "hold", label: "Hold", tip: "Retenção 50% ÷ visualizações", value: (r) => (r.videoViews ? r.videoP50 / r.videoViews : null),
      render: (r) => (r.videoViews ? pctOf(r.videoP50, r.videoViews) : "N/A") },
    { key: "cta", label: "CTA", tip: "Cliques ÷ visualizações de vídeo", value: (r) => (r.videoViews ? r.clicks / r.videoViews : null),
      render: (r) => (r.videoViews ? pctOf(r.clicks, r.videoViews) : "N/A") },
    { key: "retencao", label: "Retenção", tip: "Vídeo assistido até o fim ÷ visualizações", value: (r) => (r.videoViews ? r.videoP100 / r.videoViews : null),
      render: (r) => (r.videoViews ? pctOf(r.videoP100, r.videoViews) : "N/A") },
    { key: "conversaoCorpo", label: "Conversão corpo", tip: "Vendas ÷ cliques", value: (r) => (r.clicks ? r.sales / r.clicks : null),
      render: (r) => pctOf(r.sales, r.clicks) },
    { key: "retencaoCorpo", label: "Retenção corpo", tip: "Retenção 75% ÷ visualizações", value: (r) => (r.videoViews ? r.videoP75 / r.videoViews : null),
      render: (r) => (r.videoViews ? pctOf(r.videoP75, r.videoViews) : "N/A") },
    countCol("vendasFacebook", "Vendas Facebook", "Compras reportadas pelo pixel do Facebook", (r) => r.fbSales),
    countCol("recusadas", "Recusadas", "Vendas recusadas/canceladas rastreadas", (r) => r.rejected),
    countCol("reembolsadas", "Reembolsadas", "Reembolsos + chargebacks", (r) => r.refunded + r.chargebacks),
    countCol("leads", "Leads", "Leads gerados (Meta)", (r) => r.leads),
    moneyCol("custoLead", "Custo lead", "Custo por lead", (r) => div(r.spend, r.leads)),
    countCol("conversas", "Conversas", "Conversas iniciadas (mensagens)", (r) => r.conversations),
    moneyCol("custoConversa", "Custo conversa", "Custo por conversa", (r) => div(r.spend, r.conversations)),
    { key: "seguidores", label: "Seguidores", tip: "Novos seguidores (não retornado pela API neste nível)", value: () => null, render: () => "N/A" },
    { key: "custoSeguidor", label: "Custo seguidor", tip: "Custo por seguidor", value: () => null, render: () => "N/A" },
    { key: "roas", label: "ROAS", tip: "Faturamento ÷ gastos", value: (r) => (r.spend ? r.revenue / r.spend : 0),
      render: (r) => num2(r.spend ? r.revenue / r.spend : 0),
      total: (rows) => num2(sum(rows, (r) => r.spend) ? sum(rows, (r) => r.revenue) / sum(rows, (r) => r.spend) : 0) },
    { key: "conta", label: "Conta", value: (r) => r.accountName, render: (r) => r.accountName },
    { key: "id", label: "ID", value: (r) => r.id, render: (r) => r.id },
    { key: "dataCriacao", label: "Data criação", value: (r) => r.createdTime,
      render: (r) => (r.createdTime ? new Date(r.createdTime).toLocaleDateString("pt-BR") : "N/A") },
    { key: "bidCap", label: "Bid cap", value: (r) => r.bidCap, render: (r) => money(r.bidCap) },
    { key: "limites", label: "Limites", tip: "Limite de gastos definido", value: (r) => r.spendLimit, render: (r) => money(r.spendLimit) },
  ];
}
const ALL_COLS = buildCols();
const DEFAULT_COLS = ["orcamento", "gastos", "impressoes", "cpm", "frequencia", "cliques", "cpc", "ctr", "visitas", "cpv", "ic", "cpi", "vendas", "pendentes", "cpa", "faturamento", "lucro", "roi"];

export function MetaDashboard({ taxRate, onToken, period: periodProp, onPeriodChange, customFrom: customFromProp, customTo: customToProp, onCustomChange }: {
  taxRate: number; onToken?: (v: boolean) => void;
  period?: string; onPeriodChange?: (p: string) => void;
  customFrom?: string; customTo?: string; onCustomChange?: (f: string, t: string) => void;
}) {
  const [level, setLevel] = useState<Level>("campaign");
  const [rows, setRows] = useState<MetaRow[]>([]);
  const [source, setSource] = useState("fallback");
  const [loading, setLoading] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [, setTick] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [name, setName] = useState("");
  const [statusFilter, setStatusFilter] = useState(() => {
    try { return localStorage.getItem("traq-status-padrao") || "qualquer"; } catch { return "qualquer"; }
  });
  // Período controlado pelo filtro do topo (mesmo p/ Resumo/funil/campanhas).
  const period = periodProp ?? "hoje";
  const setPeriod = (p: string) => onPeriodChange?.(p);
  const customFrom = customFromProp ?? "";
  const customTo = customToProp ?? "";
  const setCustomFrom = (v: string) => onCustomChange?.(v, customTo);
  const setCustomTo = (v: string) => onCustomChange?.(customFrom, v);
  const [accountsSel, setAccountsSel] = useState<string[]>(ACCOUNTS.map((a) => a.id));
  const [productsSel, setProductsSel] = useState<string[]>([...PRODUCTS]);
  const [selected, setSelected] = useState<Record<Level, string[]>>({ account: [], campaign: [], adset: [], ad: [] });
  const [onlySelected, setOnlySelected] = useState(false);
  const [pinned, setPinned] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem("traq-fixados") || "[]"); } catch { return []; }
  });
  const [sortKey, setSortKey] = useState("lucro");
  const [sortDir, setSortDir] = useState<1 | -1>(-1);
  const [visibleCols, setVisibleCols] = useState<string[]>(() => {
    try { const s = JSON.parse(localStorage.getItem("traq-colunas-v2") || "null"); return Array.isArray(s) && s.length ? s : DEFAULT_COLS; }
    catch { return DEFAULT_COLS; }
  });
  const [gearOpen, setGearOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [modal, setModal] = useState<null | "colunas" | "avancadas" | "diagnostico" | "grafico">(null);
  const [otimizarBusca, setOtimizarBusca] = useState(() => {
    try { return localStorage.getItem("traq-otimizar-busca") !== "0"; } catch { return true; }
  });
  const [toggling, setToggling] = useState<string | null>(null);
  const [diag, setDiag] = useState<Record<string, unknown> | null>(null);
  const [diagLoading, setDiagLoading] = useState(false);
  const [chart, setChart] = useState<Record<string, unknown> | null>(null);
  const [chartMetric, setChartMetric] = useState("spend");
  const [chartGran, setChartGran] = useState("dia");
  const [chartLoading, setChartLoading] = useState(false);
  const [colSearch, setColSearch] = useState("");
  const dragKey = useRef<string | null>(null);

  const ctx: Ctx = useMemo(() => ({
    taxRate, profit: (r) => r.revenue - r.spend * (1 + taxRate),
  }), [taxRate]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        level, period,
        accounts: accountsSel.length === ACCOUNTS.length ? "todas" : accountsSel.join(","),
        products: productsSel.length === PRODUCTS.length ? "todos" : productsSel.join(","),
        status: statusFilter === "qualquer" ? "todos" : statusFilter,
        name: otimizarBusca ? "" : name,
      });
      if (period === "personalizado" && customFrom && customTo) {
        params.set("from", customFrom); params.set("to", customTo);
      }
      const res = await fetch(`/api/meta/insights?${params}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Erro ao carregar Meta");
      setRows(json.rows ?? []); setSource(json.source);
      setUpdatedAt(new Date(json.updatedAt ?? Date.now()));
      onToken?.(Boolean(json.tokenConfigured));
      if (json.metaError) toast.error(`Meta: ${json.metaError}. Mostrando dados gravados.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao carregar Meta");
    } finally { setLoading(false); }
  }, [level, period, accountsSel, productsSel, statusFilter, name, otimizarBusca, customFrom, customTo, onToken]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { const i = setInterval(() => setTick((t) => t + 1), 30000); return () => clearInterval(i); }, []);
  useEffect(() => { try { localStorage.setItem("traq-colunas-v2", JSON.stringify(visibleCols)); } catch { /* ok */ } }, [visibleCols]);
  useEffect(() => { try { localStorage.setItem("traq-fixados", JSON.stringify(pinned)); } catch { /* ok */ } }, [pinned]);

  const sel = selected[level];
  const toggleSelect = (id: string) =>
    setSelected((s) => ({ ...s, [level]: s[level].includes(id) ? s[level].filter((x) => x !== id) : [...s[level], id] }));

  const visibleRows = useMemo(() => {
    let out = [...rows];
    if (otimizarBusca && name) {
      const q = name.toLowerCase();
      out = out.filter((r) => r.name.toLowerCase().includes(q));
    }
    // Contexto de seleção: campanhas selecionadas filtram conjuntos/anúncios
    if ((level === "adset" || level === "ad") && selected.campaign.length) {
      out = out.filter((r) => r.campaignId && selected.campaign.includes(r.campaignId));
    }
    if (level === "ad" && selected.adset.length) {
      out = out.filter((r) => r.adsetId && selected.adset.includes(r.adsetId));
    }
    if (onlySelected && sel.length) out = out.filter((r) => sel.includes(r.id));
    const col = ALL_COLS.find((c) => c.key === sortKey);
    out.sort((a, b) => {
      const pa = pinned.includes(a.id) ? 0 : 1; const pb = pinned.includes(b.id) ? 0 : 1;
      if (pa !== pb) return pa - pb;
      if (sortKey === "nome") return sortDir * a.name.localeCompare(b.name);
      if (!col) return 0;
      const va = col.value(a, ctx); const vb = col.value(b, ctx);
      if (va === null && vb === null) return 0;
      if (va === null) return 1; if (vb === null) return -1;
      return sortDir * (typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb)));
    });
    return out;
  }, [rows, name, otimizarBusca, level, selected, onlySelected, sel, sortKey, sortDir, pinned, ctx]);

  const activeCols = visibleCols.map((k) => ALL_COLS.find((c) => c.key === k)).filter(Boolean) as Col[];
  const allChecked = visibleRows.length > 0 && visibleRows.every((r) => sel.includes(r.id));

  async function act(action: string, ids: string[], extra: Record<string, unknown> = {}, confirmMsg?: string) {
    if (confirmMsg && !window.confirm(confirmMsg)) return;
    try {
      const res = await fetch("/api/meta/action", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, ids, ...extra }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        const firstErr = json.results?.find((r: { ok: boolean }) => !r.ok)?.error;
        throw new Error(firstErr ?? json.error ?? "Erro no Meta");
      }
      const failed = (json.results ?? []).filter((r: { ok: boolean }) => !r.ok);
      toast.success(`${json.okCount} item(ns) atualizado(s) no Facebook.${failed.length ? ` ${failed.length} falhou(aram): ${failed[0].error}` : ""}`);
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao falar com o Meta");
    }
  }

  async function toggleStatus(row: MetaRow) {
    const isActive = row.status === "ACTIVE" || row.effectiveStatus === "ACTIVE";
    if (isActive && !window.confirm(`Desligar "${row.name}" no Facebook agora?`)) return;
    setToggling(row.id);
    const prev = rows;
    setRows(rows.map((r) => (r.id === row.id ? { ...r, status: isActive ? "PAUSED" : "ACTIVE", effectiveStatus: isActive ? "PAUSED" : "ACTIVE" } : r)));
    try {
      const res = await fetch("/api/meta/toggle", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ level, id: row.id, status: isActive ? "PAUSED" : "ACTIVE" }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Erro ao alterar no Facebook");
      toast.success(isActive ? `"${row.name}" desligado no Facebook.` : `"${row.name}" ligado no Facebook.`);
    } catch (e) { setRows(prev); toast.error(e instanceof Error ? e.message : "Não consegui alterar."); }
    finally { setToggling(null); }
  }

  async function openDiagnostics() {
    setModal("diagnostico"); setDiagLoading(true); setDiag(null);
    try {
      const res = await fetch(`/api/meta/diagnostics?accounts=${accountsSel.join(",")}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Erro no diagnóstico");
      setDiag(json);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erro no diagnóstico"); }
    finally { setDiagLoading(false); }
  }

  const loadChart = useCallback(async (gran: string) => {
    setChartLoading(true);
    try {
      const params = new URLSearchParams({ ids: sel.join(","), level, period, granularity: gran });
      if (period === "personalizado") { params.set("from", customFrom); params.set("to", customTo); }
      const res = await fetch(`/api/meta/compare?${params}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Erro no gráfico");
      setChart(json);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erro no gráfico"); }
    finally { setChartLoading(false); }
  }, [sel, level, period, customFrom, customTo]);

  const updatedAgo = updatedAt
    ? Math.max(0, Math.round((Date.now() - updatedAt.getTime()) / 60000))
    : null;

  const pills: { label: string; clear: () => void }[] = [];
  if (selected.campaign.length && level !== "campaign")
    pills.push({ label: level === "adset" ? `CJs de ${selected.campaign.length} campanha(s)` : `ADs de ${selected.campaign.length} campanha(s)`,
      clear: () => setSelected((s) => ({ ...s, campaign: [] })) });
  if (selected.adset.length && level === "ad")
    pills.push({ label: `ADs de ${selected.adset.length} conjunto(s)`, clear: () => setSelected((s) => ({ ...s, adset: [] })) });
  if (sel.length) pills.push({ label: `${sel.length} ${LEVEL_NAME[level].toLowerCase()}(s) selecionado(s)`,
    clear: () => { setSelected((s) => ({ ...s, [level]: [] })); setOnlySelected(false); } });

  const bulkItems: { label: string; disabled?: boolean; run: () => void }[] = [
    { label: "Gráfico comparativo", disabled: sel.length < 2, run: () => { setModal("grafico"); loadChart(chartGran); } },
    { label: "Duplicar", run: () => act("duplicate", sel, {}, `Duplicar ${sel.length} item(ns) no Facebook? As cópias nascem pausadas.`) },
    { label: "Ativar", run: () => act("activate", sel) },
    { label: "Desativar", run: () => act("pause", sel, {}, `Desativar ${sel.length} item(ns) no Facebook?`) },
    { label: "Alterar orçamento", run: () => { const v = window.prompt("Novo orçamento diário (R$) para os selecionados:"); if (v) act("budget", sel, { value: Number(v.replace(",", ".")) }); } },
    { label: "Alterar bid cap", run: () => { const v = window.prompt("Novo bid cap (R$) — vale para conjuntos:"); if (v) act("bid", sel, { value: Number(v.replace(",", ".")) }); } },
    { label: "Alterar limites", run: () => { const v = window.prompt("Novo limite de gastos (R$):"); if (v) act("limits", sel, { value: Number(v.replace(",", ".")) }); } },
    { label: "Fixar", run: () => { setPinned((p) => [...new Set([...p, ...sel])]); toast.success("Fixado(s) no topo."); } },
    { label: "Copiar ID", run: async () => { await navigator.clipboard.writeText(sel.join(", ")); toast.success("ID(s) copiado(s)."); } },
    { label: "Filtrar selecionadas", run: () => setOnlySelected(true) },
    { label: "Excluir", run: () => act("delete", sel, {}, `Excluir ${sel.length} item(ns) no Facebook? Isso não tem volta.`) },
  ];

  const selectCls = "w-full rounded-lg border bg-background px-3 py-2 text-sm";
  const th = "whitespace-nowrap px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground";
  const td = "whitespace-nowrap px-3 py-2.5 text-sm";

  function sortHeader(key: string, label: string, tip?: string) {
    const active = sortKey === key;
    return (
      <th key={key} className={`${th} cursor-pointer select-none hover:text-foreground`}
        onClick={() => { if (active) setSortDir((d) => (d === 1 ? -1 : 1)); else { setSortKey(key); setSortDir(-1); } }}>
        <span className="inline-flex items-center gap-1">
          {label}
          {tip && <span title={tip} onClick={(e) => e.stopPropagation()}><Info className="h-3 w-3 opacity-60" /></span>}
          {active && (sortDir === -1 ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />)}
        </span>
      </th>
    );
  }

  const chartSeries = (chart?.series as { id: string; points: Record<string, number | string>[]; error?: string }[]) ?? [];
  const chartLabels = [...new Set(chartSeries.flatMap((s) => s.points.map((p) => String(p.label))))].sort();
  const chartMax = Math.max(1, ...chartSeries.flatMap((s) => s.points.map((p) => Number(p[chartMetric]) || 0)));
  const CHART_COLORS = ["#3b82f6", "#f59e0b", "#10b981", "#ef4444", "#8b5cf6", "#ec4899", "#14b8a6", "#f97316", "#6366f1", "#84cc16"];
  const nameOf = (id: string) => rows.find((r) => r.id === id)?.name ?? id;

  return (
    <div className="space-y-3">
      {/* Abas de nível */}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {LEVELS.map((l) => (
          <button key={l.key} type="button" onClick={() => setLevel(l.key)}
            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold ${level === l.key ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"}`}>
            <l.icon className="h-4 w-4" />{l.label}
            {selected[l.key].length > 0 && <span className="rounded-full bg-primary px-1.5 text-[11px] text-primary-foreground">{selected[l.key].length}</span>}
          </button>
        ))}
      </div>

      {/* Pills de seleção */}
      {pills.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {pills.map((p) => (
            <span key={p.label} className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-3 py-1 text-xs font-semibold text-primary">
              {p.label}
              <button type="button" aria-label="Limpar seleção" onClick={p.clear}><X className="h-3.5 w-3.5" /></button>
            </span>
          ))}
          {onlySelected && (
            <button type="button" onClick={() => setOnlySelected(false)}
              className="inline-flex items-center gap-1 rounded-full bg-muted px-3 py-1 text-xs font-semibold">
              Mostrando só selecionadas <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Button size="sm" variant="secondary" aria-label="Configurações da tabela" onClick={() => { setGearOpen((v) => !v); setBulkOpen(false); }}>
            <Settings className="h-4 w-4" />
          </Button>
          {gearOpen && (
            <div className="absolute left-0 z-30 mt-1 w-56 rounded-xl border bg-popover p-1 shadow-lg">
              <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-muted"
                onClick={() => { setGearOpen(false); setModal("colunas"); }}>Personalizar colunas</button>
              <button type="button" className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-muted"
                onClick={() => { setGearOpen(false); setModal("avancadas"); }}>Configurações avançadas</button>
            </div>
          )}
        </div>
        <Button size="sm" variant="secondary" aria-label={filtersOpen ? "Recolher filtros" : "Expandir filtros"}
          onClick={() => setFiltersOpen((v) => !v)}>
          {filtersOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </Button>
        <Button size="sm" variant="secondary" aria-label="Diagnóstico UTM" title="Diagnóstico UTM" onClick={openDiagnostics}>
          <Activity className="h-4 w-4" />
        </Button>
        <div className="relative">
          <Button size="sm" variant="secondary" disabled={!sel.length}
            onClick={() => { setBulkOpen((v) => !v); setGearOpen(false); }}>
            Ações em massa <ChevronDown className="ml-1 h-4 w-4" />
          </Button>
          {bulkOpen && sel.length > 0 && (
            <div className="absolute left-0 z-30 mt-1 w-60 rounded-xl border bg-popover p-1 shadow-lg">
              {bulkItems.map((b) => (
                <button key={b.label} type="button" disabled={b.disabled}
                  className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-muted disabled:opacity-40"
                  onClick={() => { setBulkOpen(false); b.run(); }}>
                  {b.label}{b.label === "Gráfico comparativo" && sel.length < 2 ? " (selecione 2+)" : ""}
                </button>
              ))}
            </div>
          )}
        </div>
        {sel.length > 0 && level !== "account" && (
          <Button size="sm" variant="secondary" onClick={() => {
            const first = rows.find((r) => r.id === sel[0]);
            const actId = first?.accountId ?? accountsSel[0];
            const param = level === "campaign" ? `selected_campaign_ids=${sel.join(",")}`
              : level === "adset" ? `selected_adset_ids=${sel.join(",")}` : `selected_ad_ids=${sel.join(",")}`;
            window.open(`https://business.facebook.com/adsmanager/manage/campaigns?act=${actId}&${param}`, "_blank");
          }}>
            <ExternalLink className="mr-1 h-4 w-4" />Abrir no gerenciador
          </Button>
        )}
        <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-600">
          {loading ? "Identificando vendas..." : "Todas as vendas trackeadas"}
        </span>
        <span className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
          {source !== "meta" && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-600">Dados gravados</span>}
          {updatedAgo !== null && <span>Atualizado {updatedAgo === 0 ? "agora" : `há ${updatedAgo} minuto(s)`}</span>}
          <Button size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={`mr-1 h-4 w-4 ${loading ? "animate-spin" : ""}`} />Atualizar
          </Button>
        </span>
      </div>

      {/* Filtros */}
      {filtersOpen && (
        <Card className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-xs font-medium text-muted-foreground">Nome da {LEVEL_NAME[level]}
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Filtrar por nome" className={`${selectCls} mt-1`} />
          </label>
          <label className="text-xs font-medium text-muted-foreground">Status da {LEVEL_NAME[level]}
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={`${selectCls} mt-1`}>
              <option value="qualquer">Qualquer</option>
              <option value="ativo">Ativo</option>
              <option value="desativado">Desativado</option>
            </select>
          </label>
          <div className="text-xs font-medium text-muted-foreground">Período de Visualização
            <select value={period} onChange={(e) => setPeriod(e.target.value)} className={`${selectCls} mt-1`}>
              {PERIODS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
            {period === "personalizado" && (
              <div className="mt-2 space-y-2">
                <input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className={selectCls} aria-label="De" />
                <input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} className={selectCls} aria-label="Até" />
              </div>
            )}
          </div>
          <div className="text-xs font-medium text-muted-foreground">Conta de Anúncio
            <div className="mt-1 space-y-1.5 rounded-lg border px-3 py-2">
              {ACCOUNTS.map((a) => (
                <label key={a.id} className="flex items-center gap-2 text-sm font-normal text-foreground">
                  <input type="checkbox" checked={accountsSel.includes(a.id)}
                    onChange={(e) => setAccountsSel((s) => e.target.checked ? [...s, a.id] : s.filter((x) => x !== a.id))} />
                  {a.name}
                </label>
              ))}
              {accountsSel.length === 0 && <p className="text-xs text-amber-600">Nenhuma conta marcada = nada aparece.</p>}
            </div>
          </div>
          <div className="text-xs font-medium text-muted-foreground">Produto
            <div className="mt-1 space-y-1.5 rounded-lg border px-3 py-2">
              {PRODUCTS.map((p) => (
                <label key={p} className="flex items-center gap-2 text-sm font-normal text-foreground">
                  <input type="checkbox" checked={productsSel.includes(p)}
                    onChange={(e) => setProductsSel((s) => e.target.checked ? [...s, p] : s.filter((x) => x !== p))} />
                  {p}
                </label>
              ))}
            </div>
          </div>
        </Card>
      )}

      {/* Tabela */}
      <Card className="overflow-x-auto p-0">
        <table className="w-full border-collapse">
          <thead className="border-b bg-muted/40"><tr>
            <th className={th}>
              <input type="checkbox" aria-label="Selecionar todos" checked={allChecked}
                onChange={(e) => setSelected((s) => ({ ...s, [level]: e.target.checked ? visibleRows.map((r) => r.id) : [] }))} />
            </th>
            <th className={th}>Status</th>
            {sortHeader("nome", LEVEL_NAME[level])}
            {activeCols.map((c) => sortHeader(c.key, c.label, c.tip))}
          </tr></thead>
          <tbody>
            {visibleRows.map((r) => {
              const isActive = r.status === "ACTIVE" || r.effectiveStatus === "ACTIVE";
              const checked = sel.includes(r.id);
              return (
                <tr key={r.id} onClick={() => toggleSelect(r.id)}
                  className={`group cursor-pointer border-b last:border-0 hover:bg-muted/30 ${checked ? "bg-primary/5" : ""}`}>
                  <td className={td} onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" checked={checked} aria-label={`Selecionar ${r.name}`}
                      onChange={() => toggleSelect(r.id)} />
                  </td>
                  <td className={td} onClick={(e) => e.stopPropagation()}>
                    {level === "account" ? <span className="text-muted-foreground">N/A</span> : (
                      <button type="button" role="switch" aria-checked={isActive} disabled={toggling === r.id}
                        aria-label={`${isActive ? "Desligar" : "Ligar"} ${r.name} no Facebook`}
                        title={isActive ? "Ativo no Facebook — toque para desligar" : "Pausado — toque para ligar"}
                        onClick={() => toggleStatus(r)}
                        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${isActive ? "bg-blue-600" : "bg-muted-foreground/30"}`}>
                        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${isActive ? "left-[22px]" : "left-0.5"}`} />
                      </button>
                    )}
                  </td>
                  <td className={`${td} max-w-[240px]`}>
                    <div className="flex items-center gap-1.5">
                      {pinned.includes(r.id) && <Pin className="h-3.5 w-3.5 shrink-0 text-primary" />}
                      <span className="truncate font-medium" title={r.name}>{r.name}</span>
                      {level !== "account" && (
                        <button type="button" aria-label={`Renomear ${r.name}`} title="Renomear no Facebook"
                          className="shrink-0 opacity-0 transition-opacity group-hover:opacity-100"
                          onClick={(e) => { e.stopPropagation(); const v = window.prompt("Novo nome:", r.name); if (v && v !== r.name) act("rename", [r.id], { name: v }); }}>
                          <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
                        </button>
                      )}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">
                      {r.product}{level === "ad" && r.campaignName ? ` · ${r.campaignName}` : ""}{level === "adset" && r.campaignName ? ` · ${r.campaignName}` : ""}
                    </div>
                  </td>
                  {activeCols.map((c) => (
                    <td key={c.key} className={td}>
                      <span className="inline-flex items-center gap-1">
                        {c.render(r, ctx)}
                        {c.key === "orcamento" && level !== "account" && (
                          <button type="button" aria-label={`Editar orçamento de ${r.name}`} title="Editar orçamento diário no Facebook"
                            className="opacity-0 transition-opacity group-hover:opacity-100"
                            onClick={(e) => { e.stopPropagation(); const v = window.prompt("Novo orçamento diário (R$):", r.budget ? String(r.budget) : ""); if (v) act("budget", [r.id], { value: Number(v.replace(",", ".")) }); }}>
                            <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
                          </button>
                        )}
                      </span>
                    </td>
                  ))}
                </tr>
              );
            })}
            {visibleRows.length === 0 && (
              <tr><td colSpan={3 + activeCols.length} className="px-3 py-8 text-center text-sm text-muted-foreground">
                {loading ? "Carregando…" : source === "fallback" && (level === "adset" || level === "ad")
                  ? "Sem dados gravados neste nível. Conecte o Meta em Integrações para ver ao vivo."
                  : "Nada neste filtro/período."}
              </td></tr>
            )}
          </tbody>
          {visibleRows.length > 0 && (
            <tfoot className="border-t-2 bg-muted/40 font-semibold"><tr>
              <td className={td}>N/A</td><td className={td}>N/A</td>
              <td className={td}>{visibleRows.length} {LEVEL_PLURAL[level]}</td>
              {activeCols.map((c) => <td key={c.key} className={td}>{c.total ? c.total(visibleRows, ctx) : "N/A"}</td>)}
            </tr></tfoot>
          )}
        </table>
      </Card>
      <p className="text-xs text-muted-foreground">
        Clique numa linha para selecionar; campanhas selecionadas filtram Conjuntos e Anúncios. Desligar aqui desliga no
        Facebook na hora. Vendas/IC/faturamento vêm do webhook da Hotmart por UTM, incluindo order bumps.
      </p>

      {/* Modais */}
      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setModal(null)}>
          <div className="max-h-[88vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-background p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold">
                {modal === "colunas" ? "Personalizar colunas" : modal === "avancadas" ? "Configurações avançadas"
                  : modal === "diagnostico" ? "Diagnóstico UTM" : "Gráfico comparativo"}
              </h3>
              <button type="button" aria-label="Fechar" onClick={() => setModal(null)}><X className="h-5 w-5" /></button>
            </div>

            {modal === "colunas" && (
              <div>
                <div className="relative mb-3">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                  <input value={colSearch} onChange={(e) => setColSearch(e.target.value)}
                    placeholder="Buscar coluna..." className="w-full rounded-lg border bg-background py-2 pl-9 pr-3 text-sm" />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <h4 className="mb-2 text-sm font-semibold">Colunas visíveis (arraste para ordenar)</h4>
                    <div className="space-y-1">
                      {activeCols.filter((c) => c.label.toLowerCase().includes(colSearch.toLowerCase())).map((c) => (
                        <div key={c.key} draggable
                          onDragStart={() => { dragKey.current = c.key; }}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => {
                            const from = dragKey.current; if (!from || from === c.key) return;
                            setVisibleCols((cols) => {
                              const next = cols.filter((k) => k !== from);
                              next.splice(next.indexOf(c.key), 0, from);
                              return next;
                            });
                          }}
                          className="flex cursor-grab items-center justify-between rounded-lg border px-3 py-2 text-sm">
                          <span>⠿ {c.label}</span>
                          <button type="button" aria-label={`Remover ${c.label}`}
                            onClick={() => setVisibleCols((cols) => cols.filter((k) => k !== c.key))}>
                            <EyeOff className="h-4 w-4 text-muted-foreground" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <h4 className="mb-2 text-sm font-semibold">Colunas disponíveis</h4>
                    <div className="space-y-1">
                      {ALL_COLS.filter((c) => !visibleCols.includes(c.key) && c.label.toLowerCase().includes(colSearch.toLowerCase())).map((c) => (
                        <div key={c.key} className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm">
                          <span>{c.label}</span>
                          <button type="button" aria-label={`Adicionar ${c.label}`}
                            onClick={() => setVisibleCols((cols) => [...cols, c.key])}>
                            <Eye className="h-4 w-4 text-muted-foreground" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
                <Button size="sm" variant="ghost" className="mt-3" onClick={() => setVisibleCols(DEFAULT_COLS)}>Restaurar padrão</Button>
              </div>
            )}

            {modal === "avancadas" && (
              <div className="space-y-4">
                <label className="flex items-center justify-between gap-3 text-sm">
                  <span><strong>Otimizar busca</strong><span className="block text-xs text-muted-foreground">Filtra por nome na tela, sem nova chamada ao Meta a cada tecla.</span></span>
                  <input type="checkbox" checked={otimizarBusca} onChange={(e) => {
                    setOtimizarBusca(e.target.checked);
                    try { localStorage.setItem("traq-otimizar-busca", e.target.checked ? "1" : "0"); } catch { /* ok */ }
                  }} />
                </label>
                <label className="block text-sm"><strong>Status padrão</strong>
                  <span className="block text-xs text-muted-foreground">Status aplicado ao abrir o dashboard.</span>
                  <select value={statusFilter} className={`${selectCls} mt-1`}
                    onChange={(e) => { setStatusFilter(e.target.value); try { localStorage.setItem("traq-status-padrao", e.target.value); } catch { /* ok */ } }}>
                    <option value="qualquer">Qualquer</option><option value="ativo">Ativo</option><option value="desativado">Desativado</option>
                  </select>
                </label>
              </div>
            )}

            {modal === "diagnostico" && (
              <div className="space-y-3 text-sm">
                {diagLoading && <p>Conferindo UTMs dos anúncios no Meta…</p>}
                {diag && (
                  <>
                    <p><strong>{String(diag.okCount)}/{String(diag.total)}</strong> anúncio(s) com todas as UTMs
                      (utm_source, utm_medium, utm_campaign, utm_content).
                      {Number(diag.problemCount) > 0 ? ` ${String(diag.problemCount)} com problema — sem UTM a venda não atribui à campanha.` : " Tudo certo."}</p>
                    <div className="max-h-[50vh] space-y-1.5 overflow-y-auto">
                      {((diag.items as Record<string, unknown>[]) ?? []).map((i, idx) => (
                        <div key={idx} className={`rounded-lg border px-3 py-2 ${i.ok ? "" : "border-amber-500/50 bg-amber-500/5"}`}>
                          <div className="flex flex-wrap items-center gap-2">
                            <span>{i.ok ? "✅" : "⚠️"}</span>
                            <strong className="flex-1">{String(i.adName ?? i.accountName ?? "")}</strong>
                            <span className="text-xs text-muted-foreground">{String(i.accountName ?? "")} · {String(i.status ?? "")}</span>
                          </div>
                          {Boolean(i.error) && <p className="text-xs text-red-500">{String(i.error)}</p>}
                          {!i.ok && !i.error && <p className="text-xs text-muted-foreground">Faltando: {((i.missing as string[]) ?? []).join(", ")}{i.urlTags ? ` · url_tags: ${String(i.urlTags)}` : " · sem url_tags"}</p>}
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            {modal === "grafico" && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  <select value={chartMetric} onChange={(e) => setChartMetric(e.target.value)} className="rounded-lg border bg-background px-3 py-2 text-sm" aria-label="Métrica">
                    <option value="spend">Gastos</option><option value="clicks">Cliques</option>
                    <option value="impressions">Impressões</option><option value="ctr">CTR</option>
                    <option value="pageViews">Vis. de pág.</option>
                  </select>
                  <div className="flex overflow-hidden rounded-lg border">
                    {(["dia", "hora"] as const).map((g) => (
                      <button key={g} type="button" onClick={() => { setChartGran(g); loadChart(g); }}
                        className={`px-3 py-2 text-sm font-medium capitalize ${chartGran === g ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>{g}</button>
                    ))}
                  </div>
                  {chartLoading && <span className="self-center text-sm text-muted-foreground">Carregando…</span>}
                </div>
                <div className="flex flex-wrap gap-3 text-xs">
                  {chartSeries.map((s, i) => (
                    <span key={s.id} className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: CHART_COLORS[i % CHART_COLORS.length] }} />
                      {nameOf(s.id)}{s.error ? ` (erro: ${s.error})` : ""}
                    </span>
                  ))}
                </div>
                <svg viewBox="0 0 640 260" className="w-full rounded-xl border bg-muted/20">
                  {chartSeries.map((s, si) => {
                    const pts = chartLabels.map((label, li) => {
                      const p = s.points.find((x) => String(x.label) === label);
                      const x = chartLabels.length > 1 ? 30 + (li * 580) / (chartLabels.length - 1) : 320;
                      const y = 230 - ((Number(p?.[chartMetric]) || 0) / chartMax) * 200;
                      return `${x},${y}`;
                    }).join(" ");
                    return <polyline key={s.id} points={pts} fill="none" strokeWidth="2.5" stroke={CHART_COLORS[si % CHART_COLORS.length]} />;
                  })}
                  {chartLabels.map((label, li) => (
                    <text key={label} x={chartLabels.length > 1 ? 30 + (li * 580) / (chartLabels.length - 1) : 320} y={252}
                      fontSize="10" textAnchor="middle" fill="currentColor" opacity="0.6">
                      {chartGran === "dia" ? label.slice(5) : label}
                    </text>
                  ))}
                </svg>
                <p className="text-xs text-muted-foreground"><GitCompareArrows className="mr-1 inline h-3.5 w-3.5" />
                  Série do Meta por {chartGran === "dia" ? "dia" : "hora (fuso do anunciante)"} no período selecionado.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
