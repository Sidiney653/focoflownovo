import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseHotmartCsv } from "@/lib/traqueamento/hotmart-csv";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST /api/traqueamento/importar-hotmart { csv }
 * Importa o relatório de vendas exportado da Hotmart (CSV) para fechar
 * o histórico: pedidos pendentes/cancelados viram IC, aprovadas entram
 * com líquido BRL REAL por venda (cotação do dia, igual Utmify).
 * Dedupe por transação+evento: reimportar não duplica. Nada inventado:
 * linha sem transação/data/status reconhecido é ignorada e contada.
 * O parsing (BOM, acentos, colunas reais e repetidas da exportação)
 * fica em @/lib/traqueamento/hotmart-csv, testável isolado.
 */

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: "Sem sessão." }, { status: 401 });
  const { data: membership } = await supabase.from("workspace_members")
    .select("workspace_id").eq("user_id", user.id).eq("status", "active")
    .order("created_at").limit(1).maybeSingle();
  const workspaceId = membership?.workspace_id as string | undefined;
  if (!workspaceId) return NextResponse.json({ ok: false, error: "Workspace não encontrado." }, { status: 404 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ ok: false, error: "Falta SUPABASE_SERVICE_ROLE_KEY na Vercel." }, { status: 503 });

  const body = await request.json().catch(() => null) as { csv?: string } | null;
  const csv = body?.csv ?? "";
  if (!csv.trim()) return NextResponse.json({ ok: false, error: "CSV vazio." }, { status: 400 });

  const parsed = parseHotmartCsv(csv);
  if (parsed.missingRequired.length) {
    return NextResponse.json({
      ok: false,
      error: `Não achei colunas de ${parsed.missingRequired.join("/")} no CSV. Colunas vistas: ${parsed.headers.join(" | ")}`,
    }, { status: 400 });
  }
  if (parsed.rows.length === 0) {
    return NextResponse.json({ ok: false, error: "CSV sem linhas de venda reconhecidas." }, { status: 400 });
  }

  let imported = 0, duplicates = 0, ignored = parsed.ignored;
  const byType: Record<string, number> = {};
  for (const event of parsed.rows) {
    const row = { workspace_id: workspaceId, created_at: event.event_at, ...event };
    let { error } = await admin.from("hotmart_events").insert(row);
    if (error && /revenue_brl|gross_brl|gross_value|gross_currency/.test(error.message)) {
      const { revenue_brl: _r, gross_brl: _g, gross_value: _gv, gross_currency: _gc, ...rest } = row;
      ({ error } = await admin.from("hotmart_events").insert(rest));
      if (!error) return NextResponse.json({ ok: false, error: "Rode a migration 0035 no Supabase antes de importar (coluna revenue_brl)." }, { status: 409 });
    }
    if (error?.code === "23505") {
      // Já existe (webhook ou import anterior): completa o BRL real se faltava.
      duplicates++;
      if (event.revenue_brl != null) {
        await admin.from("hotmart_events").update({ revenue_brl: event.revenue_brl, gross_brl: event.gross_brl })
          .eq("workspace_id", workspaceId).eq("transaction", event.transaction).eq("event_type", event.event_type)
          .is("revenue_brl", null);
      }
      continue;
    }
    if (error) { ignored++; continue; }
    imported++; byType[event.event_type] = (byType[event.event_type] ?? 0) + 1;
  }
  return NextResponse.json({ ok: true, imported, duplicates, ignored, byType });
}
