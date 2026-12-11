import { z } from "zod";

const uuid = z.string().uuid();

export const debtFormSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome da dívida.").max(120),
  amount: z.coerce.number().positive("Informe um valor maior que zero.").max(100000000),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data de vencimento."),
  recurrence: z.string().trim().min(1).max(40).optional(),
  category: z.string().trim().min(1).max(60).optional(),
});

export const debtIdSchema = z.object({ debtId: uuid });

export type DebtFormValues = z.infer<typeof debtFormSchema>;
