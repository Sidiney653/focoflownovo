"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { NotebookPen, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import type { Note } from "@/services/notes.service";
import { createNoteAction, deleteNoteAction, updateNoteAction } from "../actions";

function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function NotasView({ notes: initial }: { notes: Note[] }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [notes, setNotes] = useState(initial);
  useEffect(() => setNotes(initial), [initial]);
  const formRef = useRef<HTMLDivElement>(null);
  function scrollToForm() { formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Note | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function openNew() {
    setEditing(null);
    setTitle("");
    setContent("");
    scrollToForm();
  }

  function openEdit(note: Note) {
    setEditing(note);
    setTitle(note.title);
    setContent(note.content);
    scrollToForm();
  }

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return notes;
    return notes.filter((n) => `${n.title} ${n.content}`.toLowerCase().includes(needle));
  }, [notes, q]);

  async function save() {
    if (!title.trim()) { toast.error("Informe um título para a nota."); return; }
    setSaving(true);
    const res = editing
      ? await updateNoteAction({ noteId: editing.id, title: title.trim(), content })
      : await createNoteAction({ title: title.trim(), content });
    setSaving(false);
    if (!res.ok) { toast.error(res.error); return; }
    toast.success(editing ? "Nota atualizada." : "Nota criada.");
    setEditing(null);
    setTitle("");
    setContent("");
    startTransition(() => router.refresh());
  }

  async function remove() {
    if (!deleteId) return false;
    const res = await deleteNoteAction(deleteId);
    if (!res.ok) { toast.error(res.error); return false; }
    setNotes((list) => list.filter((n) => n.id !== deleteId));
    toast.success("Nota excluída.");
    startTransition(() => router.refresh());
    return true;
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Notas"
        description="Seu bloco de anotações: crie quantas notas quiser, edite e apague quando não precisar mais."
        actions={<Button onClick={openNew}><Plus /> Nova nota</Button>}
      />

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar nas notas" className="pl-9" aria-label="Buscar nas notas" />
      </div>

      <Card className="p-5" ref={formRef}>
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{editing ? "Editar nota" : "Nova nota"}</h2>
            {(editing || title || content) && (
              <Button variant="ghost" size="sm" onClick={openNew}><X /> Limpar</Button>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="note-title">Título</Label>
            <Input id="note-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Ideias para a próxima oferta" maxLength={120} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="note-content">Anotação</Label>
            <Textarea id="note-content" value={content} onChange={(e) => setContent(e.target.value)} placeholder="Escreva aqui..." rows={5} />
          </div>
          <Button onClick={save} loading={saving}>{editing ? "Salvar alterações" : "Salvar nota"}</Button>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          icon={NotebookPen}
          title={notes.length === 0 ? "Nenhuma nota ainda" : "Nada encontrado"}
          description={notes.length === 0 ? "Crie sua primeira nota no formulário acima." : "Tente outra busca."}
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((note) => (
            <Card key={note.id} className="flex flex-col">
              <CardContent className="flex flex-1 flex-col gap-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold leading-snug">{note.title}</h3>
                  <div className="flex shrink-0 gap-1">
                    <Button variant="ghost" size="icon" onClick={() => openEdit(note)} aria-label="Editar nota"><Pencil /></Button>
                    <Button variant="ghost" size="icon" onClick={() => setDeleteId(note.id)} aria-label="Excluir nota"><Trash2 className="text-destructive" /></Button>
                  </div>
                </div>
                {note.content && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{note.content}</p>}
                <p className="mt-auto pt-2 text-xs text-muted-foreground">Atualizada em {fmtDateTime(note.updatedAt)}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={deleteId !== null}
        onOpenChange={(o) => !o && setDeleteId(null)}
        title="Excluir nota?"
        description="A nota será apagada e não pode ser recuperada."
        onConfirm={remove}
      />
    </div>
  );
}
