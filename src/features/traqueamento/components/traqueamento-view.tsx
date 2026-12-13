"use client";

// Traqueamento do Sidiney no formato que ele pediu (igual à estrutura
// da Utmify): sub-abas Contas | Campanhas | Conjuntos | Anúncios |
// Eventos | Configuração, filtros, tabela do funil com toggle que
// liga/desliga DIRETO no Facebook, linha de total. Dados ao vivo do
// Meta quando o token está conectado; sem token, dados gravados
// rotulados. IC/vendas/faturamento vêm do webhook da Hotmart.

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Building2, Copy, Check, Layers, Megaphone, MousePointerClick, Radio,
  RefreshCw, Settings, ShoppingCart, Wallet, XCircle, Image as ImageIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CountUp } from "@/components/shared/count-up";
import { createClient } from "@/lib/supabase/client";
import { COTACAO_USD_BRL } from "@/lib/trafego/seed-mes-2026-12";
import { UTM_SCRIPT, APPROVED_EVENTS, IC_EVENTS } from "@/lib/traqueamento/hotmart";

const WEBHOOK_URL = "https://focoflownovo.vercel.app/api/hotmart/webhook";
type Level = "account" | "campaign" | "adset" | "ad";
type Tab = Level | "eventos" | "config";

interface Row {
  id: string; name: string; accountId: string; accountName: string; product: string;
  status: string | null; effectiveStatus: string | null;
  campaignName: string | null; adsetName: string | null;
  spend: number; impressions: number; clicks: number; ctr: number;
  pageViews: number; ic: number; sales: number; pending: number; revenue: number;
}
interface EventRow {
  id: string; event_type: string; product_name: string | null; value: number | null;
  currency: string | null; utm_campaign: string | null; utm_content: string | null;
  created_at: string; event_at: string | null;
}
interface MetaConfig {
  metaTokenConfigured: boolean; hotmartHottokProtected: boolean; taxRate: number;
  accounts: { id: string; name: string; product: string }[];
}

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const div = (a: number, b: number) => (b > 0 ? a / b : null);
const moneyOrDash = (n: number | null) => (n === null ? "N/A" : brl(n));
const timeOf = (iso: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

const TABS: { key: Tab; label: string; icon: typeof Building2 }[] = [
  { key: "account", label: "Contas", icon: Building2 },
  { key: "campaign", label: "Campanhas", icon: Megaphone },
  { key: "adset", label: "Conjuntos", icon: Layers },
  { key: "ad", label: "Anúncios", icon: ImageIcon },
  { key: "eventos", label: "Eventos", icon: Radio },
  { key: "config", label: "Configuração", icon: Settings },
];
const LEVEL_NAME: Record<Level, string> = {
  account: "Conta", campaign: "Campanha", adset: "Conjunto", ad: "Anúncio",
};

export function TraqueamentoView({ workspaceId }: { workspaceId: string }) {
  const [tab, setTab] = useState<Tab>("campaign");
  const [rows, setRows] = useState<Row[]>([]);
  const [source, setSource] = useState<"meta" | "fallback">("fallback");
  const [tokenConfigured, setTokenConfigured] = useState(false);
  const [taxRate, setTaxRate] = useState(0.1382);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [config, setConfig] = useState<MetaConfig | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [statusFilter, setStatusFilter] = useState("todos");
  const [period, setPeriod] = useState("hoje");
  const [account, setAccount] = useState("todas");
  const [product, setProduct] = useState("todos");

  const level: Level = tab === "eventos" || tab === "config" ? "campaign" : tab;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ level, period, account, product, status: statusFilter, name });
      const res = await fetch(`/api/meta/insights?${params}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Erro ao carregar");
      setRows(json.rows ?? []); setSource(json.source);
      setTokenConfigured(Boolean(json.tokenConfigured));
      setTaxRate(json.taxRate ?? 0.1382); setUpdatedAt(json.updatedAt ?? null);
      if (json.metaError) toast.error(`Meta: ${json.metaError}. Mostrando dados gravados.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao carregar o traqueamento");
    } finally { setLoading(false); }
  }, [level, period, account, product, statusFilter, name]);

  const loadEvents = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase.from("hotmart_events")
      .select("id,event_type,product_name,value,currency,utm_campaign,utm_content,created_at,event_at")
      .eq("workspace_id", workspaceId).eq("is_test", false)
      .order("created_at", { ascending: false }).limit(100);
    setEvents((data ?? []) as EventRow[]);
  }, [workspaceId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadEvents(); }, [loadEvents]);
  useEffect(() => {
    fetch("/api/meta/config", { cache: "no-store" }).then((r) => r.json())
      .then((j) => { if (j.ok) setConfig(j); }).catch(() => {});
    const supabase = createClient();
    const channel = supabase.channel("hotmart-events-live")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "hotmart_events" }, () => { loadEvents(); load(); })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [load, loadEvents]);

  const totals = useMemo(() => rows.reduce((a, r) => ({
    spend: a.spend + r.spend, clicks: a.clicks + r.clicks, pageViews: a.pageViews + r.pageViews,
    ic: a.ic + r.ic, sales: a.sales + r.sales, pending: a.pending + r.pending,
    revenue: a.revenue + r.revenue, impressions: a.impressions + r.impressions,
  }), { spend: 0, clicks: 0, pageViews: 0, ic: 0, sales: 0, pending: 0, revenue: 0, impressions: 0 }), [rows]);

  const profit = (r: { revenue: number; spend: number }) => r.revenue - r.spend * (1 + taxRate);
  const roi = (r: { revenue: number; spend: number }) =>
    r.spend > 0 ? (r.revenue - r.spend * (1 + taxRate)) / (r.spend * (1 + taxRate)) : 0;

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
      setRows(prev); // rollback
      toast.error(e instanceof Error ? e.message : "Não consegui alterar no Facebook.");
    } finally { setToggling(null); }
  }

  const copy = async (text: string, key: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(key); toast.success("Copiado!"); }
    catch { toast.error("Não consegui copiar; selecione e copie manualmente."); }
  };

  const selectCls = "w-full rounded-lg border bg-background px-3 py-2 text-sm";
  const th = "whitespace-nowrap px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground";
  const td = "whitespace-nowrap px-3 py-2.5 text-sm";

  function renderTable() {
    const totalCtr = totals.impressions > 0 ? (totals.clicks / totals.impressions) * 100
      : rows.length ? rows.reduce((a, r) => a + r.ctr, 0) / rows.length : 0;
    return (
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[1180px] border-collapse">
          <thead className="border-b bg-muted/40">
            <tr>
              <th className={th}>Status</th>
              <th className={th}>{LEVEL_NAME[level]}</th>
              <th className={th}>Gasto</th><th className={th}>Cliques</th><th className={th}>CPC</th>
              <th className={th}>CTR</th><th className={th}>Vis. de pág.</th><th className={th}>CPV</th>
              <th className={th}>IC</th><th className={th}>CPI</th><th className={th}>Vendas</th>
              <th className={th}>Vendas pendentes</th><th className={th}>CPA</th>
              <th className={th}>Faturamento</th><th className={th}>Lucro</th><th className={th}>ROI</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const isActive = r.status === "ACTIVE" || r.effectiveStatus === "ACTIVE";
              const unknown = r.status === null && r.effectiveStatus === null;
              const p = profit(r);
              return (
                <tr key={r.id} className="border-b last:border-0 hover:bg-muted/30">
                  <td className={td}>
                    {level === "account" ? <span className="text-muted-foreground">—</span> : (
                      <button
                        type="button" role="switch" aria-checked={isActive}
                        aria-label={`${isActive ? "Desligar" : "Ligar"} ${r.name} no Facebook`}
                        disabled={toggling === r.id}
                        onClick={() => toggle(r)}
                        title={unknown ? "Status real aparece quando o Meta estiver conectado; o toque já tenta no Facebook" : isActive ? "Ativo no Facebook — toque para desligar" : "Pausado no Facebook — toque para ligar"}
                        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${isActive ? "bg-primary" : "bg-muted-foreground/30"}`}
                      >
                        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${isActive ? "left-[22px]" : "left-0.5"}`} />
                      </button>
                    )}
                  </td>
                  <td className={`${td} max-w-[260px]`}>
                    <div className="truncate font-medium" title={r.name}>{r.name}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {r.product}{level === "ad" && r.campaignName ? ` · ${r.campaignName}` : ""}
                      {unknown && level !== "account" ? " · status via Meta ao conectar" : ""}
                    </div>
                  </td>
                  <td className={td}>{brl(r.spend)}</td>
                  <td className={td}>{r.clicks}</td>
                  <td className={td}>{moneyOrDash(div(r.spend, r.clicks))}</td>
                  <td className={td}>{r.ctr.toFixed(2).replace(".", ",")}%</td>
                  <td className={td}>{r.pageViews}</td>
                  <td className={td}>{moneyOrDash(div(r.spend, r.pageViews))}</td>
                  <td className={td}>{r.ic}</td>
                  <td className={td}>{moneyOrDash(div(r.spend, r.ic))}</td>
                  <td className={td}>{r.sales}</td>
                  <td className={td}>{r.pending}</td>
                  <td className={td}>{moneyOrDash(div(r.spend, r.sales))}</td>
                  <td className={td}>{brl(r.revenue)}</td>
                  <td className={`${td} font-semibold ${p < 0 ? "text-red-500" : "text-emerald-500"}`}>{brl(p)}</td>
                  <td className={`${td} ${roi(r) < 0 ? "text-red-500" : "text-emerald-500"}`}>{roi(r).toFixed(2).replace(".", ",")}</td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr><td colSpan={16} className="px-3 py-8 text-center text-sm text-muted-foreground">
                {loading ? "Carregando…"
                  : source === "fallback" && (level === "adset" || level === "ad")
                    ? "Sem dados gravados neste nível. Conecte o Meta na aba Configuração para ver conjuntos e anúncios ao vivo, com liga/desliga direto no Facebook."
                    : "Nada neste filtro/período."}
              </td></tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot className="border-t-2 bg-muted/40 font-semibold">
              <tr>
                <td className={td}>—</td>
                <td className={td}>{rows.length} {level === "account" ? "contas" : level === "campaign" ? "campanhas" : level === "adset" ? "conjuntos" : "anúncios"}</td>
                <td className={td}>{brl(totals.spend)}</td><td className={td}>{totals.clicks}</td>
                <td className={td}>{moneyOrDash(div(totals.spend, totals.clicks))}</td>
                <td className={td}>{totalCtr.toFixed(2).replace(".", ",")}%</td>
                <td className={td}>{totals.pageViews}</td>
                <td className={td}>{moneyOrDash(div(totals.spend, totals.pageViews))}</td>
                <td className={td}>{totals.ic}</td>
                <td className={td}>{moneyOrDash(div(totals.spend, totals.ic))}</td>
                <td className={td}>{totals.sales}</td><td className={td}>{totals.pending}</td>
                <td className={td}>{moneyOrDash(div(totals.spend, totals.sales))}</td>
                <td className={td}>{brl(totals.revenue)}</td>
                <td className={`${td} ${profit(totals) < 0 ? "text-red-500" : "text-emerald-500"}`}>{brl(profit(totals))}</td>
                <td className={td}>{roi(totals).toFixed(2).replace(".", ",")}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </Card>
    );
  }

  const cards = [
    { icon: Wallet, label: "Gasto no período", value: totals.spend, format: brl },
    { icon: MousePointerClick, label: "IC", value: totals.ic, format: (n: number) => String(Math.round(n)) },
    { icon: ShoppingCart, label: "Vendas", value: totals.sales, format: (n: number) => String(Math.round(n)) },
    { icon: XCircle, label: "Lucro (fat. − gasto − imposto)", value: profit(totals), format: brl },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {TABS.map((t) => (
          <button key={t.key} type="button" onClick={() => setTab(t.key)}
            className={`flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-medium transition-colors ${tab === t.key ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"}`}>
            <t.icon className="h-4 w-4" />{t.label}
          </button>
        ))}
        <span className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
          <span className={`rounded-full px-2 py-0.5 font-semibold ${source === "meta" ? "bg-emerald-500/15 text-emerald-600" : "bg-amber-500/15 text-amber-600"}`}>
            {source === "meta" ? "Meta ao vivo" : "Dados gravados — conecte o Meta"}
          </span>
          {updatedAt && `Atualizado às ${timeOf(updatedAt)}`}
          <Button size="sm" onClick={() => { load(); loadEvents(); }} disabled={loading}>
            <RefreshCw className={`mr-1 h-4 w-4 ${loading ? "animate-spin" : ""}`} />Atualizar
          </Button>
        </span>
      </div>

      {!tokenConfigured && tab !== "config" && (
        <Card className="border-amber-500/40 p-3 text-sm">
          O Meta ainda não está conectado: a tabela mostra os dados gravados e o liga/desliga
          só passa a valer no Facebook depois da conexão. Passo a passo na aba <strong>Configuração</strong>.
        </Card>
      )}

      {(tab === "account" || tab === "campaign" || tab === "adset" || tab === "ad") && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {cards.map((c, i) => (
              <Card key={c.label} className="p-4" style={{ animation: `card-in .5s ${i * 80}ms both` }}>
                <c.icon className="mb-2 h-5 w-5 text-primary" />
                <div className="text-xs uppercase tracking-wide text-muted-foreground">{c.label}</div>
                <div className="text-xl font-bold"><CountUp value={c.value} format={c.format} /></div>
              </Card>
            ))}
          </div>

          <Card className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
            <label className="text-xs font-medium text-muted-foreground">Nome
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Filtrar por nome" className={`${selectCls} mt-1`} />
            </label>
            <label className="text-xs font-medium text-muted-foreground">Status
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={`${selectCls} mt-1`}>
                <option value="todos">Todos</option><option value="ativo">Ativo</option>
              </select>
            </label>
            <label className="text-xs font-medium text-muted-foreground">Período
              <select value={period} onChange={(e) => setPeriod(e.target.value)} className={`${selectCls} mt-1`}>
                <option value="hoje">Hoje</option><option value="ontem">Ontem</option>
                <option value="7d">Últimos 7 dias</option><option value="30d">Últimos 30 dias</option>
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

          {renderTable()}
          <p className="text-xs text-muted-foreground">
            Lucro = faturamento Hotmart − gasto − imposto do Meta ({(taxRate * 100).toFixed(2).replace(".", ",")}%).
            Faturamento convertido a R$ {COTACAO_USD_BRL.toFixed(2)}/US$. Desligar aqui desliga no Facebook na hora (com o Meta conectado).
          </p>
        </>
      )}

      {tab === "eventos" && (
        <Card className="p-4">
          <h3 className="mb-2 flex items-center gap-2 font-semibold"><Radio className="h-4 w-4" />Eventos da Hotmart em tempo real</h3>
          {events.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum evento ainda. O webhook já está cadastrado na Hotmart; a próxima venda ou IC aparece aqui na hora.</p>
          ) : events.map((e) => {
            const isSale = APPROVED_EVENTS.includes(e.event_type);
            const isIc = IC_EVENTS.includes(e.event_type);
            return (
              <div key={e.id} className="flex flex-wrap items-center gap-2 border-b py-2 text-sm last:border-0">
                <span className="text-muted-foreground">{timeOf(e.event_at ?? e.created_at)}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${isSale ? "bg-emerald-500/15 text-emerald-600" : isIc ? "bg-amber-500/15 text-amber-600" : "bg-red-500/15 text-red-600"}`}>
                  {isSale ? "Venda aprovada" : isIc ? "IC · aguardando pagamento" : e.event_type}
                </span>
                <span className="font-medium">{e.product_name ?? "Produto"}</span>
                {e.value !== null && <span>{e.currency === "USD" ? `${usd(e.value)} ≈ ${brl(e.value * COTACAO_USD_BRL)}` : brl(e.value)}</span>}
                {e.utm_campaign && <span className="truncate text-xs text-muted-foreground">{e.utm_campaign}{e.utm_content ? ` · ${e.utm_content}` : ""}</span>}
              </div>
            );
          })}
        </Card>
      )}

      {tab === "config" && (
        <div className="space-y-4">
          <Card className="space-y-3 p-4">
            <h3 className="font-semibold">Integrações</h3>
            {[
              { name: "Hotmart (webhook)", ok: true, detail: `Ativo — IC e vendas em tempo real${config?.hotmartHottokProtected ? ", protegido por hottok" : ""}.` },
              { name: "Meta Ads (contas, campanhas, conjuntos, anúncios + liga/desliga)", ok: Boolean(config?.metaTokenConfigured ?? tokenConfigured), detail: (config?.metaTokenConfigured ?? tokenConfigured) ? "Conectado — dados ao vivo e toggle valendo no Facebook." : "Não conectado — falta o token (passo a passo abaixo)." },
            ].map((i) => (
              <div key={i.name} className="flex flex-wrap items-center gap-2 border-b pb-3 text-sm last:border-0 last:pb-0">
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${i.ok ? "bg-emerald-500/15 text-emerald-600" : "bg-amber-500/15 text-amber-600"}`}>
                  {i.ok ? "Conectado" : "Pendente"}
                </span>
                <span className="font-medium">{i.name}</span>
                <span className="text-muted-foreground">{i.detail}</span>
              </div>
            ))}
            <div className="text-sm text-muted-foreground">
              Contas: {(config?.accounts ?? []).map((a) => `${a.name} (${a.id})`).join(" · ") || "CA 02 - BOLO FATIAS · CA 03 - KIDS ATIVIDADES - BR"}
              {" "}· Imposto do Meta aplicado no lucro: {((config?.taxRate ?? taxRate) * 100).toFixed(2).replace(".", ",")}%
            </div>
          </Card>

          <Card className="space-y-3 p-4">
            <h3 className="font-semibold">Conectar o Meta (uma vez, ~5 minutos)</h3>
            <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
              <li>Abra o <strong>Gerenciador de Negócios</strong> (business.facebook.com) → <strong>Configurações do negócio</strong>.</li>
              <li>Em <strong>Usuários → Usuários do sistema</strong>, crie um usuário do sistema (ex.: “FocoFlow”) com função <strong>Administrador</strong> — ou use um existente.</li>
              <li>Atribua a ele as contas <strong>CA 02 - BOLO FATIAS</strong> e <strong>CA 03 - KIDS ATIVIDADES - BR</strong> com permissão total (gerenciar campanhas).</li>
              <li>Clique em <strong>Gerar novo token</strong>, escolha seu app e marque as permissões <code>ads_management</code> e <code>ads_read</code> (sem expiração, se oferecer).</li>
              <li>Na <strong>Vercel</strong> → projeto <strong>focoflownovo</strong> → <strong>Settings → Environment Variables</strong>, crie <code>META_ACCESS_TOKEN</code> com o token, em <strong>Production</strong>.</li>
              <li>Faça <strong>Redeploy</strong>. Pronto: as abas passam a mostrar o Meta ao vivo e o liga/desliga vale no Facebook.</li>
            </ol>
            <p className="text-xs text-muted-foreground">O token fica só na Vercel, nunca aparece na tela nem no código. Não cole o token em chat.</p>
          </Card>

          <Card className="space-y-3 p-4">
            <h3 className="font-semibold">Webhook da Hotmart</h3>
            <div className="flex items-center gap-2">
              <code className="flex-1 truncate rounded bg-muted px-3 py-2 text-xs">{WEBHOOK_URL}</code>
              <Button size="sm" onClick={() => copy(WEBHOOK_URL, "url")}>
                {copied === "url" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} Copiar
              </Button>
            </div>
            <h3 className="pt-2 font-semibold">Script de UTM para as páginas de venda</h3>
            <p className="text-sm text-muted-foreground">
              Cole antes de <code>&lt;/body&gt;</code>: leva utm_campaign/utm_medium/utm_content do anúncio
              ao checkout, e a venda volta já atribuída à campanha, conjunto e criativo.
            </p>
            <pre className="max-h-40 overflow-auto rounded bg-muted p-3 text-[11px] leading-relaxed">{UTM_SCRIPT}</pre>
            <Button size="sm" variant="secondary" onClick={() => copy(UTM_SCRIPT, "script")}>
              {copied === "script" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} Copiar script
            </Button>
          </Card>
        </div>
      )}
    </div>
  );
}
