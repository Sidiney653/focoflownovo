import { z } from "zod";

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data.");
const money = z.coerce.number().positive("Informe um valor maior que zero.").max(100000000);

export const financeEntryFormSchema = z.object({
  type: z.enum(["entrada", "saida"]),
  amount: money,
  entryDate: date,
  category: z.string().trim().min(1, "Informe a categoria.").max(60),
  description: z.string().trim().max(200).optional(),
  clientId: z.string().uuid().nullable().optional(),
});

export const clientFormSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome do cliente.").max(120),
  contractValue: money,
  months: z.coerce.number().int().min(1, "O contrato precisa ter ao menos 1 mês.").max(120),
  recurrence: z.string().trim().min(1).max(40).optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data.").nullable().optional(),
});

export const financeEntryIdSchema = z.object({ entryId: uuid });
export const clientIdSchema = z.object({ clientId: uuid });

export type FinanceEntryFormValues = z.infer<typeof financeEntryFormSchema>;
export type ClientFormValues = z.infer<typeof clientFormSchema>;
