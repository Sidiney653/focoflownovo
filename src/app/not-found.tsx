import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="text-5xl font-extrabold text-primary">404</p>
      <h1 className="text-xl font-bold">Página não encontrada</h1>
      <p className="text-sm text-muted-foreground">O endereço não existe ou foi movido.</p>
      <Button asChild className="mt-3">
        <Link href="/dashboard">Ir para o Dashboard</Link>
      </Button>
    </main>
  );
}
