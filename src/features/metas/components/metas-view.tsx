"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Target, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { CountUp } from "@/components/shared/count-up";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { goalProgress, type Goal, type GoalCategory, type GoalStatus } from "@/services/goals.service";
import { createGoalAction, deleteGoalAction, updateGoalAction, updateGoalProgressAction } from "../actions";

const CATEGORIES: Record<GoalCategory, string> = {
  personal: "Pessoal",
  professional: "Profissional",
  financial: "Financeira",
};

const STATUS: Record<GoalStatus, string> = {
  not_started: "Não iniciada",
  in_progress: "Em andamento",
  completed: "Concluída",
  cancelled: "Cancelada",
};

function fmtMoney(v: number): string {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function fmtDate(iso: string | null): string {
  if (!iso) return "Sem prazo";
  return new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR");
}

export function MetasView({ goals: initial }: { goals: Goal[] }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [editing, setEditing] = useState<Goal | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [targetValue, setTargetValue] = useState("");
  const [unit, setUnit] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [category, setCategory] = useState<GoalCategory>("personal");
  const [status, setStatus] = useState<GoalStatus>("in_progress");
  const [progressInputs, setProgressInputs] = useState<Record<string, string>>({});

  function refresh() {
    startTransition(() => router.refresh());
  }

  function focusForm() { const el=document.getElementById("goal-title"); el?.scrollIntoView({behavior:"smooth",block:"center"}); window.setTimeout(()=>el?.focus(),350); }
  function openNew() {
    focusForm();
    setEditing(null);
    setTitle(""); setDescription(""); setTargetValue(""); setUnit(""); setDueDate("");
    setCategory("personal"); setStatus("in_progress");
  }

  function openEdit(goal: Goal) {
    focusForm();
    setEditing(goal);
    setTitle(goal.title);
    setDescription(goal.description ?? "");
    setTargetValue(goal.targetValue === null ? "" : String(goal.targetValue));
    setUnit(goal.unit ?? "");
    setDueDate(goal.dueDate ?? "");
    setCategory(goal.category);
    setStatus(goal.status);
  }

  async function save() {
    if (!title.trim()) { toast.error("Informe o título da meta."); return; }
    const values = {
      title: title.trim(),
      description: description.trim() || undefined,
      targetValue: targetValue === "" ? null : Number(targetValue),
      unit: unit.trim() || undefined,
      dueDate: dueDate || null,
      category,
      status,
    };
    setSaving(true);
    const res = editing ? await updateGoalAction({ ...values, goalId: editing.id }) : await createGoalAction(values);
    setSaving(false);
    if (!res.ok) { toast.error(res.error); return; }
    toast.success(editing ? "Meta atualizada." : "Meta criada.");
    openNew();
    refresh();
  }

  async function saveProgress(goal: Goal) {
    const raw = progressInputs[goal.id];
    if (raw === undefined || raw === "") { toast.error("Informe o progresso atual."); return; }
    const res = await updateGoalProgressAction({ goalId: goal.id, currentValue: Number(raw) });
    if (!res.ok) { toast.error(res.error); return; }
    toast.success("Progresso atualizado.");
    refresh();
  }

  async function remove() {
    if (!deleteId) return false;
    const res = await deleteGoalAction(deleteId);
    if (!res.ok) { toast.error(res.error); return false; }
    toast.success("Meta excluída.");
    refresh();
    return true;
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Metas"
        description="Adicione suas metas, acompanhe o progresso e veja o prazo de cada uma."
        actions={<Button onClick={openNew}><Plus /> Nova meta</Button>}
      />

      <Card className="p-5">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{editing ? "Editar meta" : "Nova meta"}</h2>
            {(editing || title) && (
              <Button variant="ghost" size="sm" onClick={openNew}><X /> Limpar</Button>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="goal-title">Título</Label>
              <Input id="goal-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Vender 100 e-books por mês" maxLength={200} />
            </div>
            <div className="space-y-1.5">
              <Label>Categoria</Label>
              <Select value={category} onValueChange={(v) => setCategory(v as GoalCategory)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(CATEGORIES) as GoalCategory[]).map((c) => (
                    <SelectItem key={c} value={c}>{CATEGORIES[c]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="goal-target">Valor da meta (opcional)</Label>
              <Input id="goal-target" type="number" min="0" step="0.01" inputMode="decimal" value={targetValue} onChange={(e) => setTargetValue(e.target.value)} placeholder="Ex.: 100" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="goal-unit">Unidade (opcional)</Label>
              <Input id="goal-unit" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="Ex.: vendas, R$, kg" maxLength={20} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="goal-due">Prazo</Label>
              <Input id="goal-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Status</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as GoalStatus)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(STATUS) as GoalStatus[]).map((s) => (
                    <SelectItem key={s} value={s}>{STATUS[s]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="goal-desc">Descrição</Label>
            <Textarea id="goal-desc" value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
          </div>
          <Button onClick={save} loading={saving}>{editing ? "Salvar alterações" : "Adicionar meta"}</Button>
        </div>
      </Card>

      {initial.length === 0 ? (
        <EmptyState icon={Target} title="Nenhuma meta ainda" description="Adicione sua primeira meta no formulário acima." />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {initial.map((goal, i) => {
            const progress = goalProgress(goal);
            return (
              <Card key={goal.id} className="cascade card-lift" style={{ animationDelay: `${Math.min(i, 10) * 55}ms` }}>
                <CardContent className="flex flex-col gap-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold leading-snug">{goal.title}</h3>
                    <div className="flex shrink-0 gap-1">
                      <Button variant="ghost" size="icon" onClick={() => openEdit(goal)} aria-label="Editar meta"><Pencil /></Button>
                      <Button variant="ghost" size="icon" onClick={() => setDeleteId(goal.id)} aria-label="Excluir meta"><Trash2 className="text-destructive" /></Button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="secondary">{CATEGORIES[goal.category]}</Badge>
                    <Badge>{STATUS[goal.status]}</Badge>
                    <Badge variant="outline">Prazo: {fmtDate(goal.dueDate)}</Badge>
                  </div>
                  {goal.description && <p className="text-sm text-muted-foreground">{goal.description}</p>}
                  {progress === null ? (
                    <p className="text-sm text-muted-foreground">
                      Progresso atual: {goal.unit === "R$" || goal.unit === "reais" ? fmtMoney(goal.currentValue) : `${goal.currentValue}${goal.unit ? ` ${goal.unit}` : ""}`} (sem valor de meta definido)
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-sm">
                        <span>{goal.currentValue} de {goal.targetValue}{goal.unit ? ` ${goal.unit}` : ""}</span>
                        <span className="font-semibold"><CountUp value={progress} />%</span>
                      </div>
                      <Progress value={progress} />
                    </div>
                  )}
                  <div className="flex gap-2">
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      value={progressInputs[goal.id] ?? String(goal.currentValue)}
                      onChange={(e) => setProgressInputs((m) => ({ ...m, [goal.id]: e.target.value }))}
                      placeholder="Progresso atual"
                      aria-label="Progresso atual"
                      className="max-w-40"
                    />
                    <Button variant="outline" onClick={() => saveProgress(goal)}>Atualizar progresso</Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={deleteId !== null}
        onOpenChange={(o) => !o && setDeleteId(null)}
        title="Excluir meta?"
        description="A meta será apagada e não pode ser recuperada."
        onConfirm={remove}
      />
    </div>
  );
}
