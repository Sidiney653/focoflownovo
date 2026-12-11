import { ShieldOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { signOutAction } from "@/features/auth/actions";

export default function NoAccessPage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
      <ShieldOff className="h-10 w-10 text-primary" />
      <h1 className="text-xl font-bold">Sem acesso a um workspace</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        Sua conta está inativa ou não participa de nenhuma equipe. Peça a um administrador para reativar seu acesso.
      </p>
      <form action={signOutAction} className="mt-3">
        <Button type="submit" variant="outline">Sair</Button>
      </form>
    </main>
  );
}
