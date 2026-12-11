"use client";

import { useState } from "react";
import { MessageSquare, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { UserAvatar } from "@/components/shared/user-avatar";
import { can } from "@/lib/permissions";
import type { TaskComment } from "@/types/domain";
import { formatDateTime } from "@/utils/date";
import { addCommentAction, deleteCommentAction } from "../actions";
import { useTasksContext } from "./tasks-context";

interface CommentsPanelProps {
  taskId: string;
  comments: TaskComment[];
  onRefresh: () => Promise<void>;
}

export function CommentsPanel({ taskId, comments, onRefresh }: CommentsPanelProps) {
  const { currentUserId, role } = useTasksContext();
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);

  async function send() {
    if (!body.trim()) return;
    setSending(true);
    const res = await addCommentAction(taskId, body);
    if (!res.ok) {
      setSending(false);
      return toast.error(res.error);
    }
    setBody("");
    await onRefresh();
    setSending(false);
  }

  async function remove(id: string) {
    const res = await deleteCommentAction(id);
    if (!res.ok) return toast.error(res.error);
    await onRefresh();
  }

  return (
    <div className="flex flex-col gap-4">
      {comments.length === 0 ? (
        <div className="flex flex-col items-center py-6 text-center text-sm text-muted-foreground">
          <MessageSquare className="mb-2 h-8 w-8 opacity-50" />
          Nenhum comentário ainda. Use este espaço para alinhar detalhes com a equipe.
        </div>
      ) : (
        <ul className="flex flex-col gap-4">
          {comments.map((c) => {
            const name = c.author?.full_name || c.author?.email || "Usuário removido";
            const canDelete = c.author?.id === currentUserId || can(role, "tasks.deleteAny");
            return (
              <li key={c.id} className="group flex gap-3">
                <UserAvatar name={name} src={c.author?.avatar_url} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="text-sm font-semibold">{name}</span>
                    <time className="text-xs text-muted-foreground" dateTime={c.created_at}>{formatDateTime(c.created_at)}</time>
                    {canDelete && (
                      <button onClick={() => remove(c.id)} className="ml-auto text-muted-foreground opacity-100 hover:text-destructive sm:opacity-0 sm:group-hover:opacity-100" aria-label="Excluir comentário">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="mt-1 whitespace-pre-wrap break-words rounded-lg rounded-tl-none bg-surface px-3 py-2 text-sm">{c.body}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex flex-col gap-2 rounded-lg border bg-surface p-2">
        <Textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) send();
          }}
          placeholder="Escreva um comentário... (Ctrl + Enter para enviar)"
          rows={2}
          maxLength={5000}
          className="min-h-[60px] border-0 bg-transparent focus-visible:ring-0"
        />
        <Button size="sm" className="self-end" onClick={send} loading={sending} disabled={!body.trim()}>
          <Send /> Comentar
        </Button>
      </div>
    </div>
  );
}
