import { z } from "zod";

export const profileSchema = z.object({
  fullName: z.string().trim().min(2, "Informe seu nome.").max(120),
  jobTitle: z.string().trim().max(80, "Máximo de 80 caracteres."),
  phone: z.string().trim().max(30, "Máximo de 30 caracteres."),
});

export type ProfileInput = z.infer<typeof profileSchema>;
