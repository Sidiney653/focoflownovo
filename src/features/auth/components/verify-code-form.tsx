"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { MailCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/shared/form-field";
import { resendSignupCodeAction, verifySignupCodeAction } from "../actions";
import { otpSchema, type OtpInput } from "../schemas";

/**
 * Confirmação da conta com o código de 6 dígitos enviado por e-mail.
 * O Supabase envia o código quando o template "Confirm signup" usa {{ .Token }};
 * se o e-mail trouxer só um link, clicar no link também confirma a conta.
 */
export function VerifyCodeForm({ email, onBack }: { email: string; onBack?: () => void }) {
  const router = useRouter();
  const [resent, setResent] = useState(false);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<OtpInput>({
    resolver: zodResolver(otpSchema),
    defaultValues: { email, code: "" },
  });

  async function onSubmit(values: OtpInput) {
    const res = await verifySignupCodeAction(values);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("E-mail confirmado. Bem-vindo ao FocoFlow!");
    router.replace(res.data.redirectTo);
    router.refresh();
  }

  async function resend() {
    const res = await resendSignupCodeAction(email);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setResent(true);
    window.setTimeout(() => setResent(false), 30000);
    toast.success("Código reenviado. Confira seu e-mail.");
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-xl border bg-card p-6 text-center">
        <MailCheck className="mx-auto h-10 w-10 text-primary" />
        <p className="mt-4 font-semibold">Confirme seu e-mail</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Enviamos um código de 6 dígitos para <strong className="text-foreground">{email}</strong>.
          Digite o código abaixo para confirmar que a conta é sua e entrar no painel.
        </p>
        <p className="mt-2 text-xs text-muted-foreground">
          Não achou o código? Confira a caixa de spam. Se o e-mail trouxer um link em vez do código,
          clique no link — ele também confirma sua conta.
        </p>
      </div>
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
        <FormField label="Código de 6 dígitos" htmlFor="code" error={errors.code?.message}>
          <Input
            id="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={8}
            placeholder="000000"
            className="text-center text-lg tracking-[0.5em]"
            aria-invalid={!!errors.code}
            {...register("code")}
          />
        </FormField>
        <Button type="submit" size="lg" loading={isSubmitting} className="mt-1">
          Confirmar código e entrar
        </Button>
      </form>
      <div className="flex items-center justify-between text-sm">
        <button type="button" onClick={resend} disabled={resent} className="font-medium text-primary hover:underline disabled:cursor-not-allowed disabled:opacity-60">
          {resent ? "Código reenviado" : "Reenviar código"}
        </button>
        {onBack && (
          <button type="button" onClick={onBack} className="font-medium text-muted-foreground hover:underline">
            Voltar
          </button>
        )}
      </div>
    </div>
  );
}
