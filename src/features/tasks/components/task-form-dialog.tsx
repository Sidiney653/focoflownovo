"use client";

import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Task } from "@/types/domain";
import { createTaskAction } from "../actions";
import type { TaskFormValues } from "../schemas";
import { TaskForm } from "./task-form";

interface CreateTaskDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaults: TaskFormValues;
  onCreated: (task: Task) => void;
}

export function CreateTaskDialog({ open, onOpenChange, defaults, onCreated }: CreateTaskDialogProps) {
  async function handleSubmit(values: TaskFormValues) {
    const res = await createTaskAction(values);
    if (!res.ok) {
      toast.error(res.error);
      return false;
    }
    toast.success("Tarefa criada.");
    onCreated(res.data);
    onOpenChange(false);
    return true;
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Nova tarefa</DialogTitle>
          <DialogDescription>Defina o responsável e o prazo para todos saberem o que vem a seguir.</DialogDescription>
        </DialogHeader>
        {open && <TaskForm defaultValues={defaults} submitLabel="Criar tarefa" onSubmit={handleSubmit} onCancel={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}
