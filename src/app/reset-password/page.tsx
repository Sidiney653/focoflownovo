import type { Metadata } from "next";
import { AuthCard } from "@/features/auth/components/auth-card";
import { ResetPasswordForm } from "@/features/auth/components/reset-password-form";

export const metadata: Metadata = { title: "Nova senha" };

export default function ResetPasswordPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-5 py-12">
      <AuthCard title="Definir nova senha" description="Escolha uma senha com pelo menos 8 caracteres.">
        <ResetPasswordForm />
      </AuthCard>
    </main>
  );
}
