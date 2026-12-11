import { z } from "zod";

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data.");
const money = z.coerce.number().nonnegative("O valor não pode ser negativo.").max(100000000);

export const goalFormSchema = z.object({
  title: z.string().trim().min(1, "Informe o título da meta.").max(200),
  description: z.string().max(2000).optional(),
  targetValue: money.nullable().optional(),
  unit: z.string().trim().max(20).optional(),
  dueDate: date.nullable().optional(),
  category: z.enum(["personal", "professional", "financial"]),
  status: z.enum(["not_started", "in_progress", "completed", "cancelled"]),
});

export const goalIdSchema = z.object({ goalId: uuid });

export const goalProgressSchema = z.object({
  goalId: uuid,
  currentValue: money,
});

export type GoalFormValues = z.infer<typeof goalFormSchema>;
