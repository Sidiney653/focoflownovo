import { redirect } from "next/navigation";

// A aba separada foi removida a pedido do Sidiney (2026-12-12): as
// ofertas modeladas vivem dentro de Ofertas Validadas, na sub-aba
// "Ofertas Validadas". Links antigos (inclusive de importação) caem lá.
export default async function OfertasProntasRedirect({
  searchParams,
}: {
  searchParams: Promise<{ importar?: string }>;
}) {
  const { importar } = await searchParams;
  redirect(
    importar
      ? `/ofertas-validadas?aba=validadas&importar=${encodeURIComponent(importar)}`
      : "/ofertas-validadas?aba=validadas",
  );
}
