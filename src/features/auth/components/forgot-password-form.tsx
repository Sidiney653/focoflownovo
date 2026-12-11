"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { MailCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/shared/form-field";
import { requestPasswordResetAction } from "../actions";
import { forgotPasswordSchema, type ForgotPasswordInput } from "../schemas";

export function ForgotPasswordForm() {
  const [sent, setSent] = useState(false);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  async function onSubmit(values: ForgotPasswordInput) {
    const res = await requestPasswordResetAction(values);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setSent(true);
  }

  if (sent) {
    return (
      <div className="rounded-xl border bg-card p-6 text-center">
        <MailCheck className="mx-auto h-10 w-10 text-primary" />
        <p className="mt-4 font-semibold">Verifique seu e-mail</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Se existir uma conta com esse e-mail, você receberá um link para criar uma nova senha.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
      <FormField label="E-mail" htmlFor="email" error={errors.email?.message}>
        <Input id="email" type="email" autoComplete="email" placeholder="voce@empresa.com" aria-invalid={!!errors.email} {...register("email")} />
      </FormField>
      <Button type="submit" size="lg" loading={isSubmitting}>
        Enviar link de redefinição
      </Button>
    </form>
  );
}
