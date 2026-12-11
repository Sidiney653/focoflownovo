import { z } from "zod";

const email = z.string().trim().min(1, "Informe seu e-mail.").email("E-mail inválido.");
const password = z.string().min(8, "A senha precisa ter pelo menos 8 caracteres.").max(72, "Senha muito longa.");

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Informe sua senha."),
});

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, "Informe seu nome.").max(120),
    email,
    password,
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], message: "As senhas não coincidem." });

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z
  .object({ password, confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], message: "As senhas não coincidem." });

/** Código enviado por e-mail na confirmação da conta (OTP do Supabase).
 * O Supabase pode enviar 6 ou 8 dígitos conforme a configuração do projeto,
 * por isso o formulário aceita os dois tamanhos. */
export const otpSchema = z.object({
  email,
  code: z.string().trim().regex(/^\d{6,8}$/, "Informe o código enviado por e-mail."),
});

export type OtpInput = z.infer<typeof otpSchema>;

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
