import { z } from "zod";

const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.").or(z.literal(""));

export const taskFormSchema = z
  .object({
    title: z.string().trim().min(1, "Informe o título.").max(200, "Máximo de 200 caracteres."),
    description: z.string().max(10000, "Descrição muito longa."),
    status: z.enum(["pending", "in_progress", "in_review", "done", "cancelled"]),
    priority: z.enum(["low", "medium", "high", "urgent"]),
    startDate: dateKey,
    dueDate: dateKey,
    dueTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, "Horário inválido.").or(z.literal("")),
    assigneeId: z.string().uuid().nullable(),
    collaboratorIds: z.array(z.string().uuid()).max(20, "Máximo de 20 colaboradores."),
    project: z.string().trim().max(80, "Máximo de 80 caracteres."),
    category: z.string().trim().max(80, "Máximo de 80 caracteres."),
    tags: z.array(z.string().trim().min(1).max(30)).max(20, "Máximo de 20 tags."),
    notes: z.string().max(10000, "Observações muito longas."),
  })
  .refine((v) => !v.startDate || !v.dueDate || v.startDate <= v.dueDate, {
    path: ["dueDate"],
    message: "A entrega não pode ser antes do início.",
  });

export type TaskFormValues = z.infer<typeof taskFormSchema>;

export const EMPTY_TASK_FORM: TaskFormValues = {
  title: "",
  description: "",
  status: "pending",
  priority: "medium",
  startDate: "",
  dueDate: "",
  dueTime: "",
  assigneeId: null,
  collaboratorIds: [],
  project: "",
  category: "",
  tags: [],
  notes: "",
};

/** Converte valores do formulário para colunas do banco. */
export function toTaskRow(v: TaskFormValues) {
  return {
    title: v.title.trim(),
    description: v.description.trim() || null,
    status: v.status,
    priority: v.priority,
    start_date: v.startDate || null,
    due_date: v.dueDate || null,
    due_time: v.dueTime || null,
    assignee_id: v.assigneeId,
    project: v.project.trim() || null,
    category: v.category.trim() || null,
    tags: v.tags,
    notes: v.notes.trim() || null,
  };
}

export const commentSchema = z.string().trim().min(1, "Escreva um comentário.").max(5000, "Comentário muito longo.");
export const checklistTitleSchema = z.string().trim().min(1, "Informe o item.").max(200, "Máximo de 200 caracteres.");
