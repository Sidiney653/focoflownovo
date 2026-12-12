"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, CircleCheck, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { FormField } from "@/components/shared/form-field";
import type { RadarSource } from "@/services/radar.service";
import { timeAgo } from "@/utils/date";
import { addRadarSourceAction, deleteRadarSourceAction, updateRadarSourceAction } from "../actions";

const splitKeywords = (s: string) => s.split(",").map((k) => k.trim()).filter(Boolean);

export function SourcesDialog({ open, onOpenChange, sources }: { open: boolean; onOpenChange: (o: boolean) => void; sources: RadarSource[] }) {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", url: "", keywords: "" });
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<RadarSource | null>(null);
  const [editing, setEditing] = useState<Record<string, string>>({});

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setAdding(true);
    const res = await addRadarSourceAction({ name: form.name, url: form.url, keywords: splitKeywords(form.keywords) });
    setAdding(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(res.data.status);
    setForm({ name: "", url: "", keywords: "" });
    router.refresh();
  }
  async function update(s: RadarSource, patch: { enabled?: boolean; keywords?: string[] }) {
    const res = await updateRadarSourceAction(s.id, patch);
    if (!res.ok) return toast.error(res.error);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Fontes do Radar</DialogTitle>
          <DialogDescription>Feeds RSS/Atom consultados gratuitamente. Escopo fixo: só low ticket + resposta direta no Facebook Ads (Meta). Palavras-chave filtram as fontes gerais.</DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col divide-y rounded-lg border">
          {sources.map((s) => (
            <li key={s.id} className="flex flex-col gap-2 p-3">
              <div className="flex items-start gap-3">
                <Checkbox className="mt-0.5" checked={s.enabled} onCheckedChange={(c) => update(s, { enabled: c === true })} aria-label={`Ativar ${s.name}`} />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{s.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{s.url}</p>
                  <p className="mt-1 flex items-center gap-1 text-xs">
                    {s.last_status === "ok" ? (
                      <><CircleCheck className="h-3.5 w-3.5 text-success" /> Funcionando · {s.last_item_count} relevante(s) · {s.last_fetched_at && timeAgo(s.last_fetched_at)}</>
                    ) : s.last_status === "error" ? (
                      <><CircleAlert className="h-3.5 w-3.5 text-destructive" /> <span className="text-destructive">{s.last_error}</span></>
                    ) : (
                      <span className="text-muted-foreground">Ainda não consultada</span>
                    )}
                  </p>
                </div>
                <Button variant="ghost" size="icon" onClick={() => setRemoving(s)} aria-label={`Excluir ${s.name}`}><Trash2 /></Button>
              </div>
              <div className="ml-7 flex gap-2">
                <Input
                  className="h-8 text-xs"
                  placeholder="Palavras-chave (vazio = todas as notícias da fonte)"
                  value={editing[s.id] ?? s.keywords.join(", ")}
                  onChange={(e) => setEditing({ ...editing, [s.id]: e.target.value })}
                />
                {editing[s.id] !== undefined && editing[s.id] !== s.keywords.join(", ") && (
                  <Button size="sm" variant="secondary" onClick={async () => { await update(s, { keywords: splitKeywords(editing[s.id]) }); setEditing((x) => { const n = { ...x }; delete n[s.id]; return n; }); }}>Salvar</Button>
                )}
              </div>
            </li>
          ))}
        </ul>
        <form onSubmit={add} className="grid gap-3 rounded-lg border border-dashed p-3 sm:grid-cols-2">
          <p className="text-sm font-semibold sm:col-span-2">Adicionar fonte</p>
          <FormField label="Nome" htmlFor="src-name"><Input id="src-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ex.: Blog de tráfego" /></FormField>
          <FormField label="Endereço do feed (RSS/Atom)" htmlFor="src-url"><Input id="src-url" type="url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://site.com/feed" /></FormField>
          <FormField label="Palavras-chave (separadas por vírgula)" htmlFor="src-kw" className="sm:col-span-2" hint="Deixe vazio se a fonte for só sobre anúncios.">
            <Input id="src-kw" value={form.keywords} onChange={(e) => setForm({ ...form, keywords: e.target.value })} placeholder="meta, facebook, instagram" />
          </FormField>
          <Button type="submit" loading={adding} disabled={!form.name || !form.url} className="sm:col-span-2 sm:justify-self-end"><Plus /> Adicionar e testar</Button>
        </form>
        <ConfirmDialog
          open={!!removing}
          onOpenChange={(o) => !o && setRemoving(null)}
          title="Excluir fonte?"
          description={`"${removing?.name ?? ""}" e as notícias coletadas dela serão removidas.`}
          onConfirm={async () => {
            if (!removing) return;
            const res = await deleteRadarSourceAction(removing.id);
            if (!res.ok) { toast.error(res.error); return false; }
            toast.success("Fonte excluída.");
            router.refresh();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
