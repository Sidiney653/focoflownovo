"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/shared/form-field";
import { PasswordInput } from "./password-input";
import { VerifyCodeForm } from "./verify-code-form";
import { signUpAction } from "../actions";
import { registerSchema, type RegisterInput } from "../schemas";

export function RegisterForm() {
  const router = useRouter();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    defaultValues: { fullName: "", email: "", password: "", confirmPassword: "" },
  });

  async function onSubmit(values: RegisterInput) {
    const res = await signUpAction(values);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    if (res.data.needsConfirmation) {
      setSentTo(values.email);
      return;
    }
    toast.success("Conta criada. Bem-vindo ao FocoFlow!");
    router.replace("/dashboard");
    router.refresh();
  }

  if (sentTo) {
    return <VerifyCodeForm email={sentTo} onBack={() => setSentTo(null)} />;
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
      <FormField label="Nome completo" htmlFor="fullName" error={errors.fullName?.message}>
        <Input id="fullName" autoComplete="name" placeholder="Seu nome" aria-invalid={!!errors.fullName} {...register("fullName")} />
      </FormField>
      <FormField label="E-mail" htmlFor="email" error={errors.email?.message} hint="Se você recebeu um convite, use o mesmo e-mail.">
        <Input id="email" type="email" autoComplete="email" placeholder="voce@empresa.com" aria-invalid={!!errors.email} {...register("email")} />
      </FormField>
      <FormField label="Senha" htmlFor="password" error={errors.password?.message}>
        <PasswordInput id="password" autoComplete="new-password" aria-invalid={!!errors.password} {...register("password")} />
      </FormField>
      <FormField label="Confirmar senha" htmlFor="confirmPassword" error={errors.confirmPassword?.message}>
        <PasswordInput id="confirmPassword" autoComplete="new-password" aria-invalid={!!errors.confirmPassword} {...register("confirmPassword")} />
      </FormField>
      <Button type="submit" size="lg" loading={isSubmitting} className="mt-2">
        Criar conta
      </Button>
    </form>
  );
}
