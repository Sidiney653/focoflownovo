"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Clapperboard, Pencil, Plus, Tag, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import type { ContentItem, ContentPlatform, ContentStatus, ContentType } from "@/services/content.service";
import {
  createContentItemAction, createContentTypeAction, deleteContentItemAction,
  deleteContentTypeAction, updateContentItemAction, updateContentItemStatusAction,
  updateContentTypeAction,
} from "../actions";

const PLATFORMS: Record<ContentPlatform, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  youtube: "YouTube",
  linkedin: "LinkedIn",
  other: "Outro",
};

const STATUS: Record<ContentStatus, string> = {
  idea: "Ideia",
  production: "Em produção",
  review: "Em revisão",
  approved: "Aprovado",
  published: "Publicado",
};

function fmtDateTime(iso: string | null): string {
  if (!iso) return "Sem data";
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

interface Props {
  types: ContentType[];
  items: ContentItem[];
}

export function ConteudoView({ types, items }: Props) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [statusFilter, setStatusFilter] = useState<"all" | ContentStatus>("all");
  const [deleteItemId, setDeleteItemId] = useState<string | null>(null);
  const [deleteTypeId, setDeleteTypeId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Novo tipo de conteúdo
  const [newType, setNewType] = useState("");
  const [editingTypeId, setEditingTypeId] = useState<string | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);

  // Novo conteúdo (programação)
  const [title, setTitle] = useState("");
  const [platform, setPlatform] = useState<ContentPlatform>("instagram");
  const [contentTypeId, setContentTypeId] = useState("");
  const [format, setFormat] = useState("");
  const [status, setStatus] = useState<ContentStatus>("idea");
  const [publishAt, setPublishAt] = useState("");
  const [description, setDescription] = useState("");

  const filtered = useMemo(
    () => (statusFilter === "all" ? items : items.filter((i) => i.status === statusFilter)),
    [items, statusFilter],
  );

  function refresh() {
    startTransition(() => router.refresh());
  }

  async function saveType() {
    if (!newType.trim()) { toast.error("Informe o nome do tipo."); return; }
    setSaving(true);
    const res = editingTypeId
      ? await updateContentTypeAction({ name: newType.trim(), contentTypeId: editingTypeId })
      : await createContentTypeAction({ name: newType.trim() });
    setSaving(false);
    if (!res.ok) { toast.error(res.error); return; }
    toast.success(editingTypeId ? "Tipo atualizado." : "Tipo de conteúdo criado.");
    setEditingTypeId(null);
    setNewType("");
    refresh();
  }

  async function saveItem() {
    if (!title.trim()) { toast.error("Informe o título do conteúdo."); return; }
    setSaving(true);
    const payload = {
      title: title.trim(),
      platform,
      contentTypeId: contentTypeId || null,
      format: format.trim() || undefined,
      status,
      publishAt: publishAt || null,
      description: description.trim() || undefined,
    };
    const res = editingItemId
      ? await updateContentItemAction({ ...payload, contentItemId: editingItemId })
      : await createContentItemAction(payload);
    setSaving(false);
    if (!res.ok) { toast.error(res.error); return; }
    toast.success(editingItemId ? "Conteúdo atualizado." : "Conteúdo adicionado à programação.");
    setEditingItemId(null);
    setTitle(""); setFormat(""); setDescription(""); setPublishAt(""); setContentTypeId("");
    refresh();
  }

  function startEditItem(item: ContentItem) {
    setEditingItemId(item.id);
    setTitle(item.title);
    setPlatform(item.platform);
    setContentTypeId(item.contentTypeId ?? "");
    setFormat(item.format ?? "");
    setStatus(item.status);
    setPublishAt(item.publishAt ? item.publishAt.slice(0, 16) : "");
    setDescription(item.description ?? "");
    document.getElementById("form-conteudo")?.scrollIntoView({ behavior: "smooth" });
  }

  async function changeStatus(item: ContentItem, next: ContentStatus) {
    const res = await updateContentItemStatusAction({ contentItemId: item.id, status: next });
    if (!res.ok) { toast.error(res.error); return; }
    toast.success("Status atualizado.");
    refresh();
  }

  async function removeItem() {
    if (!deleteItemId) return false;
    const res = await deleteContentItemAction(deleteItemId);
    if (!res.ok) { toast.error(res.error); return false; }
    toast.success("Conteúdo excluído.");
    refresh();
    return true;
  }

  async function removeType() {
    if (!deleteTypeId) return false;
    const res = await deleteContentTypeAction(deleteTypeId);
    if (!res.ok) { toast.error(res.error); return false; }
    toast.success("Tipo excluído.");
    refresh();
    return true;
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Criação de Conteúdo"
        description="Cadastre os tipos de conteúdo que você produz e programe seus conteúdos com data, canal e status."
      />

      <Card className="p-5">
        <div className="space-y-3">
          <h2 className="flex items-center gap-2 font-semibold"><Tag className="h-4 w-4" /> Tipos de conteúdo</h2>
          <div className="flex flex-wrap gap-2">
            {types.length === 0 && <p className="text-sm text-muted-foreground">Nenhum tipo cadastrado. Ex.: vídeo, post, reel, story, e-mail.</p>}
            {types.map((t) => (
              <Badge key={t.id} variant="secondary" className="gap-1 py-1 pl-3 pr-1 text-sm">
                {t.name}
                <button type="button" onClick={() => { setEditingTypeId(t.id); setNewType(t.name); }} aria-label={`Editar tipo ${t.name}`} className="rounded p-0.5 hover:bg-primary/20">
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => setDeleteTypeId(t.id)} aria-label={`Excluir tipo ${t.name}`} className="rounded p-0.5 hover:bg-destructive/20">
                  <X className="h-3.5 w-3.5" />
                </button>
              </Badge>
            ))}
          </div>
          <div className="flex max-w-md gap-2">
            <Input value={newType} onChange={(e) => setNewType(e.target.value)} placeholder="Novo tipo: vídeo, post, reel..." maxLength={60} aria-label="Novo tipo de conteúdo" />
            <Button onClick={saveType} loading={saving}><Plus /> {editingTypeId ? "Salvar tipo" : "Adicionar tipo"}</Button>
            {editingTypeId && (
              <Button variant="outline" onClick={() => { setEditingTypeId(null); setNewType(""); }}>Cancelar</Button>
            )}
          </div>
        </div>
      </Card>

      <Card className="p-5" id="form-conteudo">
        <div className="space-y-3">
          <h2 className="flex items-center gap-2 font-semibold"><CalendarClock className="h-4 w-4" /> {editingItemId ? "Editar conteúdo" : "Programar conteúdo"}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="content-title">Título</Label>
              <Input id="content-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Vídeo — 5 erros ao vender rebanadas" maxLength={200} />
            </div>
            <div className="space-y-1.5">
              <Label>Canal / plataforma</Label>
              <Select value={platform} onValueChange={(v) => setPlatform(v as ContentPlatform)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(PLATFORMS) as ContentPlatform[]).map((p) => (
                    <SelectItem key={p} value={p}>{PLATFORMS[p]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Tipo</Label>
              <Select value={contentTypeId || "none"} onValueChange={(v) => setContentTypeId(v === "none" ? "" : v)}>
                <SelectTrigger><SelectValue placeholder="Sem tipo" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sem tipo</SelectItem>
                  {types.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="content-format">Formato (opcional)</Label>
              <Input id="content-format" value={format} onChange={(e) => setFormat(e.target.value)} placeholder="Ex.: vertical 9:16" maxLength={60} />
            </div>
            <div className="space-y-1.5">
              <Label>Status</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as ContentStatus)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(STATUS) as ContentStatus[]).map((s) => (
                    <SelectItem key={s} value={s}>{STATUS[s]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="content-publish">Data e hora de publicação</Label>
              <Input id="content-publish" type="datetime-local" value={publishAt} onChange={(e) => setPublishAt(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="content-desc">Anotações</Label>
            <Textarea id="content-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Roteiro, ideias, links..." rows={3} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={saveItem} loading={saving}><Plus /> {editingItemId ? "Salvar alterações" : "Adicionar à programação"}</Button>
            {editingItemId && (
              <Button variant="outline" onClick={() => { setEditingItemId(null); setTitle(""); setFormat(""); setDescription(""); setPublishAt(""); setContentTypeId(""); }}>
                <X /> Cancelar edição
              </Button>
            )}
          </div>
        </div>
      </Card>

      <div className="flex items-center gap-2">
        <Label>Filtrar por status</Label>
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as "all" | ContentStatus)}>
          <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            {(Object.keys(STATUS) as ContentStatus[]).map((s) => (
              <SelectItem key={s} value={s}>{STATUS[s]}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Clapperboard}
          title={items.length === 0 ? "Nenhum conteúdo programado" : "Nada com esse status"}
          description={items.length === 0 ? "Programe seu primeiro conteúdo no formulário acima." : "Tente outro filtro."}
        />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {filtered.map((item) => (
            <Card key={item.id}>
              <CardContent className="flex flex-col gap-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold leading-snug">{item.title}</h3>
                  <div className="flex shrink-0">
                    <Button variant="ghost" size="icon" onClick={() => startEditItem(item)} aria-label="Editar conteúdo">
                      <Pencil />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => setDeleteItemId(item.id)} aria-label="Excluir conteúdo">
                      <Trash2 className="text-destructive" />
                    </Button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant="secondary">{PLATFORMS[item.platform]}</Badge>
                  {(item.contentTypeName || item.format) && <Badge variant="outline">{item.contentTypeName ?? item.format}</Badge>}
                  <Badge>{STATUS[item.status]}</Badge>
                </div>
                <p className="text-sm text-muted-foreground">Publicação: {fmtDateTime(item.publishAt)}</p>
                {item.description && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{item.description}</p>}
                <div className="flex items-center gap-2 pt-1">
                  <Pencil className="h-4 w-4 text-muted-foreground" />
                  <Select value={item.status} onValueChange={(v) => changeStatus(item, v as ContentStatus)}>
                    <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {(Object.keys(STATUS) as ContentStatus[]).map((s) => (
                        <SelectItem key={s} value={s}>{STATUS[s]}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={deleteItemId !== null}
        onOpenChange={(o) => !o && setDeleteItemId(null)}
        title="Excluir conteúdo?"
        description="O conteúdo será apagado da programação e não pode ser recuperado."
        onConfirm={removeItem}
      />
      <ConfirmDialog
        open={deleteTypeId !== null}
        onOpenChange={(o) => !o && setDeleteTypeId(null)}
        title="Excluir tipo?"
        description="Os conteúdos que usam esse tipo ficam sem tipo, mas não são apagados."
        onConfirm={removeType}
      />
    </div>
  );
}
