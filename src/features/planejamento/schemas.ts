import { z } from "zod";

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data.");

export const planFormSchema = z
  .object({
    title: z.string().trim().min(1, "Informe o título do planejamento.").max(200),
    description: z.string().max(5000).optional(),
    startDate: date,
    endDate: date,
    status: z.enum(["planejado", "em_andamento", "concluido", "cancelado"]),
  })
  .refine((v) => v.endDate >= v.startDate, { message: "A data de fim precisa ser depois da data de início.", path: ["endDate"] });

export const planIdSchema = z.object({ planId: uuid });

export type PlanFormValues = z.infer<typeof planFormSchema>;
