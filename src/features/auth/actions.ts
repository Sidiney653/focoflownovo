"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import type { ActionResult } from "@/types/actions";
import { toUserMessage } from "@/utils/errors";
import {
  forgotPasswordSchema, loginSchema, otpSchema, registerSchema, resetPasswordSchema,
  type ForgotPasswordInput, type LoginInput, type OtpInput, type RegisterInput, type ResetPasswordInput,
} from "./schemas";

async function getOrigin() {
  const h = await headers();
  return h.get("origin") ?? publicEnv.siteUrl;
}

function safeNext(next: string | null | undefined) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
}

export async function signInAction(input: LoginInput, next?: string | null): Promise<ActionResult<{ redirectTo: string }>> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Verifique os campos.", fieldErrors: parsed.error.flatten().fieldErrors };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { ok: false, error: toUserMessage(error) };
  return { ok: true, data: { redirectTo: safeNext(next) } };
}

export async function signUpAction(input: RegisterInput): Promise<ActionResult<{ needsConfirmation: boolean }>> {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Verifique os campos.", fieldErrors: parsed.error.flatten().fieldErrors };

  const supabase = await createClient();
  const origin = await getOrigin();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName },
      emailRedirectTo: `${origin}/auth/callback?next=/dashboard`,
    },
  });
  if (error) return { ok: false, error: toUserMessage(error) };
  // Supabase retorna identities vazio quando o e-mail já existe (proteção contra enumeração)
  if (data.user && data.user.identities?.length === 0) {
    return { ok: false, error: "Já existe uma conta com este e-mail." };
  }
  return { ok: true, data: { needsConfirmation: !data.session } };
}

/**
 * Confirma a conta com o código enviado por e-mail (OTP do Supabase, tipo "signup").
 * O código pode ter 6 ou 8 dígitos conforme o projeto Supabase; o formulário aceita os dois.
 * Para o código chegar no e-mail, o template "Confirm signup" do projeto Supabase precisa
 * usar a variável {{ .Token }} no corpo do e-mail; com o template padrão (só link), o e-mail
 * traz um link, que também confirma a conta via /auth/callback.
 */
export async function verifySignupCodeAction(input: OtpInput): Promise<ActionResult<{ redirectTo: string }>> {
  const parsed = otpSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Informe o código enviado por e-mail." };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({
    email: parsed.data.email,
    token: parsed.data.code,
    type: "signup",
  });
  if (error) return { ok: false, error: toUserMessage(error) };
  if (!data.session) return { ok: false, error: "Código aceito, mas não foi criada a sessão. Tente entrar com e-mail e senha." };
  return { ok: true, data: { redirectTo: "/dashboard" } };
}

export async function resendSignupCodeAction(email: string): Promise<ActionResult> {
  const parsed = z.string().trim().email().safeParse(email);
  if (!parsed.success) return { ok: false, error: "Informe um e-mail válido." };

  const supabase = await createClient();
  const { error } = await supabase.auth.resend({ type: "signup", email: parsed.data });
  if (error) return { ok: false, error: toUserMessage(error) };
  return { ok: true, data: undefined };
}

export async function requestPasswordResetAction(input: ForgotPasswordInput): Promise<ActionResult> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Informe um e-mail válido." };

  const supabase = await createClient();
  const origin = await getOrigin();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${origin}/auth/callback?next=/reset-password`,
  });
  if (error) return { ok: false, error: toUserMessage(error) };
  return { ok: true, data: undefined };
}

export async function updatePasswordAction(input: ResetPasswordInput): Promise<ActionResult> {
  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Verifique os campos.", fieldErrors: parsed.error.flatten().fieldErrors };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "O link expirou. Solicite uma nova redefinição de senha." };

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { ok: false, error: toUserMessage(error) };
  return { ok: true, data: undefined };
}

export async function signOutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
