import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { refreshAllWorkspaces } from "@/lib/radar/ingest";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Coleta agendada de todas as fontes.
 * Vercel Cron envia "Authorization: Bearer CRON_SECRET" automaticamente.
 * Também pode ser chamada de hora em hora pelo pg_cron do Supabase (gratuito, ver README).
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  }
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY não configurada" }, { status: 500 });
  const results = await refreshAllWorkspaces(admin);
  return NextResponse.json({ ok: true, at: new Date().toISOString(), results });
}
