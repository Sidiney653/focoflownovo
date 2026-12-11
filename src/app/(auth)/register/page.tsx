import Link from "next/link";
import type { Metadata } from "next";
import { AuthCard } from "@/features/auth/components/auth-card";
import { RegisterForm } from "@/features/auth/components/register-form";

export const metadata: Metadata = { title: "Criar conta" };

export default function RegisterPage() {
  return (
    <AuthCard
      title="Criar sua conta"
      description="Comece a organizar suas tarefas e sua equipe em poucos minutos."
      footer={
        <>
          Já tem conta?{" "}
          <Link href="/login" className="font-semibold text-primary hover:underline">Entrar</Link>
        </>
      }
    >
      <RegisterForm />
    </AuthCard>
  );
}
