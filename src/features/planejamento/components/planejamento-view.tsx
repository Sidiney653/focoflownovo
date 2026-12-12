"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarRange, Pencil, Plus, Trash2, X } from "lucide-react";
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
import type { Plan, PlanStatus } from "@/services/plans.service";
import { createPlanAction, deletePlanAction, updatePlanAction } from "../actions";

const STATUS: Record<PlanStatus, string> = {
  planejado: "Planejado",
  em_andamento: "Em andamento",
  concluido: "Concluído",
  cancelado: "Cancelado",
};

function fmtDate(iso: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR");
}

export function PlanejamentoView({ plans: initial }: { plans: Plan[] }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [editing, setEditing] = useState<Plan | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [status, setStatus] = useState<PlanStatus>("planejado");

  function refresh() {
    startTransition(() => router.refresh());
  }

  function focusForm() { const el=document.getElementById("plan-title"); el?.scrollIntoView({behavior:"smooth",block:"center"}); window.setTimeout(()=>el?.focus(),350); }
  function openNew() {
    focusForm();
    setEditing(null);
    setTitle(""); setDescription(""); setStartDate(""); setEndDate(""); setStatus("planejado");
  }

  function openEdit(plan: Plan) {
    focusForm();
    setEditing(plan);
    setTitle(plan.title);
    setDescription(plan.description ?? "");
    setStartDate(plan.startDate);
    setEndDate(plan.endDate);
    setStatus(plan.status);
  }

  async function save() {
    if (!title.trim()) { toast.error("Informe o título do planejamento."); return; }
    if (!startDate || !endDate) { toast.error("Informe as datas de início e fim."); return; }
    const values = { title: title.trim(), description: description.trim() || undefined, startDate, endDate, status };
    setSaving(true);
    const res = editing ? await updatePlanAction({ ...values, planId: editing.id }) : await createPlanAction(values);
    setSaving(false);
    if (!res.ok) { toast.error(res.error); return; }
    toast.success(editing ? "Planejamento atualizado." : "Planejamento criado.");
    openNew();
    refresh();
  }

  async function remove() {
    if (!deleteId) return false;
    const res = await deletePlanAction(deleteId);
    if (!res.ok) { toast.error(res.error); return false; }
    toast.success("Planejamento excluído.");
    refresh();
    return true;
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Planejamento"
        description="Cadastre todos os seus planejamentos com datas de início e fim e acompanhe o status de cada um."
        actions={<Button onClick={openNew}><Plus /> Novo planejamento</Button>}
      />

      <Card className="p-5">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{editing ? "Editar planejamento" : "Novo planejamento"}</h2>
            {(editing || title) && (
              <Button variant="ghost" size="sm" onClick={openNew}><X /> Limpar</Button>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="plan-title">Título</Label>
              <Input id="plan-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Lançamento do curso de cápsulas" maxLength={200} />
            </div>
            <div className="space-y-1.5">
              <Label>Status</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as PlanStatus)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(STATUS) as PlanStatus[]).map((s) => (
                    <SelectItem key={s} value={s}>{STATUS[s]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="plan-start">Data de início</Label>
              <Input id="plan-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="plan-end">Data de fim</Label>
              <Input id="plan-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="plan-desc">Descrição</Label>
            <Textarea id="plan-desc" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
          </div>
          <Button onClick={save} loading={saving}>{editing ? "Salvar alterações" : "Adicionar planejamento"}</Button>
        </div>
      </Card>

      {initial.length === 0 ? (
        <EmptyState icon={CalendarRange} title="Nenhum planejamento ainda" description="Adicione seu primeiro planejamento no formulário acima." />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {initial.map((plan) => (
            <Card key={plan.id}>
              <CardContent className="flex flex-col gap-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold leading-snug">{plan.title}</h3>
                  <div className="flex shrink-0 gap-1">
                    <Button variant="ghost" size="icon" onClick={() => openEdit(plan)} aria-label="Editar planejamento"><Pencil /></Button>
                    <Button variant="ghost" size="icon" onClick={() => setDeleteId(plan.id)} aria-label="Excluir planejamento"><Trash2 className="text-destructive" /></Button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge>{STATUS[plan.status]}</Badge>
                  <Badge variant="outline">{fmtDate(plan.startDate)} — {fmtDate(plan.endDate)}</Badge>
                </div>
                {plan.description && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{plan.description}</p>}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={deleteId !== null}
        onOpenChange={(o) => !o && setDeleteId(null)}
        title="Excluir planejamento?"
        description="O planejamento será apagado e não pode ser recuperado."
        onConfirm={remove}
      />
    </div>
  );
}
