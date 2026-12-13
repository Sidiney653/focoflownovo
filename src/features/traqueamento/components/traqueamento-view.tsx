"use client";

// Traqueamento próprio: eventos da Hotmart ao vivo (webhook), totais do
// dia em dólar e real, por produto e por campanha (UTM), cruzando com o
// gasto da aba de tráfego para o lucro. Sem evento ainda = tela de
// configuração com a URL do webhook e o script de UTM para copiar.

import { useCallback, useEffect, useMemo, useState } from "react";
import { Copy, Check, RefreshCw, Radio, ShoppingCart, XCircle, MousePointerClick, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CountUp } from "@/components/shared/count-up";
import { createClient } from "@/lib/supabase/client";
import { COTACAO_USD_BRL } from "@/lib/trafego/seed-mes-2026-12";
import { UTM_SCRIPT, APPROVED_EVENTS, IC_EVENTS } from "@/lib/traqueamento/hotmart";

const WEBHOOK_URL = "https://focoflownovo.vercel.app/api/hotmart/webhook";

interface EventRow {
  id: string; event_type: string; transaction: string; product_name: string | null;
  status: string | null; value: number | null; currency: string | null;
  buyer_name: string | null; utm_campaign: string | null; utm_content: string | null;
  created_at: string; event_at: string | null;
}

const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const todaySP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const dayOf = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));
const timeOf = (iso: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

function label(e: EventRow): { text: string; cls: string } {
  if (APPROVED_EVENTS.includes(e.event_type)) return { text: "Venda aprovada", cls: "bg-emerald-500/15 text-emerald-600" };
  if (IC_EVENTS.includes(e.event_type)) return { text: "IC · aguardando pagamento", cls: "bg-amber-500/15 text-amber-600" };
  if (/CANCEL/.test(e.event_type)) return { text: "Cancelada", cls: "bg-red-500/15 text-red-600" };
  if (/REFUND|CHARGEBACK/.test(e.event_type)) return { text: "Reembolso/chargeback", cls: "bg-red-500/15 text-red-600" };
  return { text: e.event_type, cls: "bg-muted text-muted-foreground" };
}

export function TraqueamentoView({ workspaceId }: { workspaceId: string }) {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [gastoHoje, setGastoHoje] = useState<number | null>(null);
  const [tableMissing, setTableMissing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState<string | null>(null);

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data, error } = await supabase.from("hotmart_events")
      .select("id,event_type,transaction,product_name,status,value,currency,buyer_name,utm_campaign,utm_content,created_at,event_at")
      .eq("workspace_id", workspaceId).eq("is_test", false)
      .order("created_at", { ascending: false }).limit(300);
    if (error) { setTableMissing(true); setEvents([]); }
    else { setTableMissing(false); setEvents((data ?? []) as EventRow[]); }
    const { data: traffic } = await supabase.from("traffic_reports")
      .select("spend,meta_tax").eq("workspace_id", workspaceId).eq("report_date", todaySP());
    setGastoHoje(traffic?.length
      ? traffic.reduce((a, r) => a + (Number(r.spend) || 0) + (Number(r.meta_tax) || 0), 0)
      : null);
    setLoading(false);
  }, [workspaceId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase.channel("hotmart-events-live")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "hotmart_events" }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [load]);

  const hoje = useMemo(() => events.filter((e) => dayOf(e.event_at ?? e.created_at) === todaySP()), [events]);
  const vendas = hoje.filter((e) => APPROVED_EVENTS.includes(e.event_type));
  const ics = hoje.filter((e) => IC_EVENTS.includes(e.event_type));
  const canceladas = hoje.filter((e) => /CANCEL|REFUND|CHARGEBACK/.test(e.event_type));
  const faturamentoUsd = vendas.reduce((a, e) => a + (e.currency === "USD" ? (e.value ?? 0) : 0), 0);
  const lucro = gastoHoje === null ? null : faturamentoUsd * COTACAO_USD_BRL - gastoHoje;

  const porProduto = useMemo(() => {
    const map = new Map<string, { vendas: number; usd: number }>();
    for (const e of vendas) {
      const key = e.product_name ?? "Sem produto";
      const cur = map.get(key) ?? { vendas: 0, usd: 0 };
      cur.vendas += 1; cur.usd += e.currency === "USD" ? (e.value ?? 0) : 0;
      map.set(key, cur);
    }
    return [...map.entries()].sort((a, b) => b[1].usd - a[1].usd);
  }, [vendas]);

  const porCampanha = useMemo(() => {
    const map = new Map<string, { ic: number; vendas: number; usd: number }>();
    for (const e of hoje) {
      const key = e.utm_campaign ?? "Sem UTM (orgânico/direto)";
      const cur = map.get(key) ?? { ic: 0, vendas: 0, usd: 0 };
      if (IC_EVENTS.includes(e.event_type)) cur.ic += 1;
      if (APPROVED_EVENTS.includes(e.event_type)) { cur.vendas += 1; cur.usd += e.currency === "USD" ? (e.value ?? 0) : 0; }
      map.set(key, cur);
    }
    return [...map.entries()].sort((a, b) => b[1].usd - a[1].usd);
  }, [hoje]);

  const copy = async (text: string, key: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(key); toast.success("Copiado!"); }
    catch { toast.error("Não consegui copiar; selecione e copie manualmente."); }
  };

  const cards = [
    { icon: MousePointerClick, label: "IC hoje", value: ics.length, format: (n: number) => String(Math.round(n)) },
    { icon: ShoppingCart, label: "Vendas hoje", value: vendas.length, format: (n: number) => String(Math.round(n)) },
    { icon: Wallet, label: `Faturamento hoje`, value: faturamentoUsd, format: usd, sub: `≈ ${brl(faturamentoUsd * COTACAO_USD_BRL)} (R$ ${COTACAO_USD_BRL.toFixed(2)}/US$)` },
    { icon: XCircle, label: "Canceladas hoje", value: canceladas.length, format: (n: number) => String(Math.round(n)) },
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <span className="relative flex h-2.5 w-2.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
        </span>
        Ao vivo via webhook da Hotmart
        <Button variant="ghost" size="sm" onClick={load} className="ml-auto"><RefreshCw className="mr-1 h-4 w-4" />Atualizar</Button>
      </div>

      {tableMissing && (
        <Card className="border-amber-500/40 p-4 text-sm">
          A tabela de eventos ainda não existe no Supabase. Rode o SQL novo
          (<code>supabase/SQL-PARA-RODAR-AGORA.sql</code>, bloco 0021) uma vez e esta aba acende sozinha.
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((c, i) => (
          <Card key={c.label} className="p-4" style={{ animation: `card-in .5s ${i * 80}ms both` }}>
            <c.icon className="mb-2 h-5 w-5 text-primary" />
            <div className="text-xs uppercase tracking-wide text-muted-foreground">{c.label}</div>
            <div className="text-2xl font-bold"><CountUp value={c.value} format={c.format} /></div>
            {c.sub && <div className="text-xs text-muted-foreground">{c.sub}</div>}
          </Card>
        ))}
      </div>

      <Card className="p-4">
        <div className="text-sm text-muted-foreground">Lucro de hoje (faturamento − gasto + imposto do Meta)</div>
        <div className={`text-2xl font-bold ${lucro !== null && lucro < 0 ? "text-red-500" : "text-emerald-500"}`}>
          {lucro === null ? "— (sem gasto lançado hoje na aba de tráfego)" : brl(lucro)}
        </div>
        {gastoHoje !== null && <div className="text-xs text-muted-foreground">Gasto + imposto hoje: {brl(gastoHoje)}</div>}
      </Card>

      {(porProduto.length > 0 || porCampanha.length > 0) && (
        <div className="grid gap-3 lg:grid-cols-2">
          <Card className="p-4">
            <h3 className="mb-2 font-semibold">Vendas de hoje por produto</h3>
            {porProduto.map(([name, v]) => (
              <div key={name} className="flex justify-between border-b py-2 text-sm last:border-0">
                <span>{name}</span><span className="font-semibold">{v.vendas} · {usd(v.usd)} ≈ {brl(v.usd * COTACAO_USD_BRL)}</span>
              </div>
            ))}
          </Card>
          <Card className="p-4">
            <h3 className="mb-2 font-semibold">Hoje por campanha (UTM)</h3>
            {porCampanha.map(([name, v]) => (
              <div key={name} className="flex justify-between gap-2 border-b py-2 text-sm last:border-0">
                <span className="truncate">{name}</span>
                <span className="shrink-0 font-semibold">IC {v.ic} · Vendas {v.vendas} · {usd(v.usd)}</span>
              </div>
            ))}
          </Card>
        </div>
      )}

      <Card className="p-4">
        <h3 className="mb-2 flex items-center gap-2 font-semibold"><Radio className="h-4 w-4" />Eventos recentes</h3>
        {loading ? <p className="text-sm text-muted-foreground">Carregando…</p>
        : events.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nenhum evento ainda. Configure o webhook abaixo na Hotmart e a próxima venda ou IC aparece aqui na hora.
          </p>
        ) : events.slice(0, 50).map((e) => {
          const l = label(e);
          return (
            <div key={e.id} className="flex flex-wrap items-center gap-2 border-b py-2 text-sm last:border-0">
              <span className="text-muted-foreground">{timeOf(e.event_at ?? e.created_at)}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${l.cls}`}>{l.text}</span>
              <span className="font-medium">{e.product_name ?? "Produto"}</span>
              {e.value !== null && <span>{e.currency === "USD" ? usd(e.value) : `${e.currency ?? ""} ${e.value.toFixed(2)}`}</span>}
              {e.utm_campaign && <span className="truncate text-xs text-muted-foreground">{e.utm_campaign}{e.utm_content ? ` · ${e.utm_content}` : ""}</span>}
            </div>
          );
        })}
      </Card>

      <Card className="space-y-3 p-4">
        <h3 className="font-semibold">Configurar na Hotmart (2 minutos)</h3>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Na Hotmart: <strong>Ferramentas → Webhook → Cadastrar webhook</strong>.</li>
          <li>Cole a URL abaixo e marque: compra aprovada, aguardando pagamento, cancelada e reembolsada.</li>
          <li>Salve. A próxima venda/IC cai aqui em tempo real, sem depender de pixel.</li>
        </ol>
        <div className="flex items-center gap-2">
          <code className="flex-1 truncate rounded bg-muted px-3 py-2 text-xs">{WEBHOOK_URL}</code>
          <Button size="sm" onClick={() => copy(WEBHOOK_URL, "url")}>
            {copied === "url" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} Copiar
          </Button>
        </div>
        <h3 className="pt-2 font-semibold">Script de UTM para as páginas de venda</h3>
        <p className="text-sm text-muted-foreground">
          Cole antes de <code>&lt;/body&gt;</code> nas suas páginas: ele leva utm_campaign/utm_content do anúncio
          até o checkout da Hotmart, e a venda volta aqui já com a campanha e o criativo.
        </p>
        <pre className="max-h-40 overflow-auto rounded bg-muted p-3 text-[11px] leading-relaxed">{UTM_SCRIPT}</pre>
        <Button size="sm" variant="secondary" onClick={() => copy(UTM_SCRIPT, "script")}>
          {copied === "script" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} Copiar script
        </Button>
      </Card>
    </div>
  );
}
