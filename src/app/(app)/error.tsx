"use client";

import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function PrivateError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-20 text-center">
      <AlertTriangle className="h-10 w-10 text-destructive" />
      <h1 className="text-lg font-bold">Não foi possível carregar esta página</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        {error.message.includes("NEXT_PUBLIC_SUPABASE") ? error.message : "Verifique sua conexão e tente novamente. Se o problema continuar, contate o administrador."}
      </p>
      <Button onClick={reset} className="mt-2">Tentar novamente</Button>
    </div>
  );
}
