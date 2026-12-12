"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Flame, Pencil, Plus, Repeat, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { cn } from "@/lib/utils";
import { currentStreak, toISODate, type Habit } from "@/services/habits.service";
import { createHabitAction, deleteHabitAction, toggleHabitDoneAction, updateHabitAction } from "../actions";

interface Props {
  habits: Habit[];
  /** Datas feitas por hábito (últimos 60 dias), para o checklist e a sequência. */
  logsByHabit: Record<string, string[]>;
  today: string; // YYYY-MM-DD
}

export function HabitosView({ habits, logsByHabit, today }: Props) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);

  const doneToday = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const h of habits) map.set(h.id, (logsByHabit[h.id] ?? []).includes(today));
    return map;
  }, [habits, logsByHabit, today]);

  const doneCount = habits.filter((h) => doneToday.get(h.id)).length;

  function refresh() {
    startTransition(() => router.refresh());
  }

  async function save() {
    if (!name.trim()) { toast.error("Informe o nome do hábito."); return; }
    setSaving(true);
    const payload = { name: name.trim(), description: description.trim() || undefined };
    const res = editingId
      ? await updateHabitAction({ ...payload, habitId: editingId })
      : await createHabitAction(payload);
    setSaving(false);
    if (!res.ok) { toast.error(res.error); return; }
    toast.success(editingId ? "Hábito atualizado." : "Hábito criado.");
    setEditingId(null);
    setName(""); setDescription("");
    refresh();
  }

  async function toggle(habit: Habit, done: boolean) {
    setToggling(habit.id);
    const res = await toggleHabitDoneAction({ habitId: habit.id, date: today, done });
    setToggling(null);
    if (!res.ok) { toast.error(res.error); return; }
    refresh();
  }

  async function remove() {
    if (!deleteId) return false;
    const res = await deleteHabitAction(deleteId);
    if (!res.ok) { toast.error(res.error); return false; }
    toast.success("Hábito excluído.");
    refresh();
    return true;
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Hábitos"
        description="Seus hábitos de todos os dias: marque o que já fez hoje e acompanhe a sequência de cada um."
        actions={<Badge variant="secondary" className="text-sm">{doneCount} de {habits.length} feitos hoje</Badge>}
      />

      <Card className="p-5" id="form-habito">
        <div className="space-y-3">
          <h2 className="font-semibold">{editingId ? "Editar hábito" : "Adicionar hábito"}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="habit-name">Hábito</Label>
              <Input id="habit-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Gravar 1 aula do curso" maxLength={80} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="habit-desc">Descrição (opcional)</Label>
              <Input id="habit-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ex.: todos os dias de manhã" maxLength={500} />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={save} loading={saving}><Plus /> {editingId ? "Salvar alterações" : "Adicionar hábito"}</Button>
            {editingId && (
              <Button variant="outline" onClick={() => { setEditingId(null); setName(""); setDescription(""); }}>
                <X /> Cancelar edição
              </Button>
            )}
          </div>
        </div>
      </Card>

      {habits.length === 0 ? (
        <EmptyState icon={Repeat} title="Nenhum hábito ainda" description="Adicione seu primeiro hábito no formulário acima." />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {habits.map((habit, i) => {
            const dates = new Set(logsByHabit[habit.id] ?? []);
            const streak = currentStreak(dates, new Date(`${today}T12:00:00`));
            const done = doneToday.get(habit.id) ?? false;
            const last7 = Array.from({ length: 7 }, (_, i) => {
              const d = new Date(`${today}T12:00:00`);
              d.setDate(d.getDate() - (6 - i));
              return toISODate(d);
            });
            return (
              <Card key={habit.id} className={cn("cascade card-lift", done && "border-primary/40")} style={{ animationDelay: `${Math.min(i, 10) * 55}ms` }}>
                <CardContent className="flex flex-col gap-3 p-4">
                  <div className="flex items-start gap-3">
                    <Checkbox
                      id={`habit-${habit.id}`}
                      checked={done}
                      disabled={toggling === habit.id}
                      onCheckedChange={(v) => toggle(habit, v === true)}
                      className="mt-1 h-6 w-6"
                      aria-label={`Marcar ${habit.name} como feito hoje`}
                    />
                    <div className="min-w-0 flex-1">
                      <label htmlFor={`habit-${habit.id}`} className={cn("cursor-pointer font-semibold leading-snug", done && "text-muted-foreground line-through")}>
                        {habit.name}
                      </label>
                      {habit.description && <p className="text-sm text-muted-foreground">{habit.description}</p>}
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => {
                        setEditingId(habit.id);
                        setName(habit.name);
                        setDescription(habit.description ?? "");
                        document.getElementById("form-habito")?.scrollIntoView({ behavior: "smooth" });
                      }}
                      aria-label="Editar hábito"
                    >
                      <Pencil />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => setDeleteId(habit.id)} aria-label="Excluir hábito">
                      <Trash2 className="text-destructive" />
                    </Button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={streak > 0 ? "default" : "secondary"} className={cn("gap-1", streak > 0 && "animate-pop")}>
                      <Flame className="h-3.5 w-3.5" /> {streak} {streak === 1 ? "dia seguido" : "dias seguidos"}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {dates.size} {dates.size === 1 ? "dia registrado" : "dias registrados"} nos últimos 60 dias
                    </span>
                    {done && (
                      <span className="flex items-center gap-1 text-xs font-medium text-success"><Check className="h-3.5 w-3.5" /> Feito hoje</span>
                    )}
                  </div>
                  <div className="flex gap-1.5" aria-label="Últimos 7 dias">
                    {last7.map((d) => (
                      <span
                        key={d}
                        title={new Date(`${d}T12:00:00`).toLocaleDateString("pt-BR")}
                        className={cn(
                          "h-6 w-6 rounded-md border text-center text-[10px] leading-6",
                          dates.has(d) ? "border-primary bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground",
                        )}
                      >
                        {new Date(`${d}T12:00:00`).getDate()}
                      </span>
                    ))}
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
        title="Excluir hábito?"
        description="O hábito e todo o histórico dele serão apagados e não podem ser recuperados."
        onConfirm={remove}
      />
    </div>
  );
}
