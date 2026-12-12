"use client";

// Memória: tudo gravado no Supabase (tabela memory_items), sincronizando
// celular e notebook. Se a tabela ainda não existir (SQL pendente),
// salva neste aparelho, avisa na tela e sobe sozinho para a nuvem
// quando a tabela aparecer — nada fica preso no aparelho.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Brain, Cloud, CloudOff, Mic, MicOff, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/shared/empty-state";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { createClient } from "@/lib/supabase/client";

interface MemoryItem {
  id: string;
  text: string;
  createdAt: string;
}

const STORAGE_KEY = "focoflow-memoria-itens";

interface Props {
  workspaceId: string;
  userId: string;
}

export function MemoriaView({ workspaceId, userId }: Props) {
  const [items, setItems] = useState<MemoryItem[]>([]);
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [cloud, setCloud] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const loadLocal = useCallback((): MemoryItem[] => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as MemoryItem[];
      return Array.isArray(parsed)
        ? parsed.filter((i) => i && typeof i.id === "string" && typeof i.text === "string")
        : [];
    } catch {
      return [];
    }
  }, []);

  const persistLocal = useCallback((next: MemoryItem[]) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* segue sem travar */
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("memory_items")
        .select("id, text, created_at")
        .eq("workspace_id", workspaceId)
        .order("created_at", { ascending: false });
      if (cancelled) return;
      if (error) {
        setCloud(false);
        setItems(loadLocal());
        setLoading(false);
        return;
      }
      setCloud(true);
      let list: MemoryItem[] = ((data ?? []) as { id: string; text: string; created_at: string }[]).map(
        (r) => ({ id: r.id, text: r.text, createdAt: r.created_at }),
      );
      const localOnly = loadLocal().filter((i) => !list.some((c) => c.id === i.id));
      if (localOnly.length) {
        const { error: upError } = await supabase.from("memory_items").upsert(
          localOnly.map((i) => ({
            id: i.id,
            workspace_id: workspaceId,
            created_by: userId,
            text: i.text,
            created_at: i.createdAt,
          })),
          { onConflict: "id" },
        );
        if (!upError) {
          list = [...localOnly, ...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          persistLocal([]);
          toast.success("Itens da memória deste aparelho foram enviados para a nuvem.");
        }
      }
      if (cancelled) return;
      setItems(list);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [workspaceId, userId, loadLocal, persistLocal]);

  async function add() {
    const text = draft.trim();
    if (!text || saving) return;
    if (editingId) {
      setSaving(true);
      try {
        if (cloud) {
          const { error } = await createClient()
            .from("memory_items")
            .update({ text })
            .eq("id", editingId);
          if (error) {
            toast.error("Não consegui salvar na nuvem. Tenta de novo.");
            return;
          }
        } else {
          persistLocal(items.map((i) => (i.id === editingId ? { ...i, text } : i)));
        }
        setItems(items.map((i) => (i.id === editingId ? { ...i, text } : i)));
        setEditingId(null);
        setDraft("");
        toast.success("Memória atualizada.");
      } finally {
        setSaving(false);
      }
      return;
    }
    const item: MemoryItem = { id: crypto.randomUUID(), text, createdAt: new Date().toISOString() };
    setSaving(true);
    try {
      if (cloud) {
        const { error } = await createClient().from("memory_items").insert({
          id: item.id,
          workspace_id: workspaceId,
          created_by: userId,
          text: item.text,
          created_at: item.createdAt,
        });
        if (error) {
          toast.error("Não consegui salvar na nuvem. Tenta de novo.");
          return;
        }
      } else {
        persistLocal([item, ...items]);
      }
      setItems([item, ...items]);
      setDraft("");
      toast.success("Guardado na memória.");
    } finally {
      setSaving(false);
    }
  }

  function toggleVoice() {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const w = window as unknown as Record<string, unknown>;
    const Ctor = (w.SpeechRecognition ?? w.webkitSpeechRecognition) as
      | (new () => {
          lang: string;
          interimResults: boolean;
          onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
          onend: (() => void) | null;
          onerror: (() => void) | null;
          start: () => void;
          stop: () => void;
        })
      | undefined;
    if (!Ctor) {
      toast.error("Este navegador não tem ditado por voz. Usa o Chrome no Android ou digita o texto.");
      return;
    }
    const rec = new Ctor();
    rec.lang = "pt-BR";
    rec.interimResults = false;
    rec.onresult = (e) => {
      const said = e.results[0]?.[0]?.transcript?.trim();
      if (said) setDraft((d) => (d.trim() ? `${d.trim()} ${said}` : said));
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => {
      setListening(false);
      toast.error("Não consegui ouvir. Confere a permissão do microfone e tenta de novo.");
    };
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  }

  async function remove(id: string) {
    if (cloud) {
      const { error } = await createClient().from("memory_items").delete().eq("id", id);
      if (error) {
        toast.error("Não consegui excluir na nuvem. Tenta de novo.");
        return;
      }
    } else {
      persistLocal(items.filter((i) => i.id !== id));
    }
    setItems(items.filter((i) => i.id !== id));
  }

  const filtered = useMemo(
    () => items.filter((i) => i.text.toLowerCase().includes(query.toLowerCase())),
    [items, query],
  );

  return (
    <div className="space-y-4">
      {cloud === false && (
        <Card className="border-warning/60 bg-warning/5 p-4 text-sm">
          <p className="flex items-start gap-2">
            <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <span>
              <strong>Falta rodar o SQL no Supabase</strong> para a Memória salvar na nuvem. Por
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

      <Card className="p-4">
        <Textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Anota aqui o que você não quer esquecer: ideia, número, compromisso, insight..."
          rows={3}
        />
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant={listening ? "destructive" : "outline"}
            onClick={toggleVoice}
            aria-label={listening ? "Parar ditado por voz" : "Ditar por voz"}
          >
            {listening ? <MicOff className="mr-2 h-4 w-4" /> : <Mic className="mr-2 h-4 w-4" />}
            {listening ? "Ouvindo... toca para parar" : "Ditar por voz"}
          </Button>
          {editingId && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setEditingId(null);
                setDraft("");
              }}
            >
              <X className="mr-2 h-4 w-4" /> Cancelar edição
            </Button>
          )}
          <Button type="button" onClick={add} loading={saving} disabled={!draft.trim() || saving}>
            <Plus className="mr-2 h-4 w-4" /> {editingId ? "Salvar alterações" : "Guardar na memória"}
          </Button>
        </div>
      </Card>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar na memória"
          className="pl-9"
          aria-label="Buscar na memória"
        />
      </div>

      {loading ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Carregando sua memória...</p>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Brain}
          title={items.length === 0 ? "Nada guardado ainda" : "Nada encontrado"}
          description={
            items.length === 0
              ? "Escreve acima e toca em Guardar na memória. Fica salvo na nuvem, no celular e no notebook."
              : "Tenta outra palavra na busca."
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {filtered.map((item, idx) => (
            <Card
              key={item.id}
              className="cascade card-lift flex items-start justify-between gap-3 p-4"
              style={{ animationDelay: `${Math.min(idx, 10) * 55}ms` }}
            >
              <div className="min-w-0">
                <p className="whitespace-pre-wrap break-words text-sm">{item.text}</p>
                <p className="mt-2 text-xs text-muted-foreground">
                  {new Date(item.createdAt).toLocaleString("pt-BR")}
                </p>
              </div>
              <div className="flex shrink-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Editar item da memória"
                  onClick={() => {
                    setEditingId(item.id);
                    setDraft(item.text);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Apagar item da memória"
                  onClick={() => setDeleteId(item.id)}
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={deleteId !== null}
        onOpenChange={(o) => !o && setDeleteId(null)}
        title="Apagar da memória?"
        description="O item será apagado e não pode ser recuperado."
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
