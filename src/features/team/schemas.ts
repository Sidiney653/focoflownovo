import { z } from "zod";

export const roleSchema = z.enum(["admin", "manager", "member"]);

const optionalText = (max: number) =>
  z.string().trim().max(max, `Máximo de ${max} caracteres.`).optional().transform((v) => (v ? v : null));

export const inviteMemberSchema = z.object({
  fullName: z.string().trim().min(2, "Informe o nome.").max(120),
  email: z.string().trim().toLowerCase().email("E-mail inválido."),
  role: roleSchema,
  jobTitle: optionalText(80),
  phone: optionalText(30),
});

export const updateMemberSchema = z.object({
  membershipId: z.string().uuid(),
  role: roleSchema,
  jobTitle: optionalText(80),
  phone: optionalText(30),
  status: z.enum(["active", "inactive"]),
  joinedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
});

export type InviteMemberInput = z.input<typeof inviteMemberSchema>;
export type UpdateMemberInput = z.input<typeof updateMemberSchema>;
