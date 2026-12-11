"use client";

import { useRef, useState } from "react";
import { Download, File, FileImage, FileSpreadsheet, FileText, Paperclip, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { createClient } from "@/lib/supabase/client";
import type { TaskAttachment } from "@/types/domain";
import { formatDateTime } from "@/utils/date";
import { toUserMessage } from "@/utils/errors";
import { formatBytes } from "@/utils/format";
import { deleteAttachmentAction, registerAttachmentAction } from "../actions";
import { ATTACHMENTS_BUCKET, MAX_ATTACHMENT_BYTES } from "../constants";

function iconFor(mime: string | null) {
  if (!mime) return File;
  if (mime.startsWith("image/")) return FileImage;
  if (mime.includes("sheet") || mime.includes("excel") || mime.includes("csv")) return FileSpreadsheet;
  if (mime.includes("pdf") || mime.includes("word") || mime.includes("document") || mime.startsWith("text/")) return FileText;
  return File;
}

function safeFileName(name: string) {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-120);
}

interface AttachmentsPanelProps {
  taskId: string;
  workspaceId: string;
  attachments: TaskAttachment[];
  onRefresh: () => Promise<void>;
}

export function AttachmentsPanel({ taskId, workspaceId, attachments, onRefresh }: AttachmentsPanelProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const [removing, setRemoving] = useState<TaskAttachment | null>(null);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    const supabase = createClient();
    const list = Array.from(files);
    setUploading(list.length);

    for (const file of list) {
      if (file.size > MAX_ATTACHMENT_BYTES) {
        toast.error(`"${file.name}" passa do limite de ${formatBytes(MAX_ATTACHMENT_BYTES)}.`);
        setUploading((n) => n - 1);
        continue;
      }
      const path = `${workspaceId}/${taskId}/${crypto.randomUUID()}-${safeFileName(file.name)}`;
      const { error } = await supabase.storage.from(ATTACHMENTS_BUCKET).upload(path, file, {
        contentType: file.type || undefined,
        upsert: false,
      });
      if (error) {
        toast.error(`Falha ao enviar "${file.name}": ${toUserMessage(error)}`);
      } else {
        const res = await registerAttachmentAction(taskId, {
          fileName: file.name.slice(0, 255),
          filePath: path,
          mimeType: file.type || null,
          sizeBytes: file.size,
        });
        if (!res.ok) toast.error(res.error);
      }
      setUploading((n) => n - 1);
    }
    if (inputRef.current) inputRef.current.value = "";
    await onRefresh();
  }

  async function download(a: TaskAttachment) {
    const { data, error } = await createClient().storage.from(ATTACHMENTS_BUCKET).createSignedUrl(a.file_path, 60, { download: a.file_name });
    if (error || !data) return toast.error(toUserMessage(error, "Não foi possível baixar o arquivo."));
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  return (
    <div className="flex flex-col gap-4">
      <input ref={inputRef} type="file" multiple className="hidden" onChange={(e) => upload(e.target.files)} />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); upload(e.dataTransfer.files); }}
        disabled={uploading > 0}
        className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground transition-colors hover:border-primary/50 hover:bg-primary/5 disabled:opacity-60"
      >
        <Upload className="h-6 w-6 text-primary" />
        {uploading > 0 ? `Enviando ${uploading} arquivo(s)...` : "Clique ou arraste arquivos aqui"}
        <span className="text-xs">PDF, imagens, documentos, planilhas e outros · até {formatBytes(MAX_ATTACHMENT_BYTES)}</span>
      </button>

      {attachments.length === 0 ? (
        <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground"><Paperclip className="h-4 w-4" /> Nenhum anexo.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {attachments.map((a) => {
            const Icon = iconFor(a.mime_type);
            return (
              <li key={a.id} className="flex items-center gap-3 rounded-lg border bg-surface px-3 py-2">
                <Icon className="h-5 w-5 shrink-0 text-primary" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{a.file_name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {formatBytes(a.size_bytes)} · {a.uploader?.full_name ?? "Usuário"} · {formatDateTime(a.created_at)}
                  </p>
                </div>
                <Button variant="ghost" size="icon" onClick={() => download(a)} aria-label={`Baixar ${a.file_name}`}><Download /></Button>
                <Button variant="ghost" size="icon" onClick={() => setRemoving(a)} aria-label={`Excluir ${a.file_name}`}><Trash2 /></Button>
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title="Excluir anexo?"
        description={`"${removing?.file_name ?? ""}" será removido permanentemente.`}
        onConfirm={async () => {
          if (!removing) return;
          const res = await deleteAttachmentAction(removing.id);
          if (!res.ok) {
            toast.error(res.error);
            return false;
          }
          toast.success("Anexo excluído.");
          await onRefresh();
        }}
      />
    </div>
  );
}
