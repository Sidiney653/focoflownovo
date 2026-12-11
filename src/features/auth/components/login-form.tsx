"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/shared/form-field";
import { useState } from "react";
import { PasswordInput } from "./password-input";
import { VerifyCodeForm } from "./verify-code-form";
import { signInAction } from "../actions";
import { loginSchema, type LoginInput } from "../schemas";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [codeEmail, setCodeEmail] = useState<string | null>(null);
  const { register, handleSubmit, getValues, formState: { errors, isSubmitting } } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  async function onSubmit(values: LoginInput) {
    const res = await signInAction(values, params.get("next"));
    if (!res.ok) {
      // Conta criada mas e-mail ainda não confirmado: pede o código em vez de só dar erro.
      if (res.error.includes("Confirme seu e-mail")) {
        setCodeEmail(values.email);
        return;
      }
      toast.error(res.error);
      return;
    }
    router.replace(res.data.redirectTo);
    router.refresh();
  }

  if (codeEmail) {
    return <VerifyCodeForm email={codeEmail} onBack={() => setCodeEmail(null)} />;
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
      {params.get("error") && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          O link é inválido ou expirou. Tente novamente.
        </p>
      )}
      <FormField label="E-mail" htmlFor="email" error={errors.email?.message}>
        <Input id="email" type="email" autoComplete="email" placeholder="voce@empresa.com" aria-invalid={!!errors.email} {...register("email")} />
      </FormField>
      <FormField label="Senha" htmlFor="password" error={errors.password?.message}>
        <PasswordInput id="password" autoComplete="current-password" aria-invalid={!!errors.password} {...register("password")} />
      </FormField>
      <div className="-mt-1 flex items-center justify-between text-sm">
        <button
          type="button"
          className="font-medium text-primary hover:underline"
          onClick={() => {
            const email = getValues("email");
            if (!email) {
              toast.error("Informe seu e-mail acima para confirmar com o código.");
              return;
            }
            setCodeEmail(email);
          }}
        >
          Confirmar e-mail com código
        </button>
        <Link href="/forgot-password" className="font-medium text-primary hover:underline">
          Esqueci minha senha
        </Link>
      </div>
      <Button type="submit" size="lg" loading={isSubmitting} className="mt-2">
        Entrar
      </Button>
    </form>
  );
}
