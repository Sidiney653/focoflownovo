"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight, BadgeCheck, Check, ClipboardPaste, Download, ExternalLink, Library, Pencil, Plus,
  RefreshCw, Rocket, Search, Trash2, TrendingUp, ArrowLeftRight, X,
} from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CountUp } from "@/components/shared/count-up";
import { burstConfetti } from "@/components/shared/confetti";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { cn } from "@/lib/utils";
import { decodeImportCode, type MuseImportPayload } from "@/lib/offers/import-code";
import type { Offer } from "@/services/offers.service";
import { OfertasProntasView } from "@/features/ofertas-prontas/components/ofertas-prontas-view";
import { ProdutosProntosView } from "@/features/produtos-prontos/components/produtos-prontos-view";
import {
  createMuseOfferAction, createOfferAction, deleteOfferAction, moveOfferOriginAction,
  recordOfferCountAction, refreshOfferDataAction, toggleOfferApprovedAction,
  updateOfferLinksAction, updateOfferManualAction,
} from "../actions";

function todayKey(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR");
}

function fmtShort(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

function daysRunning(startedOn: string | null): number | null {
  if (!startedOn) return null;
  const start = new Date(`${startedOn}T12:00:00`).getTime();
  return Math.max(0, Math.floor((Date.now() - start) / 86400000));
}

function isEscalada(o: Offer): boolean {
  const days = daysRunning(o.adsStartedOn);
  return o.adCount >= 80 && days !== null && days >= 30;
}

// Sub-abas: Todas / Minhas (ele cadastra) / Do Muse / Ofertas Validadas
// (ofertas aprovadas e modeladas, com página, copies e criativos).
type Tab = "todas" | "minhas" | "muse" | "aprovadas" | "prontos";

const COUNTRIES = [
  { value: "BR", label: "Brasil" },
  { value: "US", label: "Estados Unidos" },
  { value: "ES", label: "Espanha" },
  { value: "MX", label: "México" },
  { value: "AR", label: "Argentina" },
  { value: "CL", label: "Chile" },
  { value: "CO", label: "Colômbia" },
  { value: "PT", label: "Portugal" },
];

export function OfertasValidadasView({
  offers: initial,
  workspaceId,
  userId,
}: {
  offers: Offer[];
  workspaceId: string;
  userId: string;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [offers, setOffers] = useState(initial);
  const [tab, setTab] = useState<Tab>("todas");
  const [deleteId, setDeleteId] = useState<string | null>(null);

  // Formulário de nova oferta — só o link da Biblioteca; o resto é puxado automaticamente.
  const [link, setLink] = useState("");
  const [museLink, setMuseLink] = useState("");
  // Importação de um toque: link que o Muse manda quando o Sidiney aprova uma oferta minerada.
  const [pendingImport, setPendingImport] = useState<Extract<MuseImportPayload, { tipo: "validada" }> | null>(null);
  const [importText, setImportText] = useState("");
  const [fetchingIds, setFetchingIds] = useState<Set<string>>(new Set());
  // Edição manual (quando a Biblioteca bloqueia a leitura automática)
  const [manualId, setManualId] = useState<string | null>(null);
  const [manualName, setManualName] = useState("");
  const [manualPrice, setManualPrice] = useState("");
  const [manualSalesLink, setManualSalesLink] = useState("");
  const [manualCount, setManualCount] = useState("");
  const [manualSince, setManualSince] = useState("");
  const [savingManual, setSavingManual] = useState(false);

  // Busca na biblioteca
  const [keyword, setKeyword] = useState("");
  const [country, setCountry] = useState("BR");
  const [minDays, setMinDays] = useState("30");
  const [minCreatives, setMinCreatives] = useState("80");
  const [searchOpened, setSearchOpened] = useState(false);

  // Atualização de contagem por card
  const [updateCount, setUpdateCount] = useState<Record<string, string>>({});
  const [updateDate, setUpdateDate] = useState<Record<string, string>>({});
  const [videoUrl, setVideoUrl] = useState<Record<string, string>>({});

  useEffect(() => setOffers(initial), [initial]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("aba") === "validadas" || params.get("aba") === "aprovadas") setTab("aprovadas");
    if (params.get("aba") === "prontos") setTab("prontos");
    const code = params.get("importar");
    if (!code) return;
    const payload = decodeImportCode(code);
    if (payload?.tipo === "pronta") {
      // Oferta modelada: abre a sub-aba Ofertas Validadas e deixa o
      // código na URL para ela mostrar o card de importação.
      setTab("aprovadas");
      return;
    }
    window.history.replaceState(null, "", window.location.pathname);
    if (payload?.tipo === "validada") {
      // Regra nova: oferta minerada entra sozinha em Do Muse, sem toque.
      // (O caminho principal é o POST automático do Minerador; este link
      // é o reserva e também não pede confirmação.)
      setTab("muse");
      void addOfferFromLink(payload.link, "muse", { data: payload });
    } else {
      toast.error("O link de importação não é válido.");
    }
  }, []);

  const counts = useMemo(() => {
    const minhas = offers.filter((o) => o.origin === "minhas").length;
    const muse = offers.filter((o) => o.origin === "muse").length;
    return {
      total: offers.length,
      minhas,
      muse,
      aprovadas: offers.filter((o) => o.approved).length,
      retiradas: offers.filter((o) => o.adCount === 0).length,
      anuncios: offers.reduce((acc, o) => acc + o.adCount, 0),
    };
  }, [offers]);

  const visible = useMemo(() => {
    if (tab === "minhas") return offers.filter((o) => o.origin === "minhas" && !o.approved);
    if (tab === "muse") return offers.filter((o) => o.origin === "muse" && !o.approved);
    if (tab === "aprovadas") return offers.filter((o) => o.approved);
    return offers;
  }, [offers, tab]);

  function refresh() {
    startTransition(() => router.refresh());
  }

  /** Cria a oferta só com o link e depois roda a verificação automática que puxa o resto. */
  const [adding, setAdding] = useState(false);
  async function addOfferFromLink(
    rawUrl: string,
    origin: "minhas" | "muse",
    opts?: { approved?: boolean; data?: Extract<MuseImportPayload, { tipo: "validada" }> },
  ) {
    if (adding) return;
    let url = rawUrl.trim();
    if (url && !/^https?:\/\//.test(url)) url = `https://${url}`;
    if (!/^https?:\/\/.+\..+/.test(url)) { toast.error("Informe o link da Biblioteca de Anúncios."); return; }
    setAdding(true);
    try {
    const res = origin === "muse"
      ? await createMuseOfferAction({
          link: url.trim(),
          nome: opts?.data?.nome,
          preco: opts?.data?.preco,
          paginaVendas: opts?.data?.paginaVendas,
          facebookPerfil: opts?.data?.facebookPerfil,
          anuncios: opts?.data?.anuncios,
          desde: opts?.data?.desde,
        })
      : await createOfferAction({ link: url.trim() });
    if (!res.ok) { toast.error(res.error); return; }
    if (origin === "minhas") setLink("");
    else setMuseLink("");
    toast.success("Oferta criada. Buscando os dados na Biblioteca...");
    refresh();
    const offerId = res.data.offerId;
    if (opts?.approved) await toggleOfferApprovedAction(offerId);
    if (opts?.data?.nome && opts?.data?.paginaVendas && opts?.data?.anuncios) {
      toast.success("Oferta do Muse entrou em Do Muse.");
      refresh();
      return;
    }
    setFetchingIds((p) => new Set(p).add(offerId));
    const pulled = await refreshOfferDataAction(offerId);
    setFetchingIds((p) => {
      const next = new Set(p);
      next.delete(offerId);
      return next;
    });
    if (!pulled.ok) toast.error(pulled.error);
    else toast.success("Dados da oferta puxados da Biblioteca.");
    refresh();
    } finally { setAdding(false); }
  }

  async function addOffer() {
    await addOfferFromLink(link, "minhas");
  }

  async function retryPull(offer: Offer) {
    setFetchingIds((p) => new Set(p).add(offer.id));
    const res = await refreshOfferDataAction(offer.id);
    setFetchingIds((p) => {
      const next = new Set(p);
      next.delete(offer.id);
      return next;
    });
    if (!res.ok) toast.error(res.error);
    else toast.success("Dados da oferta puxados da Biblioteca.");
    refresh();
  }

  function openManualEdit(offer: Offer) {
    setManualId(offer.id);
    setManualName(offer.name === "Buscando dados da oferta…" ? "" : offer.name);
    setManualPrice(offer.price ?? "");
    setManualSalesLink(offer.salesLink);
    setManualCount(String(offer.adCount || ""));
    setManualSince(offer.adsStartedOn ?? "");
  }

  async function saveManualEdit(offer: Offer) {
    if (!manualName.trim()) { toast.error("Informe o nome da oferta."); return; }
    setSavingManual(true);
    const res = await updateOfferManualAction(offer.id, {
      name: manualName.trim(),
      price: manualPrice.trim() || undefined,
      salesLink: manualSalesLink.trim() || undefined,
      adCount: Number(manualCount) || 0,
      adsStartedOn: manualSince || null,
    });
    setSavingManual(false);
    if (!res.ok) { toast.error(res.error); return; }
    toast.success("Dados da oferta salvos.");
    setManualId(null);
    refresh();
  }

  async function recordCount(offer: Offer) {
    const count = Number(updateCount[offer.id]);
    if (Number.isNaN(count) || count < 0) return;
    const res = await recordOfferCountAction({
      offerId: offer.id,
      count,
      date: updateDate[offer.id] || todayKey(),
    });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Quantidade atualizada.");
    setUpdateCount((p) => ({ ...p, [offer.id]: "" }));
    refresh();
  }

  async function runAction(offer: Offer, fn: (id: string) => Promise<{ ok: boolean; error?: string }>, okMsg: string) {
    const res = await fn(offer.id);
    if (!res.ok) {
      toast.error(res.error ?? "Algo deu errado.");
      return;
    }
    toast.success(okMsg);
    refresh();
  }

  function openLibrarySearch() {
    const params = new URLSearchParams({
      active_status: "active",
      ad_type: "all",
      country,
      is_targeted_country: "false",
      media_type: "all",
      search_type: "keyword",
      q: keyword.trim(),
    });
    window.open(`https://www.facebook.com/ads/library/?${params.toString()}`, "_blank", "noopener,noreferrer");
    setSearchOpened(true);
  }

  function saveSearchAsOffer() {
    if (!keyword.trim()) return;
    document.getElementById("form-nova-oferta")?.scrollIntoView({ behavior: "smooth" });
    toast.info("Cole só o link da oferta encontrada no formulário abaixo — o sistema puxa o resto sozinho.");
  }

  const statCards = [
    { label: "Ofertas cadastradas", value: counts.total },
    { label: "Minhas ofertas", value: counts.minhas },
    { label: "Do Muse", value: counts.muse },
    { label: "Aprovadas", value: counts.aprovadas },
    { label: "Retiradas da biblioteca", value: counts.retiradas },
    { label: "Anúncios ativos somados", value: counts.anuncios },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Ofertas Mineradas"
        description="Ofertas mineradas na Biblioteca de Anúncios, separadas entre as que você cadastrou e as que o Muse garimpou. Tudo salvo no seu workspace e sincronizado entre celular e notebook."
      />

      {/* Sub-abas: Minhas / Do Muse / Ofertas Validadas (modeladas) */}
      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
        <TabsList className="flex-wrap">
          <TabsTrigger value="todas">Todas ({counts.total})</TabsTrigger>
          <TabsTrigger value="minhas">Minhas ({offers.filter((o) => o.origin === "minhas" && !o.approved).length})</TabsTrigger>
          <TabsTrigger value="muse">Do Muse ({offers.filter((o) => o.origin === "muse" && !o.approved).length})</TabsTrigger>
          <TabsTrigger value="aprovadas">Ofertas Aprovadas ({counts.aprovadas})</TabsTrigger>
          <TabsTrigger value="prontos">Produtos Prontos</TabsTrigger>
        </TabsList>
      </Tabs>

      {tab === "aprovadas" && (
        <p className="text-sm text-muted-foreground">
          Ofertas que você aprovou — prontas para cair no próximo espaço da fila.
          Desaprovar devolve a oferta para a aba de origem.
        </p>
      )}
      {tab !== "prontos" && (
        <>

      {pendingImport && (
        <Card className="cascade border-primary/60 bg-primary/5">
          <CardContent className="space-y-3 p-4">
            <p className="flex items-center gap-2 font-semibold">
              <Rocket className="h-5 w-5 text-primary" /> Oferta do Muse aguardando
            </p>
            <p className="break-all text-sm text-muted-foreground">
              {pendingImport.nome ? <><strong className="text-foreground">{pendingImport.nome}</strong> · </> : null}
              {pendingImport.link}
            </p>
            <p className="text-sm text-muted-foreground">
              Ela entra na aba <strong>Do Muse</strong> com nome, preço, página de vendas e
              anúncios. A aprovação é depois, para modelar.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                loading={adding}
                disabled={adding}
                onClick={async () => {
                  await addOfferFromLink(pendingImport.link, "muse", { data: pendingImport });
                  setPendingImport(null);
                }}
              >
                <Check className="h-4 w-4" /> Adicionar em Do Muse
              </Button>
              <Button variant="outline" onClick={() => setPendingImport(null)}>
                <X className="h-4 w-4" /> Ignorar
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Dashboard */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {statCards.map((s, i) => (
          <Card key={s.label} className="cascade card-lift stat-lift" style={{ animationDelay: `${Math.min(i, 10) * 55}ms` }}>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">{s.label}</p>
              <p className="mt-1 text-2xl font-bold tracking-tight"><CountUp value={s.value} /></p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Buscar na biblioteca */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Library className="h-5 w-5 text-primary" /> Buscar na biblioteca
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="busca-palavra">Palavra-chave</Label>
              <Input id="busca-palavra" value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="Ex.: emagrecimento" />
            </div>
            <div className="space-y-1.5">
              <Label>País</Label>
              <Select value={country} onValueChange={setCountry}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {COUNTRIES.map((c) => (
                    <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="busca-dias">Mínimo de dias ativa</Label>
              <Input id="busca-dias" type="number" min={0} value={minDays} onChange={(e) => setMinDays(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="busca-criativos">Mínimo de criativos</Label>
              <Input id="busca-criativos" type="number" min={0} value={minCreatives} onChange={(e) => setMinCreatives(e.target.value)} />
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            A Biblioteca de Anúncios da Meta bloqueia a leitura automática direto do navegador, então a busca abre
            a Biblioteca em uma nova aba com a palavra-chave e o país aplicados. Os filtros de {minDays || 30} dias
            e {minCreatives || 80} criativos no mínimo devem ser conferidos nos resultados — nenhum dado da
            biblioteca é inventado aqui: conte as ofertas que passarem no filtro e salve-as manualmente no painel.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={openLibrarySearch} disabled={!keyword.trim()}>
              <Search className="h-4 w-4" /> Abrir busca na Biblioteca
            </Button>
            <Button variant="outline" onClick={saveSearchAsOffer} disabled={!keyword.trim()}>
              <Plus className="h-4 w-4" /> Cadastrar oferta encontrada
            </Button>
          </div>
          {searchOpened && (
            <p className="text-sm text-muted-foreground">
              Busca aberta. Quando encontrar uma oferta que passe nos filtros, cole só o link dela no formulário
              abaixo — o sistema puxa nome, preço, página de vendas, quantidade de anúncios e desde quando está rodando.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Nova oferta — só o link; o resto é puxado automaticamente */}
      <Card id="form-nova-oferta">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Plus className="h-5 w-5 text-primary" /> Cadastrar oferta
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="nova-link">Link da Biblioteca de Anúncios (link do perfil) *</Label>
            <Input id="nova-link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://www.facebook.com/ads/library/..." />
          </div>
          <p className="text-sm text-muted-foreground">
            Só o link — nada mais é obrigatório. O sistema puxa sozinho o nome da oferta, o preço (visto na página
            de vendas), o link da página de vendas, a quantidade de anúncios ativos e desde quando a oferta está
            rodando. Enquanto a verificação roda, o card mostra “buscando dados...”. Se a Biblioteca bloquear a
            leitura, o card mostra o erro e você pode preencher os dados manualmente, sem inventar nada.
          </p>
          <Button onClick={addOffer} loading={adding} disabled={adding || !link.trim()}>
            <Plus className="h-4 w-4" /> Adicionar oferta e buscar dados
          </Button>
        </CardContent>
      </Card>

      {/* Muse coloca a oferta — só o link, tudo automático, sem você digitar nada */}
      {tab === "muse" && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BadgeCheck className="h-5 w-5 text-primary" /> Muse: adicionar oferta escalada
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="muse-link">Link da Biblioteca de Anúncios (link do perfil) *</Label>
              <Input id="muse-link" value={museLink} onChange={(e) => setMuseLink(e.target.value)} placeholder="https://www.facebook.com/ads/library/..." />
            </div>
            <p className="text-sm text-muted-foreground">
              O Muse coloca a oferta do mesmo jeito: só o link, e o sistema puxa nome, preço, página de vendas,
              quantidade de anúncios e desde quando está rodando, sem você digitar nada.
            </p>
            <Button variant="outline" onClick={() => addOfferFromLink(museLink, "muse")} loading={adding} disabled={adding || !museLink.trim()}>
              <Plus className="h-4 w-4" /> Adicionar na aba Do Muse
            </Button>
            <div className="space-y-1.5 border-t pt-3">
              <Label htmlFor="muse-importar">Ou cola o link de importação que o Muse mandou no chat</Label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input id="muse-importar" value={importText} onChange={(e) => setImportText(e.target.value)} placeholder="https://focoflownovo.vercel.app/ofertas-validadas?importar=..." />
                <Button
                  variant="outline"
                  disabled={!importText.trim()}
                  onClick={() => {
                    const payload = decodeImportCode(importText);
                    if (payload?.tipo === "pronta") {
                      const code = importText.match(/[?&]importar=([A-Za-z0-9_-]+)/)?.[1];
                      if (code) {
                        window.location.href = `/ofertas-validadas?aba=aprovadas&importar=${code}`;
                        return;
                      }
                      setTab("aprovadas");
                    } else if (payload?.tipo === "validada") {
                      setPendingImport(payload);
                      setImportText("");
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    } else {
                      toast.error("Código não reconhecido. Cola o link inteiro que o Muse mandou.");
                    }
                  }}
                >
                  <ClipboardPaste className="h-4 w-4" /> Importar
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {visible.length === 0 ? (
        <EmptyState
          icon={BadgeCheck}
          title="Nenhuma oferta aqui"
          description={tab === "todas" ? "Cadastre a primeira oferta no formulário acima." : "Nenhuma oferta nesta aba ainda."}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {visible.map((offer, idx) => {
            const days = daysRunning(offer.adsStartedOn);
            const removed = offer.adCount === 0 && offer.checkStatus === "ok" && offer.observations.length > 0;
            const isFetching = offer.checkStatus === "buscando" || fetchingIds.has(offer.id);
            const chartData = [...offer.observations].sort((a, b) => a.date.localeCompare(b.date));
            const lastIdx = chartData.length - 1;
            const trendUp = chartData.length < 2 || chartData[lastIdx].count >= chartData[lastIdx - 1].count;
            const lastDotColor = trendUp ? "#34D399" : "#f87171";
            return (
              <Card
                key={offer.id}
                className={cn("offer-card cascade card-lift", removed && "border-destructive/60 bg-destructive/5", isFetching && "pulling")}
                style={{ animationDelay: `${Math.min(idx, 10) * 55}ms` }}
              >
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle>{offer.name}</CardTitle>
                      {offer.price && <p className="mt-1 text-sm font-semibold text-primary">{offer.price}</p>}
                    </div>
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <Badge variant={offer.origin === "minhas" ? "default" : "info"}>
                        {offer.origin === "minhas" ? "Você colocou" : "Muse colocou"}
                      </Badge>
                      {isEscalada(offer) && <Badge variant="success">Escalada</Badge>}
                      {(offer.checkStatus === "buscando" || fetchingIds.has(offer.id)) && (
                        <Badge variant="warning"><RefreshCw className="h-3 w-3 animate-spin" /> buscando dados...</Badge>
                      )}
                      {offer.checkStatus === "erro" && (
                        <Badge variant="destructive">não foi possível puxar os dados</Badge>
                      )}
                      {offer.approved && (
                        <Badge variant="success" className="approved-badge animate-pop"><Check className="h-3 w-3" /> Aprovada — aguardando próximo espaço</Badge>
                      )}
                    </div>
                  </div>
                  {removed && (
                    <p className="font-semibold text-destructive">Oferta retirada da biblioteca</p>
                  )}
                </CardHeader>
                <CardContent className="space-y-4">
                  {offer.checkStatus === "erro" && (
                    <div className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
                      <p className="font-semibold text-destructive">A Biblioteca bloqueou a leitura automática.</p>
                      <p className="text-muted-foreground">{offer.lastCheckError ?? "Não foi possível puxar os dados desta oferta."}</p>
                      <p className="text-muted-foreground">Nenhum dado foi inventado — preencha manualmente abaixo ou tente buscar de novo.</p>
                      <div className="flex flex-wrap gap-2">
                        <Button variant="outline" size="sm" onClick={() => retryPull(offer)} disabled={fetchingIds.has(offer.id)}>
                          <RefreshCw className="h-3.5 w-3.5" /> Tentar buscar de novo
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => openManualEdit(offer)}>
                          <Pencil className="h-3.5 w-3.5" /> Preencher manualmente
                        </Button>
                      </div>
                      {manualId === offer.id && (
                        <div className="space-y-2 border-t pt-3">
                          <div className="grid gap-2 sm:grid-cols-2">
                            <div className="space-y-1"><Label>Nome da oferta</Label><Input value={manualName} onChange={(e) => setManualName(e.target.value)} placeholder="Nome do produto" /></div>
                            <div className="space-y-1"><Label>Preço</Label><Input value={manualPrice} onChange={(e) => setManualPrice(e.target.value)} placeholder="Ex.: R$29,90" /></div>
                            <div className="space-y-1"><Label>Página de vendas</Label><Input value={manualSalesLink} onChange={(e) => setManualSalesLink(e.target.value)} placeholder="https://..." /></div>
                            <div className="space-y-1"><Label>Anúncios ativos</Label><Input type="number" min={0} value={manualCount} onChange={(e) => setManualCount(e.target.value)} placeholder="Ex.: 260" /></div>
                            <div className="space-y-1"><Label>Rodando desde</Label><Input type="date" value={manualSince} onChange={(e) => setManualSince(e.target.value)} /></div>
                          </div>
                          <div className="flex gap-2">
                            <Button size="sm" onClick={() => saveManualEdit(offer)} loading={savingManual}>Salvar dados</Button>
                            <Button variant="ghost" size="sm" onClick={() => setManualId(null)}>Cancelar</Button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  <div className="grid grid-cols-3 gap-2 text-sm">
                    <div>
                      <p className="text-xs text-muted-foreground">Cadastrada em</p>
                      <p className="font-medium">{fmtDate(offer.createdAt)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Rodando desde</p>
                      <p className="font-medium">{fmtDate(offer.adsStartedOn)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Dias rodando</p>
                      <p className="font-medium">{days === null ? "—" : `${days} dias`}</p>
                    </div>
                  </div>

                  {/* Gráfico em linha */}
                  <div>
                    <p className="mb-1 flex items-center gap-1.5 text-sm font-medium">
                      <TrendingUp className="h-4 w-4 text-primary" /> Anúncios ativos — {offer.adCount}
                      {!removed && offer.adCount > 0 && <span className="live-dot" aria-label="Oferta ativa" />}
                    </p>
                    {chartData.length === 0 ? (
                      <p className="text-sm text-muted-foreground">Sem histórico ainda. Registre a quantidade de anúncios abaixo.</p>
                    ) : (
                      <div className="h-40 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={chartData} margin={{ top: 5, right: 12, bottom: 5, left: -18 }}>
                            <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                            <XAxis dataKey="date" tickFormatter={fmtShort} tick={{ fontSize: 11 }} />
                            <YAxis allowDecimals={false} domain={[0, "auto"]} tick={{ fontSize: 11 }} />
                            <Tooltip
                              labelFormatter={(label) => fmtDate(String(label))}
                              formatter={(value) => [`${value} anúncios`, "Anúncios ativos"]}
                            />
                            <Line
                              type="monotone"
                              dataKey="count"
                              stroke="#FF7A2F"
                              strokeWidth={2}
                              animationDuration={1400}
                              dot={(props: { cx?: number; cy?: number; index?: number }) => {
                                const { cx, cy, index } = props;
                                if (cx === undefined || cy === undefined || index === undefined) return <g />;
                                if (index !== lastIdx) return <circle cx={cx} cy={cy} r={3} fill="#FF7A2F" />;
                                return (
                                  <g>
                                    <circle cx={cx} cy={cy} r={6} fill={lastDotColor} opacity={0.35} className="chart-pulse-ring" />
                                    <circle cx={cx} cy={cy} r={3.5} fill={lastDotColor} />
                                  </g>
                                );
                              }}
                            />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                    {chartData.length > 0 && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Histórico: {chartData.map((p) => `${fmtDate(p.date)}: ${p.count}`).join(" · ")}
                      </p>
                    )}
                  </div>

                  {/* Atualizar anúncios */}
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="space-y-1.5">
                      <Label htmlFor={`count-${offer.id}`}>Nova quantidade</Label>
                      <Input
                        id={`count-${offer.id}`}
                        type="number"
                        min={0}
                        className="w-32"
                        value={updateCount[offer.id] ?? ""}
                        onChange={(e) => setUpdateCount((p) => ({ ...p, [offer.id]: e.target.value }))}
                        placeholder={String(offer.adCount)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`date-${offer.id}`}>Data</Label>
                      <Input
                        id={`date-${offer.id}`}
                        type="date"
                        className="w-40"
                        value={updateDate[offer.id] ?? todayKey()}
                        onChange={(e) => setUpdateDate((p) => ({ ...p, [offer.id]: e.target.value }))}
                      />
                    </div>
                    <Button variant="outline" onClick={() => recordCount(offer)} disabled={updateCount[offer.id] === undefined || updateCount[offer.id] === ""}>
                      Atualizar anúncios
                    </Button>
                  </div>

                  {/* Vídeo do criativo */}
                  <div className="space-y-1.5">
                    <Label htmlFor={`video-${offer.id}`}>URL do vídeo do criativo (opcional)</Label>
                    <div className="flex flex-wrap gap-2">
                      <Input
                        id={`video-${offer.id}`}
                        className="min-w-52 flex-1"
                        value={videoUrl[offer.id] ?? offer.videoUrl}
                        onChange={(e) => setVideoUrl((p) => ({ ...p, [offer.id]: e.target.value }))}
                        onBlur={async () => {
                          const v = videoUrl[offer.id];
                          if (v !== undefined && v !== offer.videoUrl) {
                            await runAction(offer, (id) => updateOfferLinksAction(id, { videoUrl: v }), "Vídeo salvo.");
                          }
                        }}
                        placeholder="https://.../video.mp4"
                      />
                      {offer.videoUrl && (
                        <Button variant="outline" asChild>
                          <a href={offer.videoUrl} download target="_blank" rel="noreferrer">
                            <Download className="h-4 w-4" /> Baixar vídeo
                          </a>
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Prévia da página de vendas dentro do card */}
                  {offer.salesLink && (
                    <div className="space-y-1.5">
                      <p className="text-sm font-medium">Prévia da página de vendas</p>
                      <a
                        href={offer.salesLink}
                        target="_blank"
                        rel="noreferrer"
                        className="group relative block overflow-hidden rounded-lg border bg-muted/40"
                        title="Abrir página de vendas"
                      >
                        <span className="flex h-44 flex-col items-center justify-center gap-1 p-4 text-center text-sm text-muted-foreground">
                          <ExternalLink className="h-5 w-5" />
                          <span className="max-w-full truncate font-medium text-foreground">
                            {offer.salesLink.replace(/^https?:\/\//, "")}
                          </span>
                          <span>Toque para abrir a página de vendas</span>
                        </span>
                        <iframe
                          src={offer.salesLink}
                          title={`Prévia da página de vendas de ${offer.name}`}
                          loading="lazy"
                          sandbox="allow-scripts allow-popups"
                          referrerPolicy="no-referrer"
                          className="pointer-events-none absolute inset-0 h-full w-full border-0 bg-white"
                        />
                      </a>
                    </div>
                  )}

                  {/* Ações */}
                  <div className="flex flex-wrap gap-2 border-t pt-4">
                    {offer.facebookProfileUrl && (
                      <Button variant="outline" asChild>
                        <a href={offer.facebookProfileUrl} target="_blank" rel="noreferrer">
                          Perfil no Facebook <ArrowUpRight className="h-4 w-4" />
                        </a>
                      </Button>
                    )}
                    {offer.link && (
                      <Button variant="outline" asChild>
                        <a href={offer.link} target="_blank" rel="noreferrer">
                          Biblioteca de Anúncios <ArrowUpRight className="h-4 w-4" />
                        </a>
                      </Button>
                    )}
                    {offer.salesLink && (
                      <Button variant="outline" asChild>
                        <a href={offer.salesLink} target="_blank" rel="noreferrer">
                          Página de vendas <ExternalLink className="h-4 w-4" />
                        </a>
                      </Button>
                    )}
                    <Button
                      variant={offer.approved ? "default" : "secondary"}
                      onClick={(e) => {
                        if (!offer.approved) {
                          const card = e.currentTarget.closest(".offer-card") as HTMLElement | null;
                          if (card) burstConfetti(card);
                        }
                        runAction(offer, toggleOfferApprovedAction, offer.approved ? "Oferta desaprovada: voltou para a aba de origem." : "Oferta aprovada: foi para Ofertas Aprovadas.");
                      }}
                    >
                      <BadgeCheck className="h-4 w-4" /> {offer.approved ? "Desaprovar" : "Aprovar oferta"}
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => runAction(offer, moveOfferOriginAction, "Oferta movida.")}
                    >
                      <ArrowLeftRight className="h-4 w-4" /> Mover para {offer.origin === "minhas" ? "Do Muse" : "Minhas"}
                    </Button>
                    <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setDeleteId(offer.id)}>
                      <Trash2 className="h-4 w-4" /> Excluir
                    </Button>
                  </div>
                  {!offer.link && !offer.salesLink && (
                    <p className="text-xs text-muted-foreground">
                      Sem link da Biblioteca nem página de vendas cadastrados ainda.
                    </p>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

        </>
      )}

      {tab === "aprovadas" && (
        <OfertasProntasView workspaceId={workspaceId} userId={userId} embedded />
      )}

      {tab === "prontos" && (
        <ProdutosProntosView workspaceId={workspaceId} userId={userId} />
      )}

      <ConfirmDialog
        open={deleteId !== null}
        onOpenChange={(open) => !open && setDeleteId(null)}
        title="Excluir oferta?"
        description="Essa oferta e todo o histórico do gráfico serão removidos do Supabase, e o Minerador não vai reinserir a mesma oferta no próximo garimpo."
        confirmLabel="Excluir"
        onConfirm={async () => {
          if (!deleteId) return;
          const res = await deleteOfferAction(deleteId);
          if (!res.ok) {
            toast.error(res.error);
            return false;
          }
          toast.success("Oferta excluída.");
          setDeleteId(null);
          refresh();
        }}
      />
    </div>
  );
}
