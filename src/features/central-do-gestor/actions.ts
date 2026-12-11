"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/types/actions";
import { createClientAction, deleteClientAction, updateClientAction } from "../financas/actions";
import type { ClientFormValues } from "../financas/schemas";

// Central do Gestor: os clientes vivem SÓ aqui (não há aba "Clientes"
// na lateral). As ações reutilizam a tabela public.clients de
// Finanças — criar, editar ou excluir um cliente aqui aparece em
// Finanças também, com o mesmo total de contrato (valor × meses).

function revalidateGestor() {
  revalidatePath("/central-do-gestor");
  revalidatePath("/financas");
  revalidatePath("/relatorios");
  revalidatePath("/dashboard");
}

export async function createGestorClientAction(input: ClientFormValues): Promise<ActionResult> {
  const res = await createClientAction(input);
  if (res.ok) revalidateGestor();
  return res;
}

export async function updateGestorClientAction(input: ClientFormValues & { clientId: string }): Promise<ActionResult> {
  const res = await updateClientAction(input);
  if (res.ok) revalidateGestor();
  return res;
}

export async function deleteGestorClientAction(clientId: string): Promise<ActionResult> {
  const res = await deleteClientAction(clientId);
  if (res.ok) revalidateGestor();
  return res;
}
