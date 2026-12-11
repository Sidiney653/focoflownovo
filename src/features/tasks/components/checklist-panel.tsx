"use client";

import { useState } from "react";
import { ListChecks, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import type { ChecklistItem } from "@/types/domain";
import { addChecklistItemAction, deleteChecklistItemAction, updateChecklistItemAction } from "../actions";

interface ChecklistPanelProps {
  taskId: string;
  items: ChecklistItem[];
  onChange: (items: ChecklistItem[]) => void;
}

export function ChecklistPanel({ taskId, items, onChange }: ChecklistPanelProps) {
  const [draft, setDraft] = useState("");
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");

  const done = items.filter((i) => i.is_done).length;
  const pct = items.length ? Math.round((done / items.length) * 100) : 0;

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim()) return;
    setAdding(true);
    const res = await addChecklistItemAction(taskId, draft);
    setAdding(false);
    if (!res.ok) return toast.error(res.error);
    onChange([...items, res.data]);
    setDraft("");
  }

  async function toggle(item: ChecklistItem, checked: boolean) {
    const previous = items;
    onChange(items.map((i) => (i.id === item.id ? { ...i, is_done: checked } : i)));
    const res = await updateChecklistItemAction(item.id, { is_done: checked });
    if (!res.ok) {
      onChange(previous);
      toast.error(res.error);
    }
  }

  async function saveTitle(item: ChecklistItem) {
    setEditingId(null);
    const title = editText.trim();
    if (!title || title === item.title) return;
    const previous = items;
    onChange(items.map((i) => (i.id === item.id ? { ...i, title } : i)));
    const res = await updateChecklistItemAction(item.id, { title });
    if (!res.ok) {
      onChange(previous);
      toast.error(res.error);
    }
  }

  async function remove(item: ChecklistItem) {
    const previous = items;
    onChange(items.filter((i) => i.id !== item.id));
    const res = await deleteChecklistItemAction(item.id);
    if (!res.ok) {
      onChange(previous);
      toast.error(res.error);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {items.length > 0 && (
        <div className="rounded-lg border bg-surface p-3">
          <div className="mb-2 flex items-center justify-between text-sm">
            <span className="font-medium">{done} de {items.length} concluídas</span>
            <span className="font-semibold tabular-nums text-primary">{pct}%</span>
          </div>
          <Progress value={pct} aria-label="Progresso do checklist" />
        </div>
      )}

      {items.length === 0 ? (
        <div className="flex flex-col items-center py-6 text-center text-sm text-muted-foreground">
          <ListChecks className="mb-2 h-8 w-8 opacity-50" />
          Divida a tarefa em etapas menores para acompanhar o progresso.
        </div>
      ) : (
        <ul className="flex flex-col gap-1">
          {items.map((item) => (
            <li key={item.id} className="group flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-secondary/50">
              <Checkbox checked={item.is_done} onCheckedChange={(c) => toggle(item, c === true)} aria-label={`Marcar "${item.title}"`} />
              {editingId === item.id ? (
                <Input
                  autoFocus
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  onBlur={() => saveTitle(item)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") saveTitle(item);
                    if (e.key === "Escape") setEditingId(null);
                  }}
                  className="h-8"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => { setEditingId(item.id); setEditText(item.title); }}
                  className={cn("flex-1 text-left text-sm", item.is_done && "text-muted-foreground line-through")}
                  title="Clique para editar"
                >
                  {item.title}
                </button>
              )}
              <Button variant="ghost" size="icon" className="h-7 w-7 opacity-100 sm:opacity-0 sm:group-hover:opacity-100" onClick={() => remove(item)} aria-label="Excluir item">
                <Trash2 className="!h-3.5 !w-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={add} className="flex gap-2">
        <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Novo item do checklist" maxLength={200} />
        <Button type="submit" variant="secondary" loading={adding} disabled={!draft.trim()}>
          <Plus /> Adicionar
        </Button>
      </form>
    </div>
  );
}
