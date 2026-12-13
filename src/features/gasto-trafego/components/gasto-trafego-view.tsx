"use client";

// Gasto em tráfego infoproduto: relatórios que o Muse manda (Utmify)
// gravados no Supabase (tabela traffic_reports), por data, produto e
// campanha, com filtro de data e totais do período. Se a tabela ainda
// não existir (SQL pendente), salva neste aparelho, avisa na tela e
// sobe sozinho para a nuvem quando a tabela aparecer.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays, Cloud, CloudOff, Download, Megaphone, Pencil, Plus, Trash2, X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CountUp } from "@/components/shared/count-up";
import { EmptyState } from "@/components/shared/empty-state";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { createClient } from "@/lib/supabase/client";
import {
  decodeTrafficImportCode, sanitizeTrafficRow, toDbRow, type TrafficRowInput,
} from "@/lib/trafego/import-code";
import { SEED_MES_2026_12, SEED_MES_FLAG, HOTMART_SEED_2026_12, HOTMART_SEED_FLAG, COTACAO_USD_BRL, type HotmartSaleInput } from "@/lib/trafego/seed-mes-2026-12";

interface TrafficRow extends TrafficRowInput {
  id: string;
}

const STORAGE_KEY = "focoflow-gasto-trafego";

interface Props {
  workspaceId: string;
  userId: string;
}

/** Hoje em America/Sao_Paulo, yyyy-MM-dd. */
function todaySP(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
}

const brl = (n: number | null | undefined) =>
  n === null || n === undefined
    ? "—"
    : n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const intFmt = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : n.toLocaleString("pt-BR");
const pctFmt = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : `${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
const dateFmt = (key: string) => {
  const [y, m, d] = key.split("-");
  return `${d}/${m}/${y}`;
};

const sum = (rows: TrafficRow[], pick: (r: TrafficRow) => number | null | undefined) =>
  rows.reduce((acc, r) => acc + (pick(r) ?? 0), 0);
const hasAny = (rows: TrafficRow[], pick: (r: TrafficRow) => number | null | undefined) =>
  rows.some((r) => pick(r) !== null && pick(r) !== undefined);
/** Custo por IC = gasto ÷ IC (null/— quando IC é 0 ou não apurado). */
const custoPorIc = (gasto: number | null | undefined, ic: number | null | undefined) =>
  gasto === null || gasto === undefined || !ic ? null : gasto / ic;

type Preset = "hoje" | "ontem" | "7d" | "30d" | "tudo" | "custom";

const EMPTY_FORM = {
  data: "", produto: "", campanha: "", gasto: "", impostoMeta: "", cliques: "",
  visitas: "", ctr: "", ic: "", compras: "", faturamento: "", notas: "",
};

export function GastoTrafegoView({ workspaceId, userId }: Props) {
  const [rows, setRows] = useState<TrafficRow[]>([]);
  const [hotmartRows, setHotmartRows] = useState<HotmartSaleInput[]>(HOTMART_SEED_2026_12);
  const [hotmartCloud, setHotmartCloud] = useState<boolean | null>(null);
  const [cloud, setCloud] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [preset, setPreset] = useState<Preset>("30d");
  const [produtoFiltro, setProdutoFiltro] = useState<string>("todos");
  const [from, setFrom] = useState(todaySP(-29));
  const [to, setTo] = useState(todaySP());
  const [pendingImport, setPendingImport] = useState<TrafficRowInput[] | null>(null);
  const [importText, setImportText] = useState("");
  const [importing, setImporting] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ ...EMPTY_FORM, data: todaySP() });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const formRef = useRef<HTMLDivElement>(null);

  const loadLocal = useCallback((): TrafficRow[] => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as TrafficRow[];
      return Array.isArray(parsed) ? parsed.filter((r) => r && r.id && r.data && r.produto) : [];
    } catch {
      return [];
    }
  }, []);

  const persistLocal = useCallback((next: TrafficRow[]) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* segue sem travar */
    }
  }, []);

  const load = useCallback(async () => {
    const supabase = createClient();
    // Relatório do mês sobe sozinho (sem toque), uma vez por aparelho/versão.
    try {
      if (!localStorage.getItem(SEED_MES_FLAG)) {
        const { error: seedError } = await supabase.from("traffic_reports").upsert(
          SEED_MES_2026_12.map((r) => toDbRow(r, workspaceId, userId, "muse")),
          { onConflict: "workspace_id,report_date,product,campaign" },
        );
        if (!seedError) {
          localStorage.setItem(SEED_MES_FLAG, "1");
          toast.success("Relatório do mês carregado no FocoFlow.");
        }
      }
    } catch { /* tenta de novo na próxima abertura */ }
    // Vendas Hotmart dia a dia: seed sobe sozinho; sem a tabela, usa o embutido.
    try {
      if (!localStorage.getItem(HOTMART_SEED_FLAG)) {
        const { error: hSeedError } = await supabase.from("hotmart_sales").upsert(
          HOTMART_SEED_2026_12.map((r) => ({ workspace_id: workspaceId, created_by: userId, sale_date: r.data, product: r.produto, sales_count: r.vendas, revenue_usd: r.usd, source: "hotmart" })),
          { onConflict: "workspace_id,sale_date,product" },
        );
        if (!hSeedError) localStorage.setItem(HOTMART_SEED_FLAG, "1");
      }
      const { data: hData, error: hError } = await supabase.from("hotmart_sales").select("*").eq("workspace_id", workspaceId);
      if (!hError && hData && hData.length) {
        setHotmartCloud(true);
        setHotmartRows((hData as Record<string, unknown>[]).map((r) => ({ data: String(r.sale_date), produto: String(r.product), vendas: Number(r.sales_count), usd: Number(r.revenue_usd) })));
      } else setHotmartCloud(false);
    } catch { setHotmartCloud(false); }
    const { data, error } = await supabase
      .from("traffic_reports")
      .select("*")
      .eq("workspace_id", workspaceId)
      .order("report_date", { ascending: false })
      .order("created_at", { ascending: false });
    if (error) {
      setCloud(false);
      setRows(loadLocal());
      setLoading(false);
      return;
    }
    setCloud(true);
    let list: TrafficRow[] = ((data ?? []) as Record<string, unknown>[]).map((r) => ({
      id: String(r.id),
      data: String(r.report_date),
      produto: String(r.product),
      campanha: (r.campaign as string) || undefined,
      conta: (r.ad_account as string) || undefined,
      gasto: r.spend === null ? null : Number(r.spend),
      impostoMeta: r.meta_tax === null ? null : Number(r.meta_tax),
      cliques: r.clicks === null ? null : Number(r.clicks),
      visitas: r.page_views === null ? null : Number(r.page_views),
      custoPorVisita: r.cost_per_view === null ? null : Number(r.cost_per_view),
      ctr: r.ctr === null ? null : Number(r.ctr),
      ic: r.ic === null ? null : Number(r.ic),
      compras: r.purchases === null ? null : Number(r.purchases),
      faturamento: r.revenue === null ? null : Number(r.revenue),
      moeda: (r.currency as string) || "BRL",
      notas: (r.notes as string) || undefined,
    }));
    // Sobe o que ficou só neste aparelho enquanto o SQL não tinha rodado.
    const localOnly = loadLocal().filter(
      (l) => !list.some((c) => c.data === l.data && c.produto === l.produto && (c.campanha ?? "") === (l.campanha ?? "")),
    );
    if (localOnly.length) {
      const { error: upError } = await supabase.from("traffic_reports").upsert(
        localOnly.map((l) => toDbRow(l, workspaceId, userId, "muse")),
        { onConflict: "workspace_id,report_date,product,campaign" },
      );
      if (!upError) {
        persistLocal([]);
        toast.success("Relatórios deste aparelho foram enviados para a nuvem.");
        const again = await supabase
          .from("traffic_reports").select("id").eq("workspace_id", workspaceId).limit(1);
        if (!again.error) list = [...localOnly, ...list];
      }
    }
    setRows(list);
    setLoading(false);
  }, [workspaceId, userId, loadLocal, persistLocal]);

  useEffect(() => {
    void load();
  }, [load]);

  // Link de importação do Muse (?importar=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("importar");
    if (!code) return;
    window.history.replaceState(null, "", window.location.pathname);
    const payload = decodeTrafficImportCode(code);
    if (payload) setPendingImport(payload.linhas);
    else toast.error("O link de importação não é válido.");
  }, []);

  async function saveRows(inputs: TrafficRowInput[], source: "muse" | "manual"): Promise<boolean> {
    if (cloud) {
      const { error } = await createClient().from("traffic_reports").upsert(
        inputs.map((r) => toDbRow(r, workspaceId, userId, source)),
        { onConflict: "workspace_id,report_date,product,campaign" },
      );
      if (error) {
        toast.error("Não consegui salvar na nuvem. Tenta de novo.");
        return false;
      }
      await load();
      return true;
    }
    const next = [...rows];
    for (const input of inputs) {
      const idx = next.findIndex(
        (r) => r.data === input.data && r.produto === input.produto && (r.campanha ?? "") === (input.campanha ?? ""),
      );
      if (idx >= 0) next[idx] = { ...next[idx], ...input };
      else next.unshift({ ...input, id: crypto.randomUUID() });
    }
    persistLocal(next);
    setRows(next);
    return true;
  }

  async function confirmImport() {
    if (!pendingImport || importing) return;
    setImporting(true);
    try {
      if (await saveRows(pendingImport, "muse")) {
        toast.success("Relatório adicionado.");
        setPendingImport(null);
        const dates = pendingImport.map((r) => r.data).sort();
        setPreset("custom");
        setFrom(dates[0]);
        setTo(dates[dates.length - 1]);
      }
    } finally {
      setImporting(false);
    }
  }

  function applyPreset(p: Preset) {
    setPreset(p);
    if (p === "hoje") { setFrom(todaySP()); setTo(todaySP()); }
    if (p === "ontem") { setFrom(todaySP(-1)); setTo(todaySP(-1)); }
    if (p === "7d") { setFrom(todaySP(-6)); setTo(todaySP()); }
    if (p === "30d") { setFrom(todaySP(-29)); setTo(todaySP()); }
    if (p === "tudo") { setFrom(""); setTo(""); }
  }

  const dateFiltered = useMemo(
    () =>
      rows
        .filter((r) => (!from || r.data >= from) && (!to || r.data <= to))
        .sort((a, b) => b.data.localeCompare(a.data) || a.produto.localeCompare(b.produto)),
    [rows, from, to],
  );

  // Produtos presentes no período (produto = página de venda ativa na campanha)
  // Filtro de data vale para TUDO: tráfego, totais, resumo por produto e Hotmart.
  const hotmartDateFiltered = useMemo(
    () => hotmartRows.filter((r) => (!from || r.data >= from) && (!to || r.data <= to)),
    [hotmartRows, from, to],
  );
  const produtosNoPeriodo = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of dateFiltered) map.set(r.produto, (map.get(r.produto) ?? 0) + 1);
    for (const r of hotmartDateFiltered) if (!map.has(r.produto)) map.set(r.produto, 0);
    return [...map.entries()].map(([produto, linhas]) => ({ produto, linhas }))
      .sort((a, b) => a.produto.localeCompare(b.produto));
  }, [dateFiltered, hotmartDateFiltered]);

  // Se trocar a data e o produto escolhido não estiver no novo período,
  // volta para "todos" — o filtro de data sempre mostra os números dele.
  useEffect(() => {
    if (produtoFiltro !== "todos" && !produtosNoPeriodo.some((p) => p.produto === produtoFiltro)) {
      setProdutoFiltro("todos");
    }
  }, [produtosNoPeriodo, produtoFiltro]);

  const filtered = useMemo(
    () => produtoFiltro === "todos" ? dateFiltered : dateFiltered.filter((r) => r.produto === produtoFiltro),
    [dateFiltered, produtoFiltro],
  );

  // Subtotal por produto no período/filtro atual
  const hotmartFiltered = useMemo(
    () => produtoFiltro === "todos" ? hotmartDateFiltered : hotmartDateFiltered.filter((r) => r.produto === produtoFiltro),
    [hotmartDateFiltered, produtoFiltro],
  );
  const hotmartTotals = useMemo(() => {
    const vendas = hotmartFiltered.reduce((a, r) => a + r.vendas, 0);
    const usd = hotmartFiltered.reduce((a, r) => a + r.usd, 0);
    return { vendas, usd, brl: usd * COTACAO_USD_BRL };
  }, [hotmartFiltered]);
  const porProduto = useMemo(() => {
    const map = new Map<string, TrafficRow[]>();
    for (const r of filtered) map.set(r.produto, [...(map.get(r.produto) ?? []), r]);
    for (const r of hotmartFiltered) if (!map.has(r.produto)) map.set(r.produto, []);
    return [...map.entries()].map(([produto, list]) => {
      const gasto = sum(list, (r) => r.gasto);
      const ic = sum(list, (r) => r.ic);
      const h = hotmartFiltered.filter((r) => r.produto === produto);
      const vendas = h.reduce((a, r) => a + r.vendas, 0);
      const usd = h.reduce((a, r) => a + r.usd, 0);
      return {
        produto, linhas: list.length, gasto,
        imposto: sum(list, (r) => r.impostoMeta),
        temImposto: hasAny(list, (r) => r.impostoMeta),
        cliques: sum(list, (r) => r.cliques),
        visitas: sum(list, (r) => r.visitas),
        ic, custoPorIc: custoPorIc(gasto, ic),
        vendas, usd, brl: usd * COTACAO_USD_BRL,
      };
    }).sort((a, b) => b.gasto - a.gasto || b.usd - a.usd);
  }, [filtered, hotmartFiltered]);

  const totals = useMemo(() => {
    const gasto = sum(filtered, (r) => r.gasto);
    const imposto = sum(filtered, (r) => r.impostoMeta);
    const visitas = sum(filtered, (r) => r.visitas);
    const faturamento = sum(filtered, (r) => r.faturamento);
    const custoTotal = gasto + imposto;
    const ctrRows = filtered.filter((r) => r.ctr !== null && r.ctr !== undefined);
    return {
      gasto, imposto, custoTotal, visitas, faturamento,
      cliques: sum(filtered, (r) => r.cliques),
      ic: sum(filtered, (r) => r.ic),
      compras: sum(filtered, (r) => r.compras),
      custoPorVisita: visitas > 0 ? gasto / visitas : null,
      custoPorIc: custoPorIc(gasto, sum(filtered, (r) => r.ic)),
      ctrMedio: ctrRows.length ? ctrRows.reduce((a, r) => a + (r.ctr ?? 0), 0) / ctrRows.length : null,
      lucro: hasAny(filtered, (r) => r.faturamento) ? faturamento - custoTotal : null,
      roas: custoTotal > 0 && hasAny(filtered, (r) => r.faturamento) ? faturamento / custoTotal : null,
      temImposto: hasAny(filtered, (r) => r.impostoMeta),
    };
  }, [filtered]);

  async function submitForm() {
    if (saving) return;
    const input = sanitizeTrafficRow({
      data: form.data, produto: form.produto, campanha: form.campanha,
      gasto: form.gasto, impostoMeta: form.impostoMeta, cliques: form.cliques,
      visitas: form.visitas, ctr: form.ctr, ic: form.ic, compras: form.compras,
      faturamento: form.faturamento, notas: form.notas,
    });
    if (!input) {
      toast.error("Preenche pelo menos a data e o produto.");
      return;
    }
    setSaving(true);
    try {
      if (editingId && cloud) {
        const { error } = await createClient()
          .from("traffic_reports")
          .update(toDbRow(input, workspaceId, userId, "manual"))
          .eq("id", editingId);
        if (error) { toast.error("Não consegui salvar na nuvem. Tenta de novo."); return; }
        await load();
      } else if (editingId) {
        const next = rows.map((r) => (r.id === editingId ? { ...r, ...input } : r));
        persistLocal(next);
        setRows(next);
      } else if (!(await saveRows([input], "manual"))) {
        return;
      }
      toast.success(editingId ? "Linha atualizada." : "Linha adicionada.");
      setEditingId(null);
      setForm({ ...EMPTY_FORM, data: todaySP() });
      setShowForm(false);
    } finally {
      setSaving(false);
    }
  }

  function startEdit(row: TrafficRow) {
    const s = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n).replace(".", ","));
    setEditingId(row.id);
    setForm({
      data: row.data, produto: row.produto, campanha: row.campanha ?? "",
      gasto: s(row.gasto), impostoMeta: s(row.impostoMeta), cliques: s(row.cliques),
      visitas: s(row.visitas), ctr: s(row.ctr), ic: s(row.ic), compras: s(row.compras),
      faturamento: s(row.faturamento), notas: row.notas ?? "",
    });
    setShowForm(true);
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  async function remove(id: string) {
    if (cloud) {
      const { error } = await createClient().from("traffic_reports").delete().eq("id", id);
      if (error) { toast.error("Não consegui excluir na nuvem. Tenta de novo."); return; }
    } else {
      persistLocal(rows.filter((r) => r.id !== id));
    }
    setRows(rows.filter((r) => r.id !== id));
  }

  const presetBtn = (p: Preset, label: string) => (
    <Button
      key={p} type="button" size="sm"
      variant={preset === p ? "default" : "outline"}
      onClick={() => applyPreset(p)}
    >
      {label}
    </Button>
  );

  const statCards: { label: string; value: number; format: (n: number) => string; cls: string }[] = [
    { label: "Gasto", value: totals.gasto, format: (n) => brl(n), cls: "from-orange-500 to-rose-500" },
    { label: "Imposto do Meta", value: totals.imposto, format: (n) => (totals.temImposto ? brl(n) : "—"), cls: "from-amber-500 to-orange-600" },
    { label: "Custo total", value: totals.custoTotal, format: (n) => brl(n), cls: "from-rose-500 to-red-600" },
    { label: "Cliques", value: totals.cliques, format: (n) => intFmt(Math.round(n)), cls: "from-sky-500 to-blue-600" },
    { label: "Visitas na página", value: totals.visitas, format: (n) => intFmt(Math.round(n)), cls: "from-violet-500 to-purple-600" },
    { label: "Custo por visita", value: totals.custoPorVisita ?? 0, format: () => brl(totals.custoPorVisita), cls: "from-fuchsia-500 to-pink-600" },
    { label: "CTR médio", value: totals.ctrMedio ?? 0, format: () => pctFmt(totals.ctrMedio), cls: "from-cyan-500 to-teal-600" },
    { label: "IC", value: totals.ic, format: (n) => intFmt(Math.round(n)), cls: "from-indigo-500 to-blue-700" },
    { label: "Custo por IC", value: totals.custoPorIc ?? 0, format: () => brl(totals.custoPorIc), cls: "from-blue-500 to-indigo-700" },
  ];

  const field = (label: string, key: keyof typeof EMPTY_FORM, props: Record<string, string> = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={`trafego-${key}`}>{label}</Label>
      <Input
        id={`trafego-${key}`}
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        {...props}
      />
    </div>
  );

  return (
    <div className="space-y-4">
      {cloud === false && (
        <Card className="border-warning/60 bg-warning/5 p-4 text-sm">
          <p className="flex items-start gap-2">
            <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <span>
              <strong>Falta rodar o SQL no Supabase</strong> para esta aba salvar na nuvem. Por
              enquanto salva só neste aparelho — e sobe sozinho quando o SQL for rodado (arquivo{" "}
              <code>supabase/SQL-PARA-RODAR-AGORA.sql</code>, um arquivo só).
            </span>
          </p>
        </Card>
      )}
      {cloud === true && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Cloud className="h-3.5 w-3.5 text-success" /> Salvo no Supabase — sincroniza celular e notebook.
        </p>
      )}

      {pendingImport && (
        <Card className="border-primary/50 bg-primary/5 p-4">
          <p className="font-semibold">Relatório do Muse aguardando</p>
          <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
            {pendingImport.map((r, i) => (
              <li key={i}>
                {dateFmt(r.data)} · {r.produto}
                {r.campanha ? ` · ${r.campanha}` : ""} · gasto {brl(r.gasto)}
                {r.impostoMeta !== null && r.impostoMeta !== undefined ? ` · imposto Meta ${brl(r.impostoMeta)}` : ""}
                {" "}· IC {intFmt(r.ic)} · custo/IC {brl(custoPorIc(r.gasto, r.ic))}
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" onClick={confirmImport} loading={importing} disabled={importing}>
              <Download className="mr-2 h-4 w-4" /> Adicionar ao relatório
            </Button>
            <Button type="button" variant="outline" onClick={() => setPendingImport(null)}>
              Agora não
            </Button>
          </div>
        </Card>
      )}

      {/* Filtro de data */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-2">
          <CalendarDays className="h-4 w-4 text-primary" />
          <span className="text-sm font-semibold">Período</span>
          {presetBtn("hoje", "Hoje")}
          {presetBtn("ontem", "Ontem")}
          {presetBtn("7d", "7 dias")}
          {presetBtn("30d", "30 dias")}
          {presetBtn("tudo", "Tudo")}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:max-w-md">
          <div className="space-y-1.5">
            <Label htmlFor="trafego-de">De</Label>
            <Input id="trafego-de" type="date" value={from}
              onChange={(e) => { setFrom(e.target.value); setPreset("custom"); }} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="trafego-ate">Até</Label>
            <Input id="trafego-ate" type="date" value={to}
              onChange={(e) => { setTo(e.target.value); setPreset("custom"); }} />
          </div>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Escolhe uma data (de = até) para ver só os números daquele dia — filtra tudo: tráfego, totais, resumo por produto e vendas Hotmart.
        </p>
        <div className="mt-4 border-t pt-3">
          <p className="text-sm font-semibold">Produto <span className="font-normal text-muted-foreground">(página de venda ativa na campanha)</span></p>
          <p className="mt-1 text-xs text-muted-foreground">
            {produtosNoPeriodo.length === 0
              ? "Nenhum produto neste período."
              : `Produtos neste período: ${produtosNoPeriodo.map((p) => p.produto).join(" · ")}`}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="button" size="sm" variant={produtoFiltro === "todos" ? "default" : "outline"}
              onClick={() => setProdutoFiltro("todos")}>
              Todos os produtos ({dateFiltered.length})
            </Button>
            {produtosNoPeriodo.map((p) => (
              <Button key={p.produto} type="button" size="sm"
                variant={produtoFiltro === p.produto ? "default" : "outline"}
                onClick={() => setProdutoFiltro(p.produto)}>
                {p.produto} ({p.linhas})
              </Button>
            ))}
          </div>
        </div>
      </Card>

      {/* Resumo por produto: lista horizontal, só faturamento, gasto e lucro */}
      {porProduto.length > 0 && (
        <section className="overflow-hidden rounded-2xl border-2 border-primary/30 bg-card">
          <div className="flex flex-wrap items-baseline justify-between gap-2 bg-primary/10 px-4 py-3">
            <p className="text-lg font-extrabold tracking-tight">Resumo por produto{produtoFiltro !== "todos" ? `: ${produtoFiltro}` : ""}</p>
            <p className="text-xs text-muted-foreground">Faturamento Hotmart · lucro = faturamento R$ − gasto com imposto</p>
          </div>
          <div className="hidden grid-cols-[minmax(180px,2fr)_repeat(3,minmax(110px,1fr))] gap-3 border-b px-4 py-2 text-[11px] font-bold uppercase tracking-wide text-muted-foreground md:grid">
            <span>Produto</span><span className="text-right">Faturamento</span><span className="text-right">Gasto</span><span className="text-right">Lucro</span>
          </div>
          <ul className="divide-y">
            {porProduto.map((p, i) => {
              const custo = p.gasto + (p.temImposto ? p.imposto : 0);
              const lucro = p.brl - custo;
              const maxBase = Math.max(...porProduto.map((x) => Math.max(x.brl, x.gasto + (x.temImposto ? x.imposto : 0))), 1);
              const cores = ["bg-orange-500","bg-emerald-500","bg-sky-500","bg-violet-500","bg-rose-500","bg-amber-500","bg-teal-500","bg-indigo-500"];
              return (
                <li key={p.produto} className="px-4 py-3">
                  <div className="grid items-center gap-3 md:grid-cols-[minmax(180px,2fr)_repeat(3,minmax(110px,1fr))]">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-base font-extrabold text-white ${cores[i % cores.length]}`}>{p.produto.trim().charAt(0).toUpperCase()}</span>
                      <span className="truncate font-bold">{p.produto}</span>
                    </div>
                    <span className="flex justify-between md:block md:text-right"><span className="text-xs text-muted-foreground md:hidden">Faturamento</span><span><b>US$ {p.usd.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</b><span className="block text-xs text-muted-foreground">≈ {brl(p.brl)}</span></span></span>
                    <span className="flex justify-between md:block md:text-right"><span className="text-xs text-muted-foreground md:hidden">Gasto</span><span><b>{brl(custo)}</b><span className="block text-xs text-muted-foreground">com imposto</span></span></span>
                    <span className={`flex justify-between md:block md:text-right ${lucro < 0 ? "text-destructive" : "text-success"}`}><span className="text-xs text-muted-foreground md:hidden">Lucro</span><b>≈ {brl(lucro)}</b></span>
                  </div>
                  <div className="mt-2 space-y-1 pl-[52px]" aria-hidden>
                    <div className="h-1.5 rounded-full bg-secondary"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${Math.min(100, (p.brl / maxBase) * 100)}%` }} /></div>
                    <div className="h-1.5 rounded-full bg-secondary"><div className="h-full rounded-full bg-orange-500 transition-all" style={{ width: `${Math.min(100, (custo / maxBase) * 100)}%` }} /></div>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="px-4 py-2 text-[11px] text-muted-foreground"><span className="font-bold text-emerald-600">■</span> faturamento R$ &nbsp;<span className="font-bold text-orange-500">■</span> gasto com imposto · cotação R$ {COTACAO_USD_BRL.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}/US$</p>
        </section>
      )}

      {/* Hotmart do período filtrado + lucro cruzando com o gasto do período */}
      <Card className="border-emerald-500/50 bg-emerald-500/5 p-4">
        <p className="font-semibold">Hotmart — período filtrado{produtoFiltro !== "todos" ? `: ${produtoFiltro}` : ""}</p>
        <div className="mt-2 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div><p className="text-xs uppercase text-muted-foreground">Vendas</p><p className="text-lg font-bold">{hotmartTotals.vendas}</p></div>
          <div><p className="text-xs uppercase text-muted-foreground">Faturamento US$</p><p className="text-lg font-bold">US$ {hotmartTotals.usd.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</p></div>
          <div><p className="text-xs uppercase text-muted-foreground">Faturamento R$</p><p className="text-lg font-bold">≈ {brl(hotmartTotals.brl)}</p></div>
          <div><p className="text-xs uppercase text-muted-foreground">Lucro (período)</p><p className={`text-lg font-bold ${hotmartTotals.brl - totals.custoTotal < 0 ? "text-destructive" : "text-success"}`}>≈ {brl(hotmartTotals.brl - totals.custoTotal)}</p></div>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">Cotação R$ {COTACAO_USD_BRL.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}/US$. Lucro = faturamento Hotmart do período − (gasto + imposto do Meta do período).{hotmartCloud === false ? " Vendas Hotmart exibidas do relatório embutido até rodar o SQL da tabela hotmart_sales." : ""}</p>
      </Card>

      {/* Totais do período */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {statCards.map((c, idx) => (
          <Card
            key={c.label}
            className={`cascade card-lift bg-gradient-to-br p-4 text-white ${c.cls}`}
            style={{ animationDelay: `${Math.min(idx, 12) * 55}ms` }}
          >
            <p className="text-xs font-medium uppercase tracking-wide opacity-90">{c.label}</p>
            <p className="mt-1 text-xl font-bold">
              <CountUp value={c.value} format={c.format} />
            </p>
          </Card>
        ))}
      </div>

      {/* Linhas */}
      {loading ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Carregando relatórios...</p>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Megaphone}
          title={rows.length === 0 ? "Nenhum relatório ainda" : "Nada neste período"}
          description={
            rows.length === 0
              ? "Quando o Muse mandar um relatório de campanhas, ele entra aqui. Você também pode adicionar uma linha manualmente."
              : "Troca a data do filtro ou toca em Tudo para ver todos os relatórios."
          }
          action={
            rows.length > 0 ? (
              <Button type="button" onClick={() => applyPreset("tudo")}>Ver tudo</Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1 text-sm">
            {[["Gasto", brl(totals.gasto)],["Cliques no link", intFmt(totals.cliques)],["Visitas na página", intFmt(totals.visitas)],["IC", intFmt(totals.ic)],["Compras", intFmt(totals.compras)]].map(([label, value], i, arr) => (
              <span key={label} className="flex items-center gap-1">
                <span className="rounded-full bg-primary/10 px-3 py-1.5"><b>{value}</b> <span className="text-muted-foreground">{label}</span></span>
                {i < arr.length - 1 && <span className="font-bold text-primary">→</span>}
              </span>
            ))}
          </div>
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[1180px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                {["Data", "Produto / campanha", "Gasto", "Imposto Meta", "Cliques no link", "Custo/clique", "CTR", "Visitas", "Custo/visita", "IC", "Custo/IC", "Compras", "Custo/compra", ""].map((h) => (
                  <th key={h} className="px-3 py-3 font-semibold">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                return (
                  <tr key={r.id} className="border-b last:border-0 hover:bg-secondary/40">
                    <td className="whitespace-nowrap px-3 py-3">{dateFmt(r.data)}</td>
                    <td className="px-3 py-3">
                      <span className="text-base font-bold">{r.produto}</span>
                      {r.campanha && <span className="block text-xs text-muted-foreground">{r.campanha}</span>}
                      {r.notas && <span className="block text-xs text-muted-foreground">{r.notas}</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">{brl(r.gasto)}</td>
                    <td className="whitespace-nowrap px-3 py-3">{brl(r.impostoMeta)}</td>
                    <td className="px-3 py-3">{intFmt(r.cliques)}</td>
                    <td className="whitespace-nowrap px-3 py-3">{r.cliques && r.cliques > 0 && r.gasto ? brl(r.gasto / r.cliques) : "—"}</td>
                    <td className="px-3 py-3">{pctFmt(r.ctr)}</td>
                    <td className="px-3 py-3">{intFmt(r.visitas)}</td>
                    <td className="whitespace-nowrap px-3 py-3">{brl(r.custoPorVisita)}</td>
                    <td className="px-3 py-3">{intFmt(r.ic)}</td>
                    <td className="whitespace-nowrap px-3 py-3">{brl(custoPorIc(r.gasto, r.ic))}</td>
                    <td className="px-3 py-3">{intFmt(r.compras)}</td>
                    <td className="whitespace-nowrap px-3 py-3">{r.compras && r.compras > 0 && r.gasto ? brl(r.gasto / r.compras) : "—"}</td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <Button type="button" variant="ghost" size="icon" aria-label="Editar linha" onClick={() => startEdit(r)}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button type="button" variant="ghost" size="icon" aria-label="Apagar linha" onClick={() => setDeleteId(r.id)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 bg-secondary/50 font-bold">
                <td className="px-3 py-3" colSpan={2}>TOTAL DO PERÍODO{produtoFiltro !== "todos" ? ` — ${produtoFiltro}` : porProduto.length ? ` — ${porProduto.map((p) => p.produto).join(" · ")}` : ""}</td>
                <td className="whitespace-nowrap px-3 py-3">{brl(totals.gasto)}</td>
                <td className="whitespace-nowrap px-3 py-3">{totals.temImposto ? brl(totals.imposto) : "—"}</td>
                <td className="px-3 py-3">{intFmt(totals.cliques)}</td>
                <td className="whitespace-nowrap px-3 py-3">{totals.cliques > 0 ? brl(totals.gasto / totals.cliques) : "—"}</td>
                <td className="px-3 py-3">{pctFmt(totals.ctrMedio)}</td>
                <td className="px-3 py-3">{intFmt(totals.visitas)}</td>
                <td className="whitespace-nowrap px-3 py-3">{brl(totals.custoPorVisita)}</td>
                <td className="px-3 py-3">{intFmt(totals.ic)}</td>
                <td className="whitespace-nowrap px-3 py-3">{brl(totals.custoPorIc)}</td>
                <td className="px-3 py-3">{intFmt(totals.compras)}</td>
                <td className="whitespace-nowrap px-3 py-3">{totals.compras > 0 ? brl(totals.gasto / totals.compras) : "—"}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </Card>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Custo por IC = gasto ÷ IC (— quando IC é 0). Custo total = gasto + imposto do Meta. Vendas e faturamento vêm da Hotmart (não da Utmify); lucro = faturamento Hotmart − gasto com imposto.
      </p>

      {/* Adicionar / editar */}
      <div ref={formRef}>
        {!showForm ? (
          <Button type="button" variant="outline" onClick={() => setShowForm(true)}>
            <Plus className="mr-2 h-4 w-4" /> Adicionar linha manualmente
          </Button>
        ) : (
          <Card className="p-4">
            <p className="font-semibold">{editingId ? "Editar linha" : "Nova linha"}</p>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {field("Data", "data", { type: "date" })}
              {field("Produto", "produto", { placeholder: "Rebanadas de Pastel" })}
              {field("Campanha", "campanha", { placeholder: "Campanha 09" })}
              {field("Gasto (R$)", "gasto", { inputMode: "decimal", placeholder: "25,54" })}
              {field("Imposto do Meta (R$)", "impostoMeta", { inputMode: "decimal", placeholder: "0,00" })}
              {field("Cliques", "cliques", { inputMode: "numeric" })}
              {field("Visitas na página", "visitas", { inputMode: "numeric" })}
              {field("CTR (%)", "ctr", { inputMode: "decimal", placeholder: "2,35" })}
              {field("IC", "ic", { inputMode: "numeric" })}
              {field("Notas", "notas", { placeholder: "Parcial até 09:06" })}
            </div>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline"
                onClick={() => { setShowForm(false); setEditingId(null); setForm({ ...EMPTY_FORM, data: todaySP() }); }}>
                <X className="mr-2 h-4 w-4" /> Cancelar
              </Button>
              <Button type="button" onClick={submitForm} loading={saving} disabled={saving}>
                <Plus className="mr-2 h-4 w-4" /> {editingId ? "Salvar alterações" : "Adicionar"}
              </Button>
            </div>
          </Card>
        )}
      </div>

      {/* Colar link do Muse */}
      <Card className="p-4">
        <Label htmlFor="trafego-importar">Ou cola o link de importação que o Muse mandou no chat</Label>
        <div className="mt-2 flex flex-wrap gap-2">
          <Input
            id="trafego-importar" value={importText} onChange={(e) => setImportText(e.target.value)}
            placeholder="https://focoflownovo.vercel.app/gasto-trafego-infoproduto?importar=..."
            className="min-w-0 flex-1"
          />
          <Button
            type="button" variant="outline" disabled={!importText.trim()}
            onClick={() => {
              const payload = decodeTrafficImportCode(importText);
              if (!payload) { toast.error("Esse link não é válido."); return; }
              setPendingImport(payload.linhas);
              setImportText("");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <Download className="mr-2 h-4 w-4" /> Importar
          </Button>
        </div>
      </Card>

      <ConfirmDialog
        open={deleteId !== null}
        onOpenChange={(o) => !o && setDeleteId(null)}
        title="Apagar esta linha?"
        description="A linha do relatório será apagada e não pode ser recuperada."
        onConfirm={async () => {
          if (!deleteId) return false;
          await remove(deleteId);
          setDeleteId(null);
          return true;
        }}
      />
    </div>
  );
}
