"use client";

import { useEffect, useMemo, useState } from "react";
import { Brain, Plus, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/shared/empty-state";

interface MemoryItem {
  id: string;
  text: string;
  createdAt: string;
}

const STORAGE_KEY = "focoflow-memoria-itens";

export function MemoriaView() {
  const [items, setItems] = useState<MemoryItem[]>([]);
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setItems(JSON.parse(raw) as MemoryItem[]);
    } catch {
      /* começa vazio */
    }
  }, []);

  function persist(next: MemoryItem[]) {
    setItems(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }

  function add() {
    const text = draft.trim();
    if (!text) return;
    persist([{ id: crypto.randomUUID(), text, createdAt: new Date().toISOString() }, ...items]);
    setDraft("");
  }

  function remove(id: string) {
    persist(items.filter((i) => i.id !== id));
  }

  const filtered = useMemo(
    () => items.filter((i) => i.text.toLowerCase().includes(query.toLowerCase())),
    [items, query],
  );

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <Textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Anota aqui o que você não quer esquecer: ideia, número, compromisso, insight..."
          rows={3}
        />
        <div className="mt-3 flex justify-end">
          <Button type="button" onClick={add} disabled={!draft.trim()}>
            <Plus className="mr-2 h-4 w-4" /> Guardar na memória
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

      {filtered.length === 0 ? (
        <EmptyState
          icon={Brain}
          title={items.length === 0 ? "Nada guardado ainda" : "Nada encontrado"}
          description={
            items.length === 0
              ? "Escreve acima e toca em Guardar na memória. Fica salvo neste aparelho."
              : "Tenta outra palavra na busca."
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {filtered.map((item) => (
            <Card key={item.id} className="flex items-start justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="whitespace-pre-wrap break-words text-sm">{item.text}</p>
                <p className="mt-2 text-xs text-muted-foreground">
                  {new Date(item.createdAt).toLocaleString("pt-BR")}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Apagar item da memória"
                onClick={() => remove(item.id)}
              >
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
