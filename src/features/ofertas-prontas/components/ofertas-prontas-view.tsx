"use client";

// Sub-aba "Ofertas Validadas" (dentro de Ofertas Validadas): ofertas já modeladas (página construída, copies e
// criativos) chegam aqui para a revisão do Sidiney. Ele aprova
// ("Aprovar e subir campanha" só registra a aprovação — a campanha é
// montada depois em RASCUNHO pelo Muse/Metinha e quem publica é ele),
// descarta ou exclui. Persistência: tabela public.ready_offers no
// Supabase (sincroniza celular e notebook). Se a tabela ainda não
// existir (SQL pendente), salva neste aparelho, avisa na tela e sobe
// tudo para a nuvem sozinho quando a tabela aparecer.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check, ChevronDown, ChevronUp, ClipboardPaste, Cloud, CloudOff, Copy,
  ExternalLink, Film, ImageIcon, Link2, Pencil, Plus, Rocket, Trash2, X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { CountUp } from "@/components/shared/count-up";
import { burstConfetti } from "@/components/shared/confetti";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { decodeImportCode, type MuseImportPayload } from "@/lib/offers/import-code";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  STATUS_META, isImageUrl, isVideoUrl, mapReadyOfferRow, newReadyId,
  normalizeReadyOffer, type ReadyCreative, type ReadyOffer, type ReadyOfferStatus,
} from "../types";

const LOCAL_KEY = "focoflow:ofertas-prontas:v1";
const SELECT =
  "id, name, sales_page_url, page_copy, creative_copies, creatives, original_offer_url, notes, status, approved_at, created_at";

interface Props {
  workspaceId: string;
  userId: string;
  /** Dentro da sub-aba de Ofertas Validadas: sem cabeçalho de página próprio. */
  embedded?: boolean;
}

interface FormState {
  name: string;
  salesPageUrl: string;
  pageCopy: string;
  creativeCopies: string;
  creativesText: string;
  originalOfferUrl: string;
  notes: string;
}

const EMPTY_FORM: FormState = {
  name: "", salesPageUrl: "", pageCopy: "", creativeCopies: "",
  creativesText: "", originalOfferUrl: "", notes: "",
};

function parseCreativesText(text: string): ReadyCreative[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [a, b] = line.split("|").map((s) => s.trim());
      return b ? { label: a, url: b } : { label: "", url: a };
    })
    .filter((c) => /^https?:\/\//i.test(c.url))
    .slice(0, 30);
}

function creativesToText(creatives: ReadyCreative[]): string {
  return creatives.map((c) => (c.label ? `${c.label} | ${c.url}` : c.url)).join("\n");
}

function toRow(offer: ReadyOffer, workspaceId: string, userId: string) {
  return {
    id: offer.id,
    workspace_id: workspaceId,
    created_by: userId,
    name: offer.name,
    sales_page_url: offer.salesPageUrl,
    page_copy: offer.pageCopy,
    creative_copies: offer.creativeCopies,
    creatives: offer.creatives,
    original_offer_url: offer.originalOfferUrl,
    notes: offer.notes,
    status: offer.status,
    approved_at: offer.approvedAt,
    created_at: offer.createdAt,
  };
}

type Filter = "todas" | ReadyOfferStatus;

export function OfertasProntasView({ workspaceId, userId, embedded = false }: Props) {
  const [offers, setOffers] = useState<ReadyOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [cloud, setCloud] = useState<boolean | null>(null);
  const [filter, setFilter] = useState<Filter>("todas");
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [approveId, setApproveId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<Extract<MuseImportPayload, { tipo: "pronta" }> | null>(null);
  const [importText, setImportText] = useState("");
  const cardRefs = useRef(new Map<string, HTMLDivElement>());

  const persistLocal = useCallback((list: ReadyOffer[]) => {
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(list));
    } catch {
      /* armazenamento indisponível: segue sem travar */
    }
  }, []);

  const loadLocal = useCallback((): ReadyOffer[] => {
    try {
      const raw = localStorage.getItem(LOCAL_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown[];
      return Array.isArray(parsed)
        ? parsed.map(normalizeReadyOffer).filter((o): o is ReadyOffer => !!o)
        : [];
    } catch {
      return [];
    }
  }, []);

  // ---------- carga inicial: Supabase primeiro, aparelho só de reserva ----------
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("ready_offers")
        .select(SELECT)
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false });

      if (cancelled) return;

      if (error) {
        setCloud(false);
        setOffers(loadLocal());
        setLoading(false);
        return;
      }

      setCloud(true);
      let list = ((data ?? []) as Record<string, unknown>[]).map(mapReadyOfferRow);

      // Sobe para a nuvem o que foi salvo neste aparelho enquanto a
      // tabela não existia — nada fica preso no aparelho.
      const localOnly = loadLocal().filter((o) => !list.some((c) => c.id === o.id));
      if (localOnly.length) {
        const { error: upError } = await supabase
          .from("ready_offers")
          .upsert(localOnly.map((o) => toRow(o, workspaceId, userId)), { onConflict: "id" });
        if (!upError) {
          list = [...localOnly, ...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          persistLocal([]);
          toast.success("Ofertas salvas neste aparelho foram enviadas para a nuvem.");
        }
      }

      if (cancelled) return;
      setOffers(list);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [workspaceId, userId, loadLocal, persistLocal]);

  // ---------- importação de um toque (link do Muse) ----------
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("importar");
    if (!code) return;
    const payload = decodeImportCode(code);
    window.history.replaceState(null, "", window.location.pathname);
    if (payload?.tipo === "pronta") setPendingImport(payload);
    else toast.error("O link de importação não é válido.");
  }, []);

  const counts = useMemo(
    () => ({
      total: offers.length,
      aguardando: offers.filter((o) => o.status === "aguardando").length,
      aprovada: offers.filter((o) => o.status === "aprovada").length,
      descartada: offers.filter((o) => o.status === "descartada").length,
    }),
    [offers],
  );

  const visible = useMemo(
    () => (filter === "todas" ? offers : offers.filter((o) => o.status === filter)),
    [offers, filter],
  );

  /** Grava a lista nova: Supabase quando a tabela existe; aparelho só de reserva. */
  async function applyList(next: ReadyOffer[], changed?: ReadyOffer, removedId?: string): Promise<boolean> {
    if (cloud) {
      const supabase = createClient();
      if (removedId) {
        const { error } = await supabase.from("ready_offers").delete().eq("id", removedId);
        if (error) {
          toast.error("Não consegui excluir na nuvem. Tenta de novo.");
          return false;
        }
      } else if (changed) {
        const { error } = await supabase
          .from("ready_offers")
          .upsert(toRow(changed, workspaceId, userId), { onConflict: "id" });
        if (error) {
          toast.error("Não consegui salvar na nuvem. Tenta de novo.");
          return false;
        }
      }
    } else {
      persistLocal(next);
    }
    setOffers(next);
    return true;
  }

  async function saveForm() {
    const name = form.name.trim();
    if (!name) {
      toast.error("Informe o nome da oferta.");
      return;
    }
    for (const [label, value] of [
      ["Link da página de vendas", form.salesPageUrl],
      ["Link da oferta original", form.originalOfferUrl],
    ] as const) {
      if (value.trim() && !/^https?:\/\//i.test(value.trim())) {
        toast.error(`${label} precisa começar com http:// ou https://.`);
        return;
      }
    }
    setSaving(true);
    try {
      const base: ReadyOffer = editingId
        ? (offers.find((o) => o.id === editingId) ?? {
            id: editingId, status: "aguardando", approvedAt: null,
            createdAt: new Date().toISOString(),
          } as ReadyOffer)
        : {
            id: newReadyId(), status: "aguardando", approvedAt: null,
            createdAt: new Date().toISOString(),
          } as ReadyOffer;
      const offer: ReadyOffer = {
        ...base,
        name,
        salesPageUrl: form.salesPageUrl.trim(),
        pageCopy: form.pageCopy.trim(),
        creativeCopies: form.creativeCopies.trim(),
        creatives: parseCreativesText(form.creativesText),
        originalOfferUrl: form.originalOfferUrl.trim(),
        notes: form.notes.trim(),
      };
      const next = editingId
        ? offers.map((o) => (o.id === editingId ? offer : o))
        : [offer, ...offers];
      if (await applyList(next, offer)) {
        toast.success(editingId ? "Oferta validada atualizada." : "Oferta validada adicionada para sua revisão.");
        setForm(EMPTY_FORM);
        setEditingId(null);
        setFormOpen(false);
      }
    } finally {
      setSaving(false);
    }
  }

  function openEdit(offer: ReadyOffer) {
    setEditingId(offer.id);
    setForm({
      name: offer.name,
      salesPageUrl: offer.salesPageUrl,
      pageCopy: offer.pageCopy,
      creativeCopies: offer.creativeCopies,
      creativesText: creativesToText(offer.creatives),
      originalOfferUrl: offer.originalOfferUrl,
      notes: offer.notes,
    });
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function setStatus(offer: ReadyOffer, status: ReadyOfferStatus) {
    const changed: ReadyOffer = {
      ...offer,
      status,
      approvedAt: status === "aprovada" ? new Date().toISOString() : offer.approvedAt,
    };
    const ok = await applyList(offers.map((o) => (o.id === offer.id ? changed : o)), changed);
    if (!ok) return false;
    if (status === "aprovada") {
      const el = cardRefs.current.get(offer.id);
      if (el) burstConfetti(el);
      toast.success(
        "Aprovada! A campanha será montada em rascunho pelo Muse/Metinha — quem publica é você.",
        { duration: 7000 },
      );
    } else if (status === "descartada") {
      toast.success("Oferta descartada.");
    } else {
      toast.success("Oferta voltou para aguardando aprovação.");
    }
    return true;
  }

  async function remove(offer: ReadyOffer) {
    const ok = await applyList(offers.filter((o) => o.id !== offer.id), undefined, offer.id);
    if (ok) toast.success("Oferta validada excluída.");
    return ok;
  }

  async function importPending() {
    if (!pendingImport) return;
    const offer: ReadyOffer = {
      id: newReadyId(),
      name: pendingImport.nome,
      salesPageUrl: pendingImport.pagina ?? "",
      pageCopy: pendingImport.copyPagina ?? "",
      creativeCopies: pendingImport.copiesCriativos ?? "",
      creatives: pendingImport.criativos ?? [],
      originalOfferUrl: pendingImport.original ?? "",
      notes: pendingImport.notas ?? "",
      status: "aguardando",
      approvedAt: null,
      createdAt: new Date().toISOString(),
    };
    if (await applyList([offer, ...offers], offer)) {
      toast.success("Oferta do Muse adicionada para sua revisão.");
      setPendingImport(null);
      setImportText("");
      setFilter("todas");
    }
  }

  function readImportText() {
    const payload = decodeImportCode(importText);
    if (payload?.tipo === "pronta") setPendingImport(payload);
    else toast.error("Código não reconhecido. Cola o link inteiro que o Muse mandou.");
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copiada.`);
    } catch {
      toast.error("Não consegui copiar neste aparelho.");
    }
  }

  function toggleExpanded(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const approveOffer = offers.find((o) => o.id === approveId) ?? null;
  const deleteOffer = offers.find((o) => o.id === deleteId) ?? null;

  const statCards = [
    { label: "Ofertas validadas", value: counts.total },
    { label: "Aguardando aprovação", value: counts.aguardando },
    { label: "Aprovadas p/ campanha", value: counts.aprovada },
    { label: "Descartadas", value: counts.descartada },
  ];

  return (
    <div className="space-y-5">
      {embedded ? (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight">Ofertas Validadas</h2>
            <p className="text-sm text-muted-foreground">
              Ofertas já modeladas — página construída, copies e criativos prontos — aguardando a sua
              revisão. Aprovou aqui, a campanha é montada em rascunho e quem publica é você.
            </p>
          </div>
          <Button
            onClick={() => {
              setEditingId(null);
              setForm(EMPTY_FORM);
              setFormOpen((v) => !v);
            }}
          >
            <Plus className="h-4 w-4" /> Adicionar oferta validada
          </Button>
        </div>
      ) : (
        <PageHeader
          title="Ofertas Validadas"
          description="Ofertas já modeladas — página construída, copies e criativos prontos — aguardando a sua revisão. Aprovou aqui, a campanha é montada em rascunho e quem publica é você."
          actions={
            <Button
              onClick={() => {
                setEditingId(null);
                setForm(EMPTY_FORM);
                setFormOpen((v) => !v);
              }}
            >
              <Plus className="h-4 w-4" /> Adicionar oferta validada
            </Button>
          }
        />
      )}

      {cloud === false && (
        <Card className="border-warning/60 bg-warning/5">
          <CardContent className="flex items-start gap-3 p-4 text-sm">
            <CloudOff className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
            <p>
              <strong>Falta rodar o SQL no Supabase</strong> para esta aba salvar na nuvem e
              sincronizar celular e notebook. Por enquanto salva só neste aparelho — e sobe
              sozinho para a nuvem assim que o SQL for rodado. O passo a passo está no arquivo{" "}
              <code>supabase/SQL-PARA-RODAR-AGORA.sql</code> do projeto (um arquivo só, roda uma vez).
            </p>
          </CardContent>
        </Card>
      )}
      {cloud === true && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Cloud className="h-3.5 w-3.5 text-success" /> Salvo no Supabase — sincroniza celular e notebook.
        </p>
      )}

      {pendingImport && (
        <Card className="cascade border-primary/60 bg-primary/5">
          <CardContent className="space-y-3 p-4">
            <p className="flex items-center gap-2 font-semibold">
              <Rocket className="h-5 w-5 text-primary" /> Oferta validada do Muse aguardando
            </p>
            <p className="text-sm text-muted-foreground">
              <strong className="text-foreground">{pendingImport.nome}</strong>
              {pendingImport.pagina ? <> · página: {pendingImport.pagina}</> : null}
              {pendingImport.criativos?.length ? <> · {pendingImport.criativos.length} criativo(s)</> : null}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={importPending}>
                <Check className="h-4 w-4" /> Adicionar para revisão
              </Button>
              <Button variant="outline" onClick={() => setPendingImport(null)}>
                <X className="h-4 w-4" /> Ignorar
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {statCards.map((s, i) => (
          <Card key={s.label} className="cascade card-lift stat-lift" style={{ animationDelay: `${i * 55}ms` }}>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">{s.label}</p>
              <p className="mt-1 text-2xl font-bold tracking-tight">
                <CountUp value={s.value} />
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      {formOpen && (
        <Card className="cascade">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Rocket className="h-5 w-5 text-primary" />
              {editingId ? "Editar oferta validada" : "Nova oferta validada"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="pronta-nome">Nome da oferta *</Label>
                <Input id="pronta-nome" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ex.: Rebanadas de Pastel PRO" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pronta-pagina">Link da página de vendas construída</Label>
                <Input id="pronta-pagina" value={form.salesPageUrl} onChange={(e) => setForm({ ...form, salesPageUrl: e.target.value })} placeholder="https://..." />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pronta-original">Link da oferta original (referência)</Label>
                <Input id="pronta-original" value={form.originalOfferUrl} onChange={(e) => setForm({ ...form, originalOfferUrl: e.target.value })} placeholder="https://www.facebook.com/ads/library/..." />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pronta-notas">Observações</Label>
                <Input id="pronta-notas" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Preço, estrutura, o que conferir..." />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pronta-copy-pagina">Copy da página de vendas</Label>
              <Textarea id="pronta-copy-pagina" rows={5} value={form.pageCopy} onChange={(e) => setForm({ ...form, pageCopy: e.target.value })} placeholder="Headline, subheadline, bullets, garantia, FAQ..." />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pronta-copies-criativos">Copies dos criativos (texto principal e títulos)</Label>
              <Textarea id="pronta-copies-criativos" rows={5} value={form.creativeCopies} onChange={(e) => setForm({ ...form, creativeCopies: e.target.value })} placeholder={"Criativo 1: ...\nCriativo 2: ..."} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pronta-criativos">Links dos criativos (um por linha, formato: Rótulo | https://...)</Label>
              <Textarea id="pronta-criativos" rows={3} value={form.creativesText} onChange={(e) => setForm({ ...form, creativesText: e.target.value })} placeholder={"UGC 1 | https://...\nImagem 1 | https://.../criativo.png"} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={saveForm} loading={saving} disabled={saving || !form.name.trim()}>
                <Check className="h-4 w-4" /> {editingId ? "Salvar alterações" : "Adicionar para revisão"}
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setFormOpen(false);
                  setEditingId(null);
                  setForm(EMPTY_FORM);
                }}
              >
                Cancelar
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ClipboardPaste className="h-5 w-5 text-primary" /> Importar do Muse
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Quando uma oferta modelada ficar pronta, o Muse manda um link de importação no chat.
            É só abrir o link logado aqui e tocar em “Adicionar para revisão” — ou colar o link abaixo.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder="Cole o link de importação do Muse"
              aria-label="Link de importação do Muse"
            />
            <Button variant="outline" onClick={readImportText} disabled={!importText.trim()}>
              <ClipboardPaste className="h-4 w-4" /> Importar
            </Button>
          </div>
        </CardContent>
      </Card>

      <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)}>
        <TabsList>
          <TabsTrigger value="todas">Todas ({counts.total})</TabsTrigger>
          <TabsTrigger value="aguardando">Aguardando ({counts.aguardando})</TabsTrigger>
          <TabsTrigger value="aprovada">Aprovadas ({counts.aprovada})</TabsTrigger>
          <TabsTrigger value="descartada">Descartadas ({counts.descartada})</TabsTrigger>
        </TabsList>
      </Tabs>

      {loading ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Carregando ofertas validadas...</p>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={Rocket}
          title={offers.length === 0 ? "Nenhuma oferta validada ainda" : "Nada neste filtro"}
          description={
            offers.length === 0
              ? "Quando uma oferta modelada ficar pronta (página, copies e criativos), ela aparece aqui para você revisar e aprovar."
              : "Troca o filtro acima para ver as outras ofertas."
          }
          action={
            offers.length === 0 ? (
              <Button onClick={() => setFormOpen(true)}>
                <Plus className="h-4 w-4" /> Adicionar a primeira
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {visible.map((offer, idx) => {
            const isOpen = expanded.has(offer.id);
            const hasCopies = !!(offer.pageCopy || offer.creativeCopies);
            return (
              <Card
                key={offer.id}
                ref={(el) => {
                  if (el) cardRefs.current.set(offer.id, el);
                  else cardRefs.current.delete(offer.id);
                }}
                className={cn(
                  "offer-card cascade card-lift",
                  offer.status === "aprovada" && "border-success/60",
                  offer.status === "descartada" && "border-destructive/50 opacity-80",
                )}
                style={{ animationDelay: `${Math.min(idx, 10) * 55}ms` }}
              >
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <CardTitle className="break-words">{offer.name}</CardTitle>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Criada em {new Date(offer.createdAt).toLocaleDateString("pt-BR")}
                        {offer.approvedAt
                          ? ` · aprovada em ${new Date(offer.approvedAt).toLocaleDateString("pt-BR")}`
                          : ""}
                      </p>
                    </div>
                    <Badge
                      variant={STATUS_META[offer.status].badge}
                      className={cn(offer.status === "aprovada" && "approved-badge animate-pop")}
                    >
                      {STATUS_META[offer.status].label}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap gap-2">
                    {offer.salesPageUrl && (
                      <Button asChild size="sm">
                        <a href={offer.salesPageUrl} target="_blank" rel="noopener noreferrer">
                          <ExternalLink className="h-4 w-4" /> Abrir página de vendas
                        </a>
                      </Button>
                    )}
                    {offer.originalOfferUrl && (
                      <Button asChild size="sm" variant="outline">
                        <a href={offer.originalOfferUrl} target="_blank" rel="noopener noreferrer">
                          <Link2 className="h-4 w-4" /> Oferta original
                        </a>
                      </Button>
                    )}
                  </div>

                  {offer.notes && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{offer.notes}</p>}

                  {offer.creatives.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Criativos ({offer.creatives.length})
                      </p>
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                        {offer.creatives.map((c, i) => (
                          <a
                            key={`${c.url}-${i}`}
                            href={c.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group block overflow-hidden rounded-lg border bg-secondary/40"
                            title={c.label || `Criativo ${i + 1}`}
                          >
                            {isImageUrl(c.url) ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={c.url} alt={c.label || `Criativo ${i + 1}`} className="aspect-[9/16] w-full object-cover" loading="lazy" />
                            ) : (
                              <span className="flex aspect-[9/16] w-full flex-col items-center justify-center gap-1 p-2 text-center text-[11px] text-muted-foreground">
                                {isVideoUrl(c.url) ? <Film className="h-6 w-6 text-primary" /> : <ImageIcon className="h-6 w-6 text-primary" />}
                                {c.label || `Criativo ${i + 1}`}
                              </span>
                            )}
                            {c.label && isImageUrl(c.url) && (
                              <span className="block truncate px-1.5 py-1 text-[11px]">{c.label}</span>
                            )}
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  {hasCopies && (
                    <div className="space-y-2">
                      <Button size="sm" variant="outline" onClick={() => toggleExpanded(offer.id)}>
                        {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                        {isOpen ? "Esconder copies" : "Ver copies (página e criativos)"}
                      </Button>
                      {isOpen && (
                        <div className="space-y-3">
                          {offer.pageCopy && (
                            <div className="rounded-lg border bg-secondary/30 p-3">
                              <div className="mb-1 flex items-center justify-between gap-2">
                                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Copy da página</p>
                                <Button size="sm" variant="ghost" onClick={() => copyText(offer.pageCopy, "Copy da página")}>
                                  <Copy className="h-3.5 w-3.5" /> Copiar
                                </Button>
                              </div>
                              <p className="max-h-64 overflow-y-auto whitespace-pre-wrap text-sm">{offer.pageCopy}</p>
                            </div>
                          )}
                          {offer.creativeCopies && (
                            <div className="rounded-lg border bg-secondary/30 p-3">
                              <div className="mb-1 flex items-center justify-between gap-2">
                                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Copies dos criativos</p>
                                <Button size="sm" variant="ghost" onClick={() => copyText(offer.creativeCopies, "Copies dos criativos")}>
                                  <Copy className="h-3.5 w-3.5" /> Copiar
                                </Button>
                              </div>
                              <p className="max-h-64 overflow-y-auto whitespace-pre-wrap text-sm">{offer.creativeCopies}</p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 border-t pt-3">
                    {offer.status !== "aprovada" && (
                      <Button size="sm" onClick={() => setApproveId(offer.id)}>
                        <Rocket className="h-4 w-4" /> Aprovar e subir campanha
                      </Button>
                    )}
                    {offer.status === "aguardando" && (
                      <Button size="sm" variant="outline" onClick={() => setStatus(offer, "descartada")}>
                        <X className="h-4 w-4" /> Descartar
                      </Button>
                    )}
                    {offer.status !== "aguardando" && (
                      <Button size="sm" variant="outline" onClick={() => setStatus(offer, "aguardando")}>
                        Voltar p/ aguardando
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => openEdit(offer)}>
                      <Pencil className="h-4 w-4" /> Editar
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setDeleteId(offer.id)}>
                      <Trash2 className="h-4 w-4 text-destructive" /> Excluir
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={!!approveOffer}
        onOpenChange={(open) => !open && setApproveId(null)}
        title="Aprovar e subir campanha?"
        description={
          approveOffer
            ? `"${approveOffer.name}" fica marcada como aprovada para campanha. A campanha é montada depois em RASCUNHO pelo Muse/Metinha — nada vai ao ar sem você publicar.`
            : ""
        }
        confirmLabel="Aprovar"
        destructive={false}
        onConfirm={async () => {
          if (approveOffer) return setStatus(approveOffer, "aprovada");
        }}
      />
      <ConfirmDialog
        open={!!deleteOffer}
        onOpenChange={(open) => !open && setDeleteId(null)}
        title="Excluir oferta validada?"
        description={deleteOffer ? `"${deleteOffer.name}" será excluída de vez. Essa ação não tem volta.` : ""}
        confirmLabel="Excluir"
        onConfirm={async () => {
          if (deleteOffer) return remove(deleteOffer);
        }}
      />
    </div>
  );
}
