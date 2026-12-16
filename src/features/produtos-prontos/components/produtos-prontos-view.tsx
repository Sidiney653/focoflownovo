"use client";

// Aba "Produtos Prontos" (dentro de Ofertas Mineradas): o Sidiney cadastra
// o link da página do produto que já está pronto e escreve, com as palavras
// dele, em qual processo o projeto está / o que falta. Persistência: tabela
// public.finished_products no Supabase (sincroniza celular e notebook).
// Se a tabela ainda não existir (migration 0036 pendente), salva neste
// aparelho, avisa na tela e sobe tudo para a nuvem sozinho quando a
// tabela aparecer — mesmo padrão da aba de ofertas modeladas.

import { useCallback, useEffect, useState } from "react";
import {
  BookOpen, Check, Cloud, CloudOff, ExternalLink, Link2, PackageCheck, Pencil, Plus, Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { createClient } from "@/lib/supabase/client";

const LOCAL_KEY = "focoflow:produtos-prontos:v1";
// Links de referência salvos neste aparelho enquanto a migration 0037
// não roda; sobem sozinhos para a nuvem quando as colunas existirem.
const LOCAL_REF_KEY = "focoflow:produtos-prontos:referencias:v1";
const SELECT =
  "id, name, page_url, process_notes, reference_sales_url, reference_library_url, created_at, updated_at";
const SELECT_LEGACY = "id, name, page_url, process_notes, created_at, updated_at";

interface FinishedProduct {
  id: string;
  name: string;
  pageUrl: string;
  processNotes: string;
  referenceSalesUrl: string;
  referenceLibraryUrl: string;
  createdAt: string;
  updatedAt: string;
}

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `pp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function mapRow(row: Record<string, unknown>): FinishedProduct {
  return {
    id: String(row.id),
    name: String(row.name ?? ""),
    pageUrl: String(row.page_url ?? ""),
    processNotes: String(row.process_notes ?? ""),
    referenceSalesUrl: String(row.reference_sales_url ?? ""),
    referenceLibraryUrl: String(row.reference_library_url ?? ""),
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? row.created_at ?? new Date().toISOString()),
  };
}

function normalizeLocal(raw: unknown): FinishedProduct | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (!o.id || !o.name) return null;
  return {
    id: String(o.id),
    name: String(o.name),
    pageUrl: String(o.pageUrl ?? ""),
    processNotes: String(o.processNotes ?? ""),
    referenceSalesUrl: String(o.referenceSalesUrl ?? ""),
    referenceLibraryUrl: String(o.referenceLibraryUrl ?? ""),
    createdAt: String(o.createdAt ?? new Date().toISOString()),
    updatedAt: String(o.updatedAt ?? o.createdAt ?? new Date().toISOString()),
  };
}

interface MinedOfferRef {
  id: string;
  name: string;
  salesLink: string;
  libraryLink: string;
}

function cleanOptionalUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value) return "";
  const withProtocol = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  return /^https?:\/\/.+\..+/.test(withProtocol) ? withProtocol : null;
}

export function ProdutosProntosView({
  workspaceId,
  userId,
}: {
  workspaceId: string;
  userId: string;
}) {
  const [products, setProducts] = useState<FinishedProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [cloud, setCloud] = useState<boolean | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [pageUrl, setPageUrl] = useState("");
  const [processNotes, setProcessNotes] = useState("");
  const [referenceSalesUrl, setReferenceSalesUrl] = useState("");
  const [referenceLibraryUrl, setReferenceLibraryUrl] = useState("");
  const [columnsReady, setColumnsReady] = useState(true);
  const [minedOffers, setMinedOffers] = useState<MinedOfferRef[]>([]);
  const [selectedOfferId, setSelectedOfferId] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  // Edição rápida do processo direto no card.
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [savingNotesId, setSavingNotesId] = useState<string | null>(null);

  const persistLocal = useCallback((list: FinishedProduct[]) => {
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(list));
    } catch {
      /* armazenamento indisponível: segue sem travar */
    }
  }, []);

  const loadLocal = useCallback((): FinishedProduct[] => {
    try {
      const raw = localStorage.getItem(LOCAL_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown[];
      return Array.isArray(parsed)
        ? parsed.map(normalizeLocal).filter((p): p is FinishedProduct => !!p)
        : [];
    } catch {
      return [];
    }
  }, []);

  const loadLocalRefs = useCallback((): Record<string, { sales: string; library: string }> => {
    try {
      const raw = localStorage.getItem(LOCAL_REF_KEY);
      const parsed = raw ? (JSON.parse(raw) as unknown) : null;
      return parsed && typeof parsed === "object"
        ? (parsed as Record<string, { sales: string; library: string }>)
        : {};
    } catch {
      return {};
    }
  }, []);

  const persistLocalRefs = useCallback(
    (refs: Record<string, { sales: string; library: string }>) => {
      try {
        if (Object.keys(refs).length) localStorage.setItem(LOCAL_REF_KEY, JSON.stringify(refs));
        else localStorage.removeItem(LOCAL_REF_KEY);
      } catch {
        /* armazenamento indisponível: segue sem travar */
      }
    },
    [],
  );

  const toRow = useCallback(
    (p: FinishedProduct) => ({
      id: p.id,
      workspace_id: workspaceId,
      created_by: userId,
      name: p.name,
      page_url: p.pageUrl,
      process_notes: p.processNotes,
      reference_sales_url: p.referenceSalesUrl,
      reference_library_url: p.referenceLibraryUrl,
      created_at: p.createdAt,
      updated_at: p.updatedAt,
    }),
    [workspaceId, userId],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      // Ofertas mineradas para o seletor "veio de qual oferta?" — só
      // dados reais já salvos (página de vendas + Biblioteca).
      void supabase
        .from("offers")
        .select("id, name, link, sales_link")
        .eq("workspace_id", workspaceId)
        .order("name", { ascending: true })
        .then(({ data: offersData }) => {
          if (cancelled || !offersData) return;
          setMinedOffers(
            (offersData as Record<string, unknown>[]).map((o) => ({
              id: String(o.id),
              name: String(o.name ?? ""),
              salesLink: String(o.sales_link ?? ""),
              libraryLink: String(o.link ?? ""),
            })),
          );
        });

      let { data, error } = await supabase
        .from("finished_products")
        .select(SELECT)
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false });
      let hasRefColumns = true;
      if (error) {
        // Migration 0037 ainda não rodada: lê sem as colunas novas.
        const legacy = await supabase
          .from("finished_products")
          .select(SELECT_LEGACY)
          .eq("workspace_id", workspaceId)
          .order("created_at", { ascending: false });
        data = legacy.data as typeof data;
        error = legacy.error as typeof error;
        hasRefColumns = false;
      }

      if (cancelled) return;
      if (error) {
        setCloud(false);
        setProducts(loadLocal());
        setLoading(false);
        return;
      }
      setCloud(true);
      setColumnsReady(hasRefColumns);
      let list = ((data ?? []) as Record<string, unknown>[]).map(mapRow);
      const localRefs = loadLocalRefs();
      if (hasRefColumns && Object.keys(localRefs).length) {
        // Colunas criadas: sobe os links de referência guardados aqui.
        const pending = list
          .filter((p) => localRefs[p.id] && !p.referenceSalesUrl && !p.referenceLibraryUrl)
          .map((p) => ({
            ...p,
            referenceSalesUrl: localRefs[p.id].sales ?? "",
            referenceLibraryUrl: localRefs[p.id].library ?? "",
          }));
        if (pending.length) {
          const { error: refError } = await supabase
            .from("finished_products")
            .upsert(pending.map(toRow), { onConflict: "id" });
          if (!refError) {
            list = list.map((p) => pending.find((x) => x.id === p.id) ?? p);
            persistLocalRefs({});
            toast.success("Links de referência enviados para a nuvem.");
          }
        } else {
          persistLocalRefs({});
        }
      } else if (!hasRefColumns) {
        list = list.map((p) =>
          localRefs[p.id]
            ? {
                ...p,
                referenceSalesUrl: localRefs[p.id].sales ?? "",
                referenceLibraryUrl: localRefs[p.id].library ?? "",
              }
            : p,
        );
      }

      // Sobe para a nuvem o que foi salvo neste aparelho enquanto a
      // tabela não existia — nada fica preso no aparelho.
      const localOnly = loadLocal().filter((p) => !list.some((c) => c.id === p.id));
      if (localOnly.length) {
        const { error: upError } = await supabase
          .from("finished_products")
          .upsert(localOnly.map(toRow), { onConflict: "id" });
        if (!upError) {
          list = [...localOnly, ...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          persistLocal([]);
          toast.success("Produtos salvos neste aparelho foram enviados para a nuvem.");
        }
      }
      if (cancelled) return;
      setProducts(list);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [workspaceId, loadLocal, loadLocalRefs, persistLocal, persistLocalRefs, toRow]);

  async function applyList(
    next: FinishedProduct[],
    changed?: FinishedProduct,
    removedId?: string,
  ): Promise<boolean> {
    if (cloud) {
      const supabase = createClient();
      if (removedId) {
        const { error } = await supabase.from("finished_products").delete().eq("id", removedId);
        if (error) {
          toast.error("Não consegui excluir na nuvem. Tenta de novo.");
          return false;
        }
      } else if (changed) {
        const row = toRow(changed) as Record<string, unknown>;
        if (!columnsReady) {
          delete row.reference_sales_url;
          delete row.reference_library_url;
          const refs = loadLocalRefs();
          if (changed.referenceSalesUrl || changed.referenceLibraryUrl) {
            refs[changed.id] = {
              sales: changed.referenceSalesUrl,
              library: changed.referenceLibraryUrl,
            };
          } else {
            delete refs[changed.id];
          }
          persistLocalRefs(refs);
        }
        const { error } = await supabase
          .from("finished_products")
          .upsert(row, { onConflict: "id" });
        if (error) {
          toast.error("Não consegui salvar na nuvem. Tenta de novo.");
          return false;
        }
      }
    } else {
      persistLocal(next);
    }
    setProducts(next);
    return true;
  }

  function resetForm() {
    setName("");
    setPageUrl("");
    setProcessNotes("");
    setReferenceSalesUrl("");
    setReferenceLibraryUrl("");
    setSelectedOfferId("");
    setEditingId(null);
    setFormOpen(false);
  }

  async function saveForm() {
    const cleanName = name.trim();
    let cleanUrl = pageUrl.trim();
    if (!cleanName) {
      toast.error("Informe o nome do produto.");
      return;
    }
    if (!cleanUrl) {
      toast.error("Informe o link da página do produto.");
      return;
    }
    if (!/^https?:\/\//i.test(cleanUrl)) cleanUrl = `https://${cleanUrl}`;
    if (!/^https?:\/\/.+\..+/.test(cleanUrl)) {
      toast.error("O link da página precisa ser um endereço válido.");
      return;
    }
    const cleanRefSales = cleanOptionalUrl(referenceSalesUrl);
    if (cleanRefSales === null) {
      toast.error("O link de referência da página original precisa ser um endereço válido.");
      return;
    }
    const cleanRefLibrary = cleanOptionalUrl(referenceLibraryUrl);
    if (cleanRefLibrary === null) {
      toast.error("O link de referência da Biblioteca de Anúncios precisa ser um endereço válido.");
      return;
    }
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const base = editingId ? products.find((p) => p.id === editingId) : undefined;
      const product: FinishedProduct = {
        id: editingId ?? newId(),
        name: cleanName,
        pageUrl: cleanUrl,
        processNotes: processNotes.trim(),
        referenceSalesUrl: cleanRefSales,
        referenceLibraryUrl: cleanRefLibrary,
        createdAt: base?.createdAt ?? now,
        updatedAt: now,
      };
      const next = editingId
        ? products.map((p) => (p.id === editingId ? product : p))
        : [product, ...products];
      if (await applyList(next, product)) {
        toast.success(editingId ? "Produto atualizado." : "Produto pronto cadastrado.");
        resetForm();
      }
    } finally {
      setSaving(false);
    }
  }

  function openEdit(product: FinishedProduct) {
    setEditingId(product.id);
    setName(product.name);
    setPageUrl(product.pageUrl);
    setProcessNotes(product.processNotes);
    setReferenceSalesUrl(product.referenceSalesUrl);
    setReferenceLibraryUrl(product.referenceLibraryUrl);
    setSelectedOfferId("");
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function saveNotes(product: FinishedProduct) {
    const notes = (draftNotes[product.id] ?? product.processNotes).trim();
    setSavingNotesId(product.id);
    try {
      const changed: FinishedProduct = {
        ...product,
        processNotes: notes,
        updatedAt: new Date().toISOString(),
      };
      const ok = await applyList(
        products.map((p) => (p.id === product.id ? changed : p)),
        changed,
      );
      if (ok) {
        toast.success("Processo atualizado.");
        setDraftNotes((prev) => {
          const next = { ...prev };
          delete next[product.id];
          return next;
        });
      }
    } finally {
      setSavingNotesId(null);
    }
  }

  const deleteProduct = products.find((p) => p.id === deleteId) ?? null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight">Produtos Prontos</h2>
          <p className="text-sm text-muted-foreground">
            Cadastre o link da página do seu produto que já está pronto e escreva em qual
            processo o projeto está e o que falta. Você mesmo edita quando quiser.
          </p>
        </div>
        <Button
          onClick={() => {
            if (formOpen && !editingId) {
              resetForm();
            } else {
              setEditingId(null);
              setName("");
              setPageUrl("");
              setProcessNotes("");
              setReferenceSalesUrl("");
              setReferenceLibraryUrl("");
              setSelectedOfferId("");
              setFormOpen(true);
            }
          }}
        >
          <Plus className="h-4 w-4" /> Cadastrar produto pronto
        </Button>
      </div>

      {cloud === false && (
        <Card className="border-warning/60 bg-warning/5">
          <CardContent className="flex items-start gap-3 p-4 text-sm">
            <CloudOff className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
            <p>
              <strong>Falta rodar o SQL no Supabase</strong> (migration{" "}
              <code>20261008000036_produtos_prontos.sql</code>) para esta aba salvar na nuvem e
              sincronizar celular e notebook. Por enquanto salva só neste aparelho — e sobe
              sozinho para a nuvem assim que o SQL for rodado.
            </p>
          </CardContent>
        </Card>
      )}
      {cloud === true && !columnsReady && (
        <Card className="border-warning/60 bg-warning/5">
          <CardContent className="flex items-start gap-3 p-4 text-sm">
            <CloudOff className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
            <p>
              <strong>Falta rodar o SQL no Supabase</strong> (migration{" "}
              <code>20261008000037_produtos_prontos_referencia.sql</code>) para os links de
              referência sincronizarem. Por enquanto eles ficam neste aparelho — e sobem
              sozinhos para a nuvem assim que o SQL for rodado.
            </p>
          </CardContent>
        </Card>
      )}
      {cloud === true && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Cloud className="h-3.5 w-3.5 text-success" /> Salvo no Supabase — sincroniza celular e notebook.
        </p>
      )}

      {formOpen && (
        <Card className="cascade">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <PackageCheck className="h-5 w-5 text-primary" />
              {editingId ? "Editar produto pronto" : "Novo produto pronto"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="pronto-nome">Nome do produto *</Label>
                <Input
                  id="pronto-nome"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex.: Cocina con Lu"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pronto-link">Link da página do produto *</Label>
                <Input
                  id="pronto-link"
                  value={pageUrl}
                  onChange={(e) => setPageUrl(e.target.value)}
                  placeholder="https://..."
                />
              </div>
            </div>
            {minedOffers.length > 0 && (
              <div className="space-y-1.5">
                <Label htmlFor="pronto-oferta">Veio de qual oferta minerada? (preenche os links de referência sozinho)</Label>
                <select
                  id="pronto-oferta"
                  className="h-10 w-full rounded-md border bg-background px-2 text-sm"
                  value={selectedOfferId}
                  onChange={(e) => {
                    setSelectedOfferId(e.target.value);
                    const offer = minedOffers.find((o) => o.id === e.target.value);
                    if (offer) {
                      if (offer.salesLink) setReferenceSalesUrl(offer.salesLink);
                      if (offer.libraryLink) setReferenceLibraryUrl(offer.libraryLink);
                      toast.success(`Links de referência de "${offer.name}" preenchidos.`);
                    }
                  }}
                >
                  <option value="">Nenhuma / vou colar os links na mão</option>
                  {minedOffers.map((offer) => (
                    <option key={offer.id} value={offer.id}>
                      {offer.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="pronto-ref-pagina">Link de referência — página original que você modelou</Label>
                <Input
                  id="pronto-ref-pagina"
                  value={referenceSalesUrl}
                  onChange={(e) => setReferenceSalesUrl(e.target.value)}
                  placeholder="https://..."
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pronto-ref-biblioteca">Link de referência — Biblioteca de Anúncios</Label>
                <Input
                  id="pronto-ref-biblioteca"
                  value={referenceLibraryUrl}
                  onChange={(e) => setReferenceLibraryUrl(e.target.value)}
                  placeholder="https://www.facebook.com/ads/library/..."
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pronto-processo">Em qual processo está / o que falta</Label>
              <Textarea
                id="pronto-processo"
                rows={4}
                value={processNotes}
                onChange={(e) => setProcessNotes(e.target.value)}
                placeholder="Ex.: Página pronta e no ar. Falta subir campanha e conferir o checkout."
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={saveForm} loading={saving} disabled={saving || !name.trim() || !pageUrl.trim()}>
                <Check className="h-4 w-4" /> {editingId ? "Salvar alterações" : "Cadastrar produto"}
              </Button>
              <Button variant="outline" onClick={resetForm}>
                Cancelar
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {loading ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Carregando produtos prontos...</p>
      ) : products.length === 0 ? (
        <EmptyState
          icon={PackageCheck}
          title="Nenhum produto pronto ainda"
          description="Cadastre o link da página do seu produto pronto e anote em qual processo ele está e o que falta."
          action={
            <Button onClick={() => setFormOpen(true)}>
              <Plus className="h-4 w-4" /> Cadastrar o primeiro
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {products.map((product, idx) => {
            const draft = draftNotes[product.id];
            const notesDirty = draft !== undefined && draft.trim() !== product.processNotes;
            return (
              <Card
                key={product.id}
                className="offer-card cascade card-lift"
                style={{ animationDelay: `${Math.min(idx, 10) * 55}ms` }}
              >
                <CardHeader>
                  <CardTitle className="break-words">{product.name}</CardTitle>
                  <p className="text-xs text-muted-foreground">
                    Cadastrado em {new Date(product.createdAt).toLocaleDateString("pt-BR")}
                  </p>
                </CardHeader>
                <CardContent className="space-y-3">
                  <Button asChild size="sm">
                    <a href={product.pageUrl} target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="h-4 w-4" /> Abrir página do produto
                    </a>
                  </Button>
                  <p className="break-all text-xs text-muted-foreground">{product.pageUrl}</p>
                  {(product.referenceSalesUrl || product.referenceLibraryUrl) && (
                    <div className="space-y-1.5 rounded-md border border-dashed p-2.5">
                      <p className="text-xs font-semibold text-muted-foreground">Referência do que você modelou</p>
                      <div className="flex flex-wrap gap-2">
                        {product.referenceSalesUrl && (
                          <Button asChild size="sm" variant="outline">
                            <a href={product.referenceSalesUrl} target="_blank" rel="noopener noreferrer">
                              <Link2 className="h-4 w-4" /> Página original
                            </a>
                          </Button>
                        )}
                        {product.referenceLibraryUrl && (
                          <Button asChild size="sm" variant="outline">
                            <a href={product.referenceLibraryUrl} target="_blank" rel="noopener noreferrer">
                              <BookOpen className="h-4 w-4" /> Biblioteca de Anúncios
                            </a>
                          </Button>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label htmlFor={`processo-${product.id}`}>
                      Em qual processo está / o que falta
                    </Label>
                    <Textarea
                      id={`processo-${product.id}`}
                      rows={4}
                      value={draft ?? product.processNotes}
                      onChange={(e) =>
                        setDraftNotes((prev) => ({ ...prev, [product.id]: e.target.value }))
                      }
                      placeholder="Escreva aqui em qual processo o projeto está e o que falta..."
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => saveNotes(product)}
                      loading={savingNotesId === product.id}
                      disabled={!notesDirty || savingNotesId === product.id}
                    >
                      <Check className="h-4 w-4" /> Salvar processo
                    </Button>
                  </div>

                  <div className="flex flex-wrap gap-2 border-t pt-3">
                    <Button size="sm" variant="ghost" onClick={() => openEdit(product)}>
                      <Pencil className="h-4 w-4" /> Editar
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setDeleteId(product.id)}>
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
        open={!!deleteProduct}
        onOpenChange={(open) => !open && setDeleteId(null)}
        title="Excluir produto pronto?"
        description={
          deleteProduct ? `"${deleteProduct.name}" será excluído de vez. Essa ação não tem volta.` : ""
        }
        confirmLabel="Excluir"
        onConfirm={async () => {
          if (!deleteProduct) return false;
          const ok = await applyList(
            products.filter((p) => p.id !== deleteProduct.id),
            undefined,
            deleteProduct.id,
          );
          if (ok) toast.success("Produto pronto excluído.");
          return ok;
        }}
      />
    </div>
  );
}
