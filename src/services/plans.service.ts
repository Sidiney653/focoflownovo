import type { SupabaseClient } from "@supabase/supabase-js";

// Planejamento: tabela public.plans (migration 0014) — planejamentos
// com data de início e data de fim.

export type PlanStatus = "planejado" | "em_andamento" | "concluido" | "cancelado";

export interface Plan {
  id: string;
  workspace_id: string;
  title: string;
  description: string | null;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  status: PlanStatus;
  createdAt: string;
}

const PLAN_SELECT = "id, workspace_id, title, description, start_date, end_date, status, created_at";

type PlanRow = {
  id: string;
  workspace_id: string;
  title: string;
  description: string | null;
  start_date: string;
  end_date: string;
  status: PlanStatus;
  created_at: string;
};

export function mapPlanRow(row: PlanRow): Plan {
  return {
    id: row.id,
    workspace_id: row.workspace_id,
    title: row.title,
    description: row.description,
    startDate: row.start_date,
    endDate: row.end_date,
    status: row.status,
    createdAt: row.created_at,
  };
}

export async function listPlans(supabase: SupabaseClient, workspaceId: string): Promise<Plan[]> {
  const { data, error } = await supabase
    .from("plans")
    .select(PLAN_SELECT)
    .eq("workspace_id", workspaceId)
    .order("start_date", { ascending: true })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return ((data ?? []) as unknown as PlanRow[]).map(mapPlanRow);
}

export async function getPlan(supabase: SupabaseClient, planId: string): Promise<Plan | null> {
  const { data, error } = await supabase.from("plans").select(PLAN_SELECT).eq("id", planId).maybeSingle();
  if (error) throw error;
  return data ? mapPlanRow(data as unknown as PlanRow) : null;
}
