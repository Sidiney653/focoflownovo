import { z } from "zod";

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data.");

export const habitFormSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome do hábito.").max(80),
  description: z.string().max(500).optional(),
});

export const habitIdSchema = z.object({ habitId: uuid });

export const habitToggleSchema = z.object({
  habitId: uuid,
  date,
  done: z.boolean(),
});

export type HabitFormValues = z.infer<typeof habitFormSchema>;
